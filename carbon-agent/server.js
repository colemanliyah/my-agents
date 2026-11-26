// An MCP server with three tools that ask free APIs (no keys) about where this computer is, right now.
// Run: node server.js

import { z } from 'zod';
import { McpServer, createMcpHandler } from '@modelcontextprotocol/server';
import { createMcpExpressApp } from '@modelcontextprotocol/express';
import { toNodeHandler } from '@modelcontextprotocol/node';

async function getJSON(url) {
  const response = await fetch(url);
  return await response.json();
}

// Where are we? ip-api.com guesses the location from this computer's internet connection (no key needed).
// It's a guess: on a VPN it finds the VPN's location instead.
const here = await getJSON('http://ip-api.com/json/?fields=status,city,regionName,country,lat,lon,timezone');
if (here.status !== 'success') {
  console.log('Could not find the location.');
  process.exit();
}
const place = `${here.city}, ${here.regionName}`;
console.log(`Location: ${place} (${here.lat}, ${here.lon})`);

// The local time, so the model knows if it's morning or night
function localTime() {
  return new Date().toLocaleString('en-US', { timeZone: here.timezone });
}

// Send the answer back to the model as text
function reply(name, data) {
  const text = JSON.stringify(data);
  console.log(name, '->', text);
  return { content: [{ type: 'text', text: text }] };
}

function createServer() {
  const server = new McpServer({ name: 'carbon-agent', version: '1.0.0' });

  // 1. Weather from Open-Meteo (°C, km/h, mm)
  server.registerTool(
    'look_outside',
    { description: 'Look outside. Returns the place, the local time and the weather right now.', inputSchema: z.object({}) },
    async () => {
      const data = await getJSON(
        `https://api.open-meteo.com/v1/forecast?latitude=${here.lat}&longitude=${here.lon}` +
          '&current=temperature_2m,apparent_temperature,precipitation,cloud_cover,wind_speed_10m,is_day&timezone=auto',
      );
      // If the API fails (it sometimes says it's overloaded), pass on its error
      if (!data.current) return reply('look_outside', { error: data.reason });
      return reply('look_outside', { place: place, local_time: localTime(), ...data.current, units: data.current_units });
    },
  );

  // 2. Air quality from Open-Meteo
  server.registerTool(
    'smell_the_air',
    { description: 'Check the air quality right now (US AQI, PM2.5, ozone).', inputSchema: z.object({}) },
    async () => {
      const data = await getJSON(
        `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${here.lat}&longitude=${here.lon}` +
          '&current=us_aqi,pm2_5,ozone&timezone=auto',
      );
      if (!data.current) return reply('smell_the_air', { error: data.reason });
      return reply('smell_the_air', { ...data.current, units: data.current_units });
    },
  );

  // 3. Sunrise and sunset from sunrise-sunset.org
  server.registerTool(
    'watch_the_sun',
    { description: 'Find out when the sun rises and sets today.', inputSchema: z.object({}) },
    async () => {
      const data = await getJSON(
        `https://api.sunrise-sunset.org/json?lat=${here.lat}&lng=${here.lon}&formatted=0&tzid=${here.timezone}`,
      );
      if (!data.results) return reply('watch_the_sun', { error: data.status });
      return reply('watch_the_sun', { sunrise: data.results.sunrise, sunset: data.results.sunset, local_time: localTime() });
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
