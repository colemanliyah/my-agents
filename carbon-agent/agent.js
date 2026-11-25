// A persistent agent that continuously fetches data you could otherwise receive as notifications,
// whose persistence is limited by the energy it takes to run the agent on this computer.
// The tools live on the MCP server (server.js), like 2-mcp-agent.js.
// The energy comes from CodeCarbon: meter.py measures the computer and writes workspace/energy.json.
// The visual is a p5.js sketch in public/ that asks this file for the latest feed and energy.
// Run the server in one terminal (node server.js) and the meter in another (.venv/bin/python meter.py).
// The meter starts this file for you. Then open http://localhost:3004 to watch it.

import { Ollama } from 'ollama';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import express from 'express';
import * as fs from 'fs';

// you can connect to an external Ollama instance or your local one
const ollama = new Ollama({ host: process.env.OLLAMA_HOST || 'http://localhost:11434' });

const model = 'qwen3';
// The energy budget in watt-hours. The sketch can change it (lightbulb, phone, stove).
// Starts as a 10 W lightbulb on for 5 minutes: 10 W × 5/60 hour = 0.833 Wh.
let energyLimit = (10 * 5) / 60;
const energyFile = 'workspace/energy.json';

const systemPrompt = `You are a small sensing device. You are always on.
You run on a limited supply of electricity, and every thought and every reading uses some of it.
Each reading, use all three sensors (weather, air quality, sun), then report what you find in one or two sentences.`;

// The energy reading only exists while meter.py is running
if (!fs.existsSync(energyFile)) {
  console.log('No energy reading. Start the agent with: .venv/bin/python meter.py');
  process.exit();
}

// Energy used since the last restart (in watt-hours), from CodeCarbon.
// Once the agent stops, the number is frozen: the computer keeps using a little
// more than idle afterwards (the model stays loaded), but that's not the agent working.
let startWh = 0;
let stopped = false;
let stoppedWh = 0;
function meterReading() {
  return JSON.parse(fs.readFileSync(energyFile, 'utf-8')).wh;
}
function energyUsed() {
  if (stopped) return stoppedWh;
  return meterReading() - startWh;
}

// Everything the agent has found, for the sketch to show
let feed = [];
function addToFeed(item) {
  item.id = feed.length;
  item.time = new Date().toLocaleTimeString();
  feed.push(item);
}

// The sketch in public/ asks for the latest state, and can restart the agent with a new budget
const app = express();
app.use(express.static('public'));
app.use(express.json());
app.get('/state', (req, res) => {
  res.json({ wh: energyUsed(), limit: energyLimit, stopped: stopped, feed: feed.slice(-30) });
});
app.post('/restart', (req, res) => {
  energyLimit = req.body.wh;
  startWh = meterReading();
  stopped = false;
  console.log(`🔄 Restart with a budget of ${energyLimit.toFixed(3)} Wh`);
  res.end();
});
app.listen(3004, () => console.log('Watch it at http://localhost:3004'));

// Connect to the MCP server and ask what tools it has
const client = new Client({ name: 'carbon-agent', version: '1.0.0' });
await client.connect(new StreamableHTTPClientTransport(new URL('http://localhost:3003/mcp')));
const list = await client.listTools();

const tools = [];
for (let tool of list.tools) {
  console.log('Found a tool:', tool.name);
  tools.push({
    type: 'function',
    function: { name: tool.name, description: tool.description, parameters: tool.inputSchema },
  });
}

// One reading: a short agent loop where the model uses its sensors and reports
async function sense() {
  const left = energyLimit - energyUsed();
  const messages = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: `You have ${left.toFixed(3)} Wh of energy left (out of ${energyLimit.toFixed(3)} Wh). Take a reading.` },
  ];

  for (let step = 0; step < 5; step++) {
    // Out of energy: stop using tools, even in the middle of a reading
    if (energyUsed() >= energyLimit) break;

    const response = await ollama.chat({ model: model, messages: messages, tools: tools });
    messages.push(response.message);
    if (!response.message.tool_calls) {
      console.log('📡', response.message.content);
      addToFeed({ tool: 'report', text: response.message.content });
      break;
    }

    for (let call of response.message.tool_calls) {
      // Ask the MCP server to run the tool
      let text;
      try {
        const result = await client.callTool({ name: call.function.name, arguments: call.function.arguments });
        text = result.content[0].text;
        addToFeed({ tool: call.function.name, data: JSON.parse(text) });
      } catch (error) {
        text = 'Error: ' + error.message;
        addToFeed({ tool: call.function.name, data: { error: 'unavailable right now' } });
      }
      console.log(call.function.name, '->', text);
      messages.push({ role: 'tool', tool_name: call.function.name, content: text });
    }
  }
}

function wait(seconds) {
  return new Promise((resolve) => setTimeout(resolve, seconds * 1000));
}

// Always on: keep sensing while there's energy left.
// Out of energy, it stops until the sketch restarts it. Quit with control-C.
while (true) {
  if (!stopped && energyUsed() >= energyLimit) {
    stoppedWh = energyUsed();
    stopped = true;
    console.log(`🪫 Out of energy: ${stoppedWh.toFixed(3)} Wh used. Stopped.`);
  }
  if (stopped) {
    await wait(1);
  } else {
    await sense();
    console.log(`(${energyUsed().toFixed(3)} of ${energyLimit.toFixed(3)} Wh used)`);
  }
}
