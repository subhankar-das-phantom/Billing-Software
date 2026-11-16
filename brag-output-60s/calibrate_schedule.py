import subprocess
import os
import json

dir_path = r"brag-output-60s\composition\assets\voice"

# Custom speed adjustments per scene to match natural pacing
speeds = {
    1: 1.10, # ~8.8s
    2: 1.05, # ~11.7s
    3: 1.05, # ~7.4s
    4: 1.05, # ~7.8s
    5: 1.15, # ~10.0s
    6: 1.15  # ~7.6s
}

schedule = []
current_start = 1.00 # Frame 30

for i in range(1, 7):
    src = os.path.join(dir_path, f"scene{i}_trimmed.wav")
    dst = os.path.join(dir_path, f"voice_scene_{i}.wav")
    sp = speeds[i]
    cmd = ["ffmpeg", "-y", "-i", src, "-af", f"atempo={sp}", dst]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    probe_cmd = ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", dst]
    probe = subprocess.run(probe_cmd, capture_output=True, text=True, check=True)
    d = float(json.loads(probe.stdout)["format"]["duration"])
    item = {
        "scene": i,
        "file": f"assets/voice/voice_scene_{i}.wav",
        "start": round(current_start, 2),
        "duration": round(d, 2),
        "end": round(current_start + d, 2)
    }
    schedule.append(item)
    print(f"Scene {i}: start={item['start']}s, duration={item['duration']}s, end={item['end']}s")
    # 0.4s pause between scenes
    current_start = round(current_start + d + 0.40, 2)

with open(r"brag-output-60s\voice-schedule.json", "w") as f:
    json.dump(schedule, f, indent=2)

print("Schedule written to voice-schedule.json")
