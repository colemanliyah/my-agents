// An MCP server with three tools that ask free APIs (no keys) about New York City right now.
// Run: node server.js

import { z } from 'zod';
import { McpServer, createMcpHandler } from '@modelcontextprotocol/server';
import { createMcpExpressApp } from '@modelcontextprotocol/express';
import { toNodeHandler } from '@modelcontextprotocol/node';

const latitude = 40.73;
const longitude = -73.99;

// Ask an API and turn the answer into text for the model
async function getJSON(url) {
  const response = await fetch(url);
  return await response.json();
}

function createServer() {
  const server = new McpServer({ name: 'carbon-agent', version: '1.0.0' });

  // 1. Weather from Open-Meteo
  server.registerTool(
    'look_outside',
    { description: 'Look out the window. Returns the weather right now.', inputSchema: z.object({}) },
    async () => {
      const data = await getJSON(
        `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}` +
          '&current=temperature_2m,precipitation,cloud_cover,wind_speed_10m,is_day&temperature_unit=fahrenheit&timezone=auto',
      );
      // If the API fails (it sometimes says it's overloaded), pass on its error
      const text = JSON.stringify(data.current || { error: data.reason });
      console.log('look_outside ->', text);
      return { content: [{ type: 'text', text: text }] };
    },
  );

  // 2. Air quality from Open-Meteo
  server.registerTool(
    'smell_the_air',
    { description: 'Check the air quality right now (US AQI, PM2.5, ozone).', inputSchema: z.object({}) },
    async () => {
      const data = await getJSON(
        `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${latitude}&longitude=${longitude}` +
          '&current=us_aqi,pm2_5,ozone&timezone=auto',
      );
      // If the API fails (it sometimes says it's overloaded), pass on its error
      const text = JSON.stringify(data.current || { error: data.reason });
      console.log('smell_the_air ->', text);
      return { content: [{ type: 'text', text: text }] };
    },
  );

  // 3. Sunrise and sunset from sunrise-sunset.org
  server.registerTool(
    'watch_the_sun',
    { description: 'Find out when the sun rises and sets today.', inputSchema: z.object({}) },
    async () => {
      const data = await getJSON(
        `https://api.sunrise-sunset.org/json?lat=${latitude}&lng=${longitude}&formatted=0&tzid=America/New_York`,
      );
      if (!data.results) return { content: [{ type: 'text', text: JSON.stringify({ error: data.status }) }] };
      const text = JSON.stringify({ sunrise: data.results.sunrise, sunset: data.results.sunset, now: new Date().toLocaleString('en-US', { timeZone: 'America/New_York' }) });
      console.log('watch_the_sun ->', text);
      return { content: [{ type: 'text', text: text }] };
    },
  );

  return server;
}

const handler = toNodeHandler(createMcpHandler(createServer));
const app = createMcpExpressApp();
app.all('/mcp', (req, res) => handler(req, res, req.body));

const port = Number(process.env.PORT || 3003);
app.listen(port, () => {
  console.log(`MCP server running on http://localhost:${port}/mcp`);
});
