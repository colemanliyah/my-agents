// The same server as 6-drawing: it passes chat requests from the
// p5.js sketch in public/ along to Ollama. The agent loop is in the sketch,
// because the ml5.js sentiment model runs in the browser.
// Run node server.js then open http://localhost:3005

import express from 'express';
import { Ollama } from 'ollama';

// you can connect to an external Ollama instance or your local one
const ollama = new Ollama({ host: process.env.OLLAMA_HOST || 'http://localhost:11434' });

const app = express();
app.use(express.json());
app.use(express.static('public'));

app.post('/api/chat', async (request, response) => {
  // The browser sends everything Ollama needs (model, messages, tools, etc.)
  const reply = await ollama.chat(request.body);
  response.json(reply);
});

app.listen(3005, () => {
  console.log('http://localhost:3005');
});
