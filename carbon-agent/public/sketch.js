// A p5.js sketch: the agent's feed keeps growing while it's on, and the energy it used fills up below.
// The agent itself runs in agent.js. Every second, this sketch asks it for the latest feed and energy.
// Run node server.js, then .venv/bin/python meter.py, then open http://localhost:3004

// The budgets: each appliance running for 5 minutes. Wh = W × hours
const minutes = 5;
const budgets = [
  { name: 'LED lightbulb', watts: 10 },
  { name: 'Phone charging', watts: 20 },
  { name: 'Electric stove burner', watts: 1500 },
];
for (let budget of budgets) budget.wh = (budget.watts * minutes) / 60;

// What the agent last told us
let state = { wh: 0, limit: budgets[0].wh, stopped: false, feed: [] };
let connected = false;

function setup() {
  createCanvas(640, 560);

  // A heading, then a button for each budget, and a restart button
  createElement('h3', 'Energy Budget');
  for (let budget of budgets) {
    budget.button = createButton(`${budget.name}<br>${budget.watts} W × ${minutes} min = ${budget.wh.toFixed(2)} Wh`);
    budget.button.mousePressed(() => restart(budget));
  }
  createButton('Restart').mousePressed(() => restart(currentBudget()));

  setInterval(askAgent, 1000);
}

// Ask the agent for its feed and energy
async function askAgent() {
  try {
    const response = await fetch('/state');
    state = await response.json();
    connected = true;
  } catch (error) {
    connected = false;
  }
  for (let budget of budgets) budget.button.class(budget === currentBudget() ? 'on' : '');
}

// Start over from 0 Wh with a budget
function restart(budget) {
  fetch('/restart', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ wh: budget.wh }),
  });
}

function currentBudget() {
  return budgets.find((budget) => abs(budget.wh - state.limit) < 0.001) || budgets[0];
}

// Turn each tool's data into one line of the feed
function feedLine(item) {
  const d = item.data;
  if (d && d.error) return `⚠️  ${item.tool}: ${d.error}`;
  const time = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (item.tool === 'look_outside') {
    return `☁️  Weather: ${d.temperature_2m}°F, ${d.cloud_cover}% cloud cover, wind ${d.wind_speed_10m} km/h, ${d.precipitation} mm of rain`;
  }
  if (item.tool === 'smell_the_air') {
    return `🌫️  Air quality: US AQI ${d.us_aqi}, PM2.5 ${d.pm2_5} µg/m³, ozone ${d.ozone} µg/m³`;
  }
  if (item.tool === 'watch_the_sun') {
    return `☀️  Sun: sunrise ${time(d.sunrise)}, sunset ${time(d.sunset)}`;
  }
  return `📡  ${item.text}`;
}

function draw() {
  // Bright while it's on, dark once it has stopped
  const on = !state.stopped;
  background(on ? 248 : 25);
  const ink = on ? 20 : 120;
  noStroke();

  // Status: a pulsing dot while it's on
  if (!connected) {
    fill(200, 50, 40);
    textSize(16);
    text('Not connected: is meter.py running?', 24, 40);
  } else if (on) {
    fill(232, 163, 23, 130 + 125 * sin(frameCount * 0.1));
    circle(32, 34, 14);
    fill(ink);
    textSize(16);
    text('ALWAYS ON', 48, 40);
  } else {
    fill(200, 60, 50);
    rect(25, 27, 14, 14);
    textSize(16);
    text('STOPPED', 48, 40);
  }

  // The feed: newest at the top, older lines fade away
  textSize(13);
  let y = 70;
  const newest = state.feed.slice().reverse();
  for (let i = 0; i < newest.length && y < 380; i++) {
    const item = newest[i];
    fill(ink, map(i, 0, 12, 255, 40, true));
    text(item.time, 24, y, 90);
    text(feedLine(item), 110, y, width - 134, 40);
    y += item.tool === 'report' ? 48 : 30;
  }

  // The energy used, the meter and the budget
  const budget = currentBudget();
  const fraction = min(1, state.wh / state.limit);
  fill(on ? 225 : 50);
  rect(24, 460, width - 48, 14, 7);
  fill(on ? color(232, 163, 23) : color(200, 60, 50));
  rect(24, 460, (width - 48) * fraction, 14, 7);

  fill(on ? 20 : 230);
  textSize(28);
  text(state.wh.toFixed(3) + ' Wh', 24, 448);

  textSize(13);
  fill(on ? 100 : 160);
  const minutesOn = (state.wh / budget.watts) * 60;
  text(`of ${state.limit.toFixed(2)} Wh: the ${budget.name.toLowerCase()} running for ${minutesOn.toFixed(2)} of ${minutes} minutes`, 24, 500);
  if (!on) {
    fill(230, 90, 80);
    text('Out of energy: the agent has stopped', 24, 525);
  }
}
