# carbon-agent

An always-on sensing device: it keeps checking the weather, air quality and sun through an MCP server and prints what it finds, until the agent has used its **energy budget**. The budget is measured with [CodeCarbon](https://codecarbon.io).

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

## How the energy is measured (and what's approximate)

**What's counted.** CodeCarbon measures the whole computer (`tracking_mode="machine"`), so it includes Ollama running the model (inference), the agent, the MCP server and anything else that's running. Before the agent starts, `meter.py` measures 20 seconds of idle power. The agent's energy is:

```
agent Wh = (total Wh since the agent started) - (idle W × hours since the agent started)
```

If nothing else is running on the computer, that's mostly the cost of model inference.

**Each part, on this laptop (Ryzen 7 8845HS + RTX 4070 Laptop, Windows/WSL2):**
- **GPU: measured.** It's read from the NVIDIA power sensor (NVML). This is where most of the inference energy is.
- **CPU: estimated.** In WSL, CodeCarbon can't read the CPU's power sensor (RAPL), so it estimates power from the CPU model's rated power (TDP) × how busy the CPU is.
- **RAM: estimated.** It's a fixed number based on how much RAM is installed (10 W here). It doesn't change, so the idle subtraction removes it.
- **Not counted at all:** the screen, fans, Wi-Fi, storage, battery charging losses, and the power drawn by the API servers on the internet.

**Not fully live.** CodeCarbon takes a measurement every 5 seconds and `meter.py` updates `energy.json` every 5 seconds, so the number the agent sees can lag by up to ~10 seconds. The agent also only checks between steps, so it can go a little over its limit.

**Idle isn't perfectly constant.** While the agent runs, Ollama keeps the model loaded on the GPU, so the computer's baseline is slightly higher than the idle measurement taken before.

**CO2.** CodeCarbon finds your location from your IP address and uses that region's electricity mix. Here it says Québec, which is mostly hydro, so the CO2 numbers are very low. Wh is the more reliable number.

**For a fully measured number:** plug the laptop into a wall power meter (a plug-in watt meter or a smart plug that reports power). Or run on native Linux, where CodeCarbon can read the CPU's power sensor.

**Wh vs W.** W (watts) is a rate: how fast energy is being used right now. Wh (watt-hours) is an amount: watts × hours. A 10 W LED bulb on for 1 hour uses 10 Wh, so 2 Wh is about 12 minutes of that bulb.
