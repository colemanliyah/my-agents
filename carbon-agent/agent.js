// An always-on device that keeps sensing its surroundings until it runs out of energy.
// The tools live on the MCP server (server.js), like 2-mcp-agent.js.
// The energy comes from CodeCarbon: meter.py measures the computer and writes workspace/energy.json.
// Run the server in one terminal (node server.js) and the meter in another (.venv/bin/python meter.py).
// The meter starts this file for you.

import { Ollama } from 'ollama';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import * as fs from 'fs';

// you can connect to an external Ollama instance or your local one
const ollama = new Ollama({ host: process.env.OLLAMA_HOST || 'http://localhost:11434' });

const model = 'qwen3';
// The energy budget in watt-hours: enough to keep a 10 W lightbulb on for 5 minutes.
// 10 W × 5/60 hour = 0.833 Wh. When the agent has used this much, it stops.
const energyLimit = (10 * 5) / 60;
const energyFile = 'workspace/energy.json';

const systemPrompt = `You are a small sensing device. You are always on.
You run on a limited supply of electricity, and every thought and every reading uses some of it.
Each reading, use all three sensors (weather, air quality, sun), then report what you find in one or two sentences.`;

// How much energy the agent has used so far (in watt-hours), from CodeCarbon
function energyUsed() {
  return JSON.parse(fs.readFileSync(energyFile, 'utf-8')).wh;
}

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
      break;
    }

    for (let call of response.message.tool_calls) {
      // Ask the MCP server to run the tool
      const result = await client.callTool({ name: call.function.name, arguments: call.function.arguments });
      const text = result.content[0].text;
      console.log(call.function.name, '->', text);
      messages.push({ role: 'tool', tool_name: call.function.name, content: text });
    }
  }
}

// Always on: keep sensing until the energy runs out
while (energyUsed() < energyLimit) {
  await sense();
  console.log(`(${energyUsed().toFixed(3)} of ${energyLimit.toFixed(3)} Wh used)`);
}

console.log(`🪫 Out of energy: ${energyUsed().toFixed(3)} Wh used. Shutting down.`);
await client.close();
