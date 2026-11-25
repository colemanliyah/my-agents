# carbon-agent

An always-on agent that keeps checking the weather, air quality and sun through an MCP server and prints what it finds. It stops when it runs out of its energy budget, which is set to the energy it takes to light an average 10 W lightbulb for 5 minutes (0.833 Wh). The energy is measured with [CodeCarbon](https://codecarbon.io).

- `server.js`: MCP server with 3 tools that use free APIs with no keys (Open-Meteo weather, Open-Meteo air quality, sunrise-sunset.org). Port 3003.
- `agent.js`: the agent loop, running nonstop. It stops when `energyLimit` (Wh) is reached.
- `meter.py`: CodeCarbon is Python, so this script measures the whole computer (including Ollama), measures 20 s of idle power first, runs `node agent.js`, and writes the agent's energy (total minus idle) to `workspace/energy.json` for the agent to read.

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

CodeCarbon's full measurements go in `workspace/emissions.csv`.

## How the energy is measured

CodeCarbon measures the whole computer (`tracking_mode="machine"`), not only the agent. That includes Ollama running the model (inference), the agent, the MCP server and anything else that's running. To isolate the agent, `meter.py` measures 20 seconds of idle power before the agent starts, then subtracts it:

```
agent Wh = (total Wh since the agent started) - (idle W × hours since the agent started)
```

If nothing else is running on the computer, that's mostly the cost of model inference.

### Measured vs. estimated

This example was developed and run in **WSL2 (Linux inside Windows)** on a laptop with an NVIDIA GPU. That setup affects what CodeCarbon can actually measure:

- **GPU: measured.** NVIDIA's power sensor works inside WSL, so the GPU reading is real. With the model running on the GPU, this is most of the agent's energy.
- **CPU: estimated.** WSL can't reach the CPU's power sensor, so CodeCarbon estimates CPU power from the processor's rated power × how busy it is. On native Linux, CodeCarbon could read the CPU's sensor instead.
- **RAM: estimated** as a fixed amount based on how much RAM is installed. It never changes, so the idle subtraction cancels it out.
- **Not counted:** the screen, fans, Wi-Fi, storage, battery and charging losses, and the energy used by the API servers on the internet.

So in this example, the agent's energy is part measurement (GPU) and part estimate (CPU). It's a reasonable picture of the inference cost, not an exact meter reading.

### Other limits

- **Not instant.** CodeCarbon takes a reading every 5 seconds and `meter.py` updates `energy.json` every 5 seconds, so the agent sees a number that can be up to about 10 seconds old. The agent also only checks between steps, so it can go a little over its budget.
- **Idle isn't constant.** While the agent runs, Ollama keeps the model loaded in memory, so the real baseline is a bit higher than the idle reading taken before.
- **No CO2.** CodeCarbon also reports CO2, but that isn't measured: it multiplies energy by an average for the electricity grid in a region it guesses from your IP address. This project uses energy (Wh) only.
- **For a fully measured number**, plug the computer into a wall power meter (a plug-in watt meter or a smart plug that reports power). That captures everything the computer draws.

## W vs Wh

- **W (watts)** is a rate: how fast energy is being used right now, like speed.
- **Wh (watt-hours)** is an amount: how much energy was used in total, like distance.

```
Wh = W × hours
hours = Wh ÷ W
```

Example: a 10 W LED bulb on for 1 hour uses 10 Wh. On for 5 minutes (5/60 of an hour), it uses 10 × 5/60 = 0.833 Wh. That's this agent's budget (`energyLimit` in `agent.js`).
