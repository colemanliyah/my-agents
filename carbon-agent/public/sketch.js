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

// Turn each tool's data into a feed post: an icon, a title and the text
function post(item) {
  const d = item.data;
  if (d && d.error) return { icon: '⚠️', title: item.tool, body: d.error };
  const time = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (item.tool === 'look_outside') {
    return { icon: '☁️', title: 'Weather', body: `${d.temperature_2m}°F, ${d.cloud_cover}% cloud cover, wind ${d.wind_speed_10m} km/h, ${d.precipitation} mm of rain` };
  }
  if (item.tool === 'smell_the_air') {
    return { icon: '🌫️', title: 'Air quality', body: `US AQI ${d.us_aqi}, PM2.5 ${d.pm2_5} µg/m³, ozone ${d.ozone} µg/m³` };
  }
  if (item.tool === 'watch_the_sun') {
    return { icon: '☀️', title: 'Sun', body: `Sunrise ${time(d.sunrise)}, sunset ${time(d.sunset)}` };
  }
  return { icon: '📡', title: 'Agent', body: item.text };
}

// Each post is a card. Reports from the agent are longer, so their cards are taller.
function cardHeight(item) {
  return item.tool === 'report' ? 84 : 58;
}

// When new posts arrive, the feed slides down to make room
let slide = 0;
let lastId = -1;

function draw() {
  // Bright while it's on, dark once it has stopped
  const on = !state.stopped;
  background(on ? 248 : 25);
  const ink = on ? 20 : 120;
  noStroke();

  // The feed: newest post on top, sliding in from above
  const newest = state.feed.slice().reverse();
  // (no sliding for the posts already there when the page opens)
  if (lastId >= 0) {
    for (let item of newest) {
      if (item.id > lastId) slide += cardHeight(item) + 10;
    }
  }
  if (newest.length) lastId = newest[0].id;
  slide = lerp(slide, 0, 0.12);

  let y = 64 - slide;
  for (let item of newest) {
    const h = cardHeight(item);
    if (y + h > 400) break;
    const p = post(item);
    // The card
    fill(on ? 255 : 40);
    stroke(on ? 225 : 55);
    rect(24, y, width - 48, h, 12);
    noStroke();
    // Icon, title, time and text
    textSize(20);
    text(p.icon, 38, y + 30);
    fill(ink);
    textSize(13);
    textStyle(BOLD);
    text(p.title, 72, y + 22);
    textStyle(NORMAL);
    fill(on ? 140 : 100);
    textAlign(RIGHT);
    text(item.time, width - 38, y + 22);
    textAlign(LEFT);
    fill(ink);
    text(p.body, 72, y + 28, width - 120, h - 32);
    y += h + 10;
  }

  // Cover posts sliding in behind the status line
  fill(on ? 248 : 25);
  rect(0, 0, width, 58);
  drawStatus(on, ink);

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

// Status: a pulsing dot while it's on
function drawStatus(on, ink) {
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
}
