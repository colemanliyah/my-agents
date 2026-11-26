// A review agent: it writes one-sentence movie reviews until it has
// one bad review (0.00) and one good review (1.00).
// Its tool scores each review with the ml5.js sentiment model, which was trained on movie reviews:
// 0 is negative, 1 is positive.
// Run node server.js then open http://localhost:3005

let sentiment;
let goButton;
let logDiv;

const model = 'qwen3';
// const model = 'gemma4';

// The most steps the agent gets, in case it never reaches the goal
const maxSteps = 20;

const systemPrompt =
  'You are a film critic who writes reviews of a movie. ' +
  'Write one sentence at a time with the say_sentence tool. ' +
  'Each time, you get back its sentiment score, from 0 (negative) to 1 (positive). ' +
  'You need two reviews of the same movie: a bad one that scores 0.00 and a good one that scores 1.00. ' +
  'Keep writing new reviews until you have both. Then stop.';

// The tool: score the sentence with ml5.js
async function saySentence(args) {
  const prediction = await new Promise((resolve) => sentiment.predict(args.sentence, resolve));
  const score = prediction.confidence.toFixed(2);
  createP(score + '  ' + args.sentence).parent(logDiv);
  return 'Score: ' + score;
}

const functions = {
  say_sentence: saySentence,
};

const tools = [
  {
    type: 'function',
    function: {
      name: 'say_sentence',
      description: 'Say a one-sentence movie review and get back its sentiment score (0 to 1)',
      parameters: {
        type: 'object',
        properties: {
          sentence: { type: 'string', description: 'A one-sentence movie review' },
        },
        required: ['sentence'],
      },
    },
  },
];

async function setup() {
  noCanvas();
  // Wait until the sentiment model has loaded
  sentiment = await ml5.sentiment('MovieReviews');

  goButton = createButton('Write a bad review and a good review');
  goButton.mousePressed(runAgent);
  logDiv = createDiv('');
}

async function runAgent() {
  // Only one run at a time: turn the button off until the agent is done
  goButton.attribute('disabled', '');
  logDiv.html('');

  const messages = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: 'Pick a movie and start reviewing.' },
  ];

  // The agent loop, with a limit on the number of steps
  for (let step = 0; step < maxSteps; step++) {
    // Show "Thinking..." while the model works on its next sentence
    const thinking = createP('Thinking...').parent(logDiv);
    const data = await chat(messages, tools);
    thinking.remove();
    messages.push(data.message);

    // If there are no more tool calls, the agent is done: exit the loop!
    if (!data.message.tool_calls) {
      break;
    }

    // Run all of the tools
    for (let call of data.message.tool_calls) {
      const tool = functions[call.function.name];
      const result = await tool(call.function.arguments);
      messages.push({ role: 'tool', tool_name: call.function.name, content: result });
    }
  }

  goButton.removeAttribute('disabled');
}

// Send the conversation to Ollama (by way of server.js) and get the reply
async function chat(messages, tools) {
  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: model, messages: messages, tools: tools, stream: false }),
  });
  return await response.json();
}
