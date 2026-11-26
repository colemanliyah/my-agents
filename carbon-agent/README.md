# carbon-agent

An always-on agent that keeps giving short updates about the weather, air quality and sun where you are, shown as a feed in a p5.js sketch. It watches its own energy with a tool and decides for itself when to power off. If it doesn't decide in time, it's cut off when it has used its energy budget: the energy it takes to run an appliance for 5 minutes. You pick the appliance in the sketch: a 10 W LED lightbulb (0.83 Wh), a 20 W phone charger (1.67 Wh) or a 1500 W electric stove burner (125 Wh). The energy is measured with [CodeCarbon](https://codecarbon.io).

![The agent running: the feed grows and the energy fills up toward the budget](shortdemo.gif)

[▶ Full-quality video (shortdemo.mov)](shortdemo.mov)

The model is **qwen3 (8B)**, running locally with [Ollama](https://ollama.com). 

- `server.js`: MCP server with 3 sensor tools that use free APIs with no keys (Open-Meteo weather, Open-Meteo air quality, sunrise-sunset.org). It finds your location from your internet connection with ip-api.com, which is a guess (on a VPN it finds the VPN's location). Port 3003.
- `agent.js`: the agent loop, running nonstop. The agent has two tools of its own: `check_energy` (energy used, energy left, average cost of an update, about how many updates are left) and `power_off`. Each update, it checks its energy, then either uses its sensors and writes an update or powers itself off. If it reaches `energyLimit` (Wh) first, it's cut off. It also serves `public/` on port 3004 and answers the sketch (`/state`, `/restart`).
- `public/index.html` and `public/sketch.js`: a p5.js sketch. It shows the feed of everything the agent finds, the energy used filling up toward the budget, and buttons to pick a budget or restart from 0 Wh.

## Setup

```
npm install
uv venv .venv && uv pip install --python .venv/bin/python -r requirements.txt
ollama pull qwen3
```

## Run

Terminal 1:
```
node server.js
```

Terminal 2 (this also starts the agent):
```
.venv/bin/python meter.py
```

Then open http://localhost:3004.

CodeCarbon's full measurements go in `workspace/emissions.csv`.

## How the energy is measured

CodeCarbon measures the whole computer, not only the agent. So `meter.py` first measures 20 seconds of idle power and subtracts it: **agent Wh = total Wh − idle W × time**. If nothing else is running, what's left is mostly model inference.

This example was run in **WSL2 (Linux inside Windows)** on a laptop with an NVIDIA GPU, so the result is part measurement, part estimate:

- **GPU: measured** by NVIDIA's power sensor. Most of the inference energy is here.
- **CPU: estimated.** WSL can't reach the CPU's power sensor, so CodeCarbon uses the processor's rated power × how busy it is.
- **RAM: estimated** as a fixed amount, which the idle subtraction cancels out.
- **Not counted:** the screen, fans, Wi-Fi, charging losses and the API servers.

Readings update every ~5–10 seconds, so the agent can go slightly over its budget. CodeCarbon's CO2 numbers aren't used, because they're estimated from an average for the electricity grid in a region it guesses from your IP address. For a fully measured number, use a plug-in wall power meter.

## W vs Wh

- **W (watts)** is a rate: how fast energy is being used right now, like speed.
- **Wh (watt-hours)** is an amount: how much energy was used in total, like distance.

```
Wh = W × hours
hours = Wh ÷ W
```

Example: a 10 W LED bulb on for 1 hour uses 10 Wh. On for 5 minutes (5/60 of an hour), it uses 10 × 5/60 = 0.83 Wh. A 1500 W stove burner on for the same 5 minutes uses 1500 × 5/60 = 125 Wh, 150 times more.
