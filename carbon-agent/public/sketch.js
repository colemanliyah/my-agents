// The web page for the carbon agent.
// Once a second it asks the agent for its state (the energy used and what it has done) and shows it.

// The budgets: each appliance running for 5 minutes. Wh = W × hours
const budgets = [
  { name: 'LED lightbulb', watts: 10 },
  { name: 'Phone charging', watts: 20 },
  { name: 'Electric stove burner', watts: 1500 },
];

const icons = { update: '📡', energy: '🔋', power_off: '⏻' };

let statusDiv;
let energyDiv;
let feedDiv;

function setup() {
  noCanvas();
  statusDiv = createDiv();
  energyDiv = createDiv();

  // A button for each budget: pressing one starts the agent over from 0 Wh
  createP('Energy budget: 5 Minutes of...');
  for (let budget of budgets) {
    const wh = (budget.watts * 5) / 60;
    const button = createButton(budget.name + ' (' + wh.toFixed(2) + ' Wh)');
    button.mousePressed(() => restart(wh));
  }

  feedDiv = createDiv();
  setInterval(getState, 1000);
}

async function getState() {
  const response = await fetch('/state');
  const state = await response.json();

  // On, or stopped (and why)
  if (state.stopped === 'agent') statusDiv.html('<h2>⏻ The agent powered itself off</h2>');
  else if (state.stopped === 'battery') statusDiv.html('<h2>🪫 The battery ran out</h2>');
  else statusDiv.html('<h2>● Notification Feed </h2>');

  // The energy used so far
  energyDiv.html(
    '<p>' + state.wh.toFixed(3) + ' of ' + state.limit.toFixed(3) + ' Wh used</p>' +
      '<progress value="' + state.wh + '" max="' + state.limit + '"></progress>',
  );

  // The 10 most recent things the agent did, newest first
  let feed = '';
  for (let item of state.feed.slice(-10).reverse()) {
    feed += '<p>' + item.time + ' ' + icons[item.type] + ' ' + item.text + '</p>';
  }
  feedDiv.html(feed);
}

async function restart(wh) {
  await fetch('/restart', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ wh: wh }),
  });
}
