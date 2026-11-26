// A persistent agent that continuously fetches data you could otherwise receive as notifications,
// whose persistence is limited by the energy it takes to run the agent on this computer.
// The agent checks its own energy with a tool, and powers itself off with a tool.
// The sensor tools live on the MCP server (server.js), like 2-mcp-agent.js.
// The energy comes from CodeCarbon: meter.py measures the computer and writes workspace/energy.json.
// The sketch in public/ shows the feed and the energy.
// Run node server.js in one terminal and .venv/bin/python meter.py in another (it starts this file).
// Then open http://localhost:3004

import { Ollama } from 'ollama';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import express from 'express';
import * as fs from 'fs';

// you can connect to an external Ollama instance or your local one
const ollama = new Ollama({ host: process.env.OLLAMA_HOST || 'http://localhost:11434' });

const model = 'qwen3';
// The energy budget in watt-hours: a 10 W lightbulb on for 5 minutes (10 × 5/60 = 0.833 Wh).
// The sketch can change it.
let energyLimit = (10 * 5) / 60;

const systemPrompt = `You are a small device that is always on. You keep the person near you
informed about the weather, the air quality and the sun.
You run on a small battery. Every update uses some of it.
For each update: first check your energy.
If more than 80% is used, call the power_off tool. Don't do anything else.
Otherwise, use your sensors and write a short update (one or two sentences).`;

// The energy, from CodeCarbon (meter.py writes it to this file)
let startWh = 0;
function energyUsed() {
  return JSON.parse(fs.readFileSync('workspace/energy.json', 'utf-8')).wh - startWh;
}

// Has the agent stopped? And why: 'agent' (it powered itself off) or 'battery' (it ran out)
let stopped = '';
let stoppedWh = 0;
function stop(why) {
  stopped = why;
  stoppedWh = energyUsed();
  console.log(`⏻ Stopped (${why}) at ${stoppedWh.toFixed(3)} Wh`);
}

// What the sketch shows
let feed = [];
function addToFeed(type, text) {
  feed.push({ id: feed.length, time: new Date().toLocaleTimeString(), type, text });
}

// The agent's own tools
function checkEnergy() {
  const used = energyUsed();
  const result = `${used.toFixed(3)} of ${energyLimit.toFixed(3)} Wh used (${Math.round((used / energyLimit) * 100)}%)`;
  addToFeed('energy', result);
  return result;
}

function powerOff(args) {
  addToFeed('power_off', args.goodbye);
  stop('agent');
  return 'Powered off.';
}

const functions = {
  check_energy: checkEnergy,
  power_off: powerOff,
};

const tools = [
  {
    type: 'function',
    function: {
      name: 'check_energy',
      description: 'Check how much of your energy you have used',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'power_off',
      description: 'Power yourself off for good',
      parameters: {
        type: 'object',
        properties: { goodbye: { type: 'string', description: 'A short goodbye' } },
        required: ['goodbye'],
      },
    },
  },
];

// Add the sensor tools from the MCP server
const client = new Client({ name: 'carbon-agent', version: '1.0.0' });
await client.connect(new StreamableHTTPClientTransport(new URL('http://localhost:3003/mcp')));
const list = await client.listTools();
for (let tool of list.tools) {
  tools.push({
    type: 'function',
    function: { name: tool.name, description: tool.description, parameters: tool.inputSchema },
  });
}

// One update: the same loop as 1-agent.js, with a limit of 5 steps
async function update() {
  const messages = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: 'Time for your next update.' },
  ];

  for (let step = 0; step < 5; step++) {
    const response = await ollama.chat({ model: model, messages: messages, tools: tools});
    messages.push(response.message);
    if (!response.message.tool_calls) {
      addToFeed('update', response.message.content);
      console.log('📡', response.message.content);
      break;
    }

    for (let call of response.message.tool_calls) {
      let result;
      if (functions[call.function.name]) {
        // The agent's own tool
        result = functions[call.function.name](call.function.arguments);
      } else {
        // A sensor on the MCP server
        const answer = await client.callTool({ name: call.function.name, arguments: call.function.arguments });
        result = answer.content[0].text;
      }
      console.log(call.function.name, '->', result);
      messages.push({ role: 'tool', tool_name: call.function.name, content: String(result) });
    }
    if (stopped) break;
  }
}

// The sketch asks for the feed and energy, and can restart with a new budget
const app = express();
app.use(express.static('public'));
app.use(express.json());
app.get('/state', (req, res) => {
  res.json({ wh: stopped ? stoppedWh : energyUsed(), limit: energyLimit, stopped, feed: feed.slice(-30) });
});
app.post('/restart', (req, res) => {
  energyLimit = req.body.wh;
  startWh += energyUsed();
  stopped = '';
  console.log(`🔄 Restart from 0 Wh with a budget of ${energyLimit.toFixed(3)} Wh`);
  res.end();
});

// Every 5 seconds, print the energy used since the last restart
setInterval(() => {
  if (!stopped) console.log(`⚡ ${energyUsed().toFixed(3)} of ${energyLimit.toFixed(3)} Wh used`);
}, 5000);
app.listen(3004, () => console.log('Watch it at http://localhost:3004'));

// Always on: one update after another.
// If the agent hasn't powered itself off by the time the energy runs out, it's cut off.
while (true) {
  if (!stopped && energyUsed() >= energyLimit) stop('battery');
  if (stopped) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
  } else {
    await update();
  }
}
