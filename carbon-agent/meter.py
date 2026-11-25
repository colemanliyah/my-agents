# Wraps the agent in CodeCarbon.
# CodeCarbon is a Python library, so this script measures the computer's energy,
# starts the JavaScript agent (node agent.js), and every few seconds writes the
# energy the agent has used so far to workspace/energy.json. The agent reads that file.
# Run: .venv/bin/python meter.py

import csv
import json
import os
import subprocess
import time

from codecarbon import EmissionsTracker

os.makedirs('workspace', exist_ok=True)
csv_file = 'workspace/emissions.csv'
energy_file = 'workspace/energy.json'
idle_seconds = 20

# Start fresh every run
if os.path.exists(csv_file):
    os.remove(csv_file)


# Total energy the whole computer has used since the tracker started, in Wh.
# flush() makes CodeCarbon save its numbers to emissions.csv, then we read them back.
def total_wh():
    tracker.flush()
    with open(csv_file) as f:
        row = list(csv.DictReader(f))[-1]
    return float(row['energy_consumed']) * 1000  # kWh -> Wh


# "machine" mode measures the whole computer, so it includes Ollama running the model
tracker = EmissionsTracker(
    project_name='carbon-agent',
    output_dir='workspace',
    tracking_mode='machine',
    measure_power_secs=5,
    on_csv_write='update',  # keep one row in the CSV and update it
    log_level='error',
)
tracker.start()

# 1. Measure the computer doing nothing, to find its idle power (watts)
print(f'Measuring idle power for {idle_seconds} seconds...')
start = time.time()
time.sleep(idle_seconds)
idle_watts = total_wh() / ((time.time() - start) / 3600)
print(f'Idle: {idle_watts:.1f} W')

# 2. Start the agent
agent_start_wh = total_wh()
agent_start_time = time.time()
with open(energy_file, 'w') as f:
    json.dump({'wh': 0}, f)
agent = subprocess.Popen(['node', 'agent.js'])


# The agent's energy = what the computer used since the agent started,
# minus what it would have used anyway sitting idle
def agent_wh():
    hours = (time.time() - agent_start_time) / 3600
    return max(0, total_wh() - agent_start_wh - idle_watts * hours)


try:
    while agent.poll() is None:
        wh = agent_wh()
        with open(energy_file, 'w') as f:
            json.dump({'wh': wh}, f)
        print(f'⚡ agent: {wh:.3f} Wh')
        time.sleep(5)
finally:
    print(f'Agent total: {agent_wh():.3f} Wh (on top of {idle_watts:.1f} W idle)')
    tracker.stop()
    os.remove(energy_file)  # so an old reading is never used by the next run
