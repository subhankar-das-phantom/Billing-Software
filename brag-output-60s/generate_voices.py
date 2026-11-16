import subprocess
import json
import os

scenes = [
    ("scene1", "Most people think billing software is just generating a PDF invoice. But when a distribution business scales, disconnected tools start breaking down."),
    ("scene2", "A product isn't just a number. It's batches, expiry dates, quantities, and landed costs. Bharat Enterprise brings batch-aware inventory and FIFO allocation into the billing workflow."),
    ("scene3", "Create GST-ready invoices with structured tax calculations, precise paise handling, and professional print layouts."),
    ("scene4", "Every invoice, payment, and credit note connects to the customer ledger through transactional workflows, keeping business records aligned."),
    ("scene5", "Behind the business application is a separate platform control plane, with isolated platform identity, TOTP security, role-based access, and tamper-evident audit trails."),
    ("scene6", "Not just an invoice maker. Bharat Enterprise brings billing, inventory, and financial operations together for Indian businesses.")
]

output_dir = r"brag-output-60s\composition\assets\voice"
os.makedirs(output_dir, exist_ok=True)

results = {}

for name, text in scenes:
    out_file = os.path.join(output_dir, f"{name}.wav")
    print(f"Generating {name}...")
    cmd = ["npx", "hyperframes", "tts", text, "--voice", "am_michael", "--output", out_file]
    subprocess.run(cmd, shell=True, check=True)
    
    probe_cmd = ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", out_file]
    probe = subprocess.run(probe_cmd, capture_output=True, text=True, check=True)
    duration = float(json.loads(probe.stdout)["format"]["duration"])
    results[name] = {
        "file": out_file,
        "duration": duration,
        "text": text
    }
    print(f"  {name}: {duration:.2f}s")

with open(r"brag-output-60s\voice-timing.json", "w") as f:
    json.dump(results, f, indent=2)

print("\nAll voice segments generated successfully!")
