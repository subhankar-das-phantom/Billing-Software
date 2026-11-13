import os
import subprocess
import wave
import re

SCENES = [
    {
        'id': 'vo-scene1',
        'voice': 'en-US-ChristopherNeural',
        'rate': '+22%',
        'pitch': '-1Hz',
        'text': 'Your ledger says you made twelve lakh rupees. But where did it go? Tally hides it in archaic menus. Marg traps you on one PC. While uncollected khata drains your profits.'
    },
    {
        'id': 'vo-scene2',
        'voice': 'en-US-ChristopherNeural',
        'rate': '+22%',
        'pitch': '-1Hz',
        'text': 'Meet Bharat Enterprise. Instant GST invoicing in fifteen seconds. Clean CGST and SGST splits, instant WhatsApp billing, and one-click printing for A4, A5, and thermal slips.'
    },
    {
        'id': 'vo-scene3',
        'voice': 'en-US-ChristopherNeural',
        'rate': '+20%',
        'pitch': '-1Hz',
        'text': 'Live customer khata with zero rounding drift. Track running balances down to the exact paisa, collect instantly with dynamic UPI QR, and sync payments in real time.'
    },
    {
        'id': 'vo-scene4',
        'voice': 'en-US-ChristopherNeural',
        'rate': '+18%',
        'pitch': '-1Hz',
        'text': 'Automated FIFO batch tracking. Thirty, sixty, and ninety-day expiry radars eliminate dead stock before it costs you a single rupee.'
    },
    {
        'id': 'vo-scene5',
        'voice': 'en-US-ChristopherNeural',
        'rate': '+20%',
        'pitch': '-1Hz',
        'text': 'Governed by a zero-trust Super Admin Control Plane. Real-time multi-tenant telemetry, instant feature overrides, and cryptographic SHA-256 audit logs.'
    },
    {
        'id': 'vo-scene6',
        'voice': 'en-US-ChristopherNeural',
        'rate': '+20%',
        'pitch': '-1Hz',
        'text': 'Ninety percent lower cost than legacy ERPs. Zero training required. Run every store. Control every tenant. Launch your billing platform today.'
    }
]

FFMPEG = r'd:\SIDE PROJECTS\Billing Software\video\node_modules\@remotion\compositor-win32-x64-msvc\ffmpeg.exe'
OUT_DIR = r'd:\SIDE PROJECTS\Billing Software\video\public\audio\vo'
os.makedirs(OUT_DIR, exist_ok=True)

def parse_vtt(vtt_file):
    cues = []
    if not os.path.exists(vtt_file):
        return cues
    with open(vtt_file, 'r', encoding='utf-8') as f:
        content = f.read()
    
    # regex for timestamp: 00:00:00.100 --> 00:00:02.963 or with comma
    pattern = r'(\d{2}:\d{2}:\d{2}[,\.]\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}[,\.]\d{3})\s*\n(.*?)(?=\n\n|\n\d+|\Z)'
    matches = re.findall(pattern, content, re.DOTALL)
    for start_str, end_str, text in matches:
        def to_sec(s):
            s = s.replace(',', '.')
            parts = s.split(':')
            return float(parts[0])*3600 + float(parts[1])*60 + float(parts[2])
        start_s = to_sec(start_str)
        end_s = to_sec(end_str)
        clean_text = text.strip().replace('\n', ' ')
        cues.append({
            'startSec': round(start_s, 2),
            'endSec': round(end_s, 2),
            'startFrame': round(start_s * 30),
            'endFrame': round(end_s * 30),
            'text': clean_text
        })
    return cues

all_timing_data = {}

for s in SCENES:
    sid = s['id']
    mp3 = os.path.join(OUT_DIR, f"{sid}.mp3")
    wav = os.path.join(OUT_DIR, f"{sid}.wav")
    vtt = os.path.join(OUT_DIR, f"{sid}.vtt")
    
    print(f"Generating {sid}...")
    # call edge-tts cli
    cmd_tts = [
        'python', '-m', 'edge_tts',
        '--voice=' + s['voice'],
        '--rate=' + s['rate'],
        '--pitch=' + s['pitch'],
        '--text=' + s['text'],
        '--write-media=' + mp3,
        '--write-subtitles=' + vtt
    ]
    subprocess.run(cmd_tts, check=True)
    
    # convert to wav
    cmd_wav = [
        FFMPEG, '-y', '-i', mp3,
        '-acodec', 'pcm_s16le', '-ar', '44100', '-ac', '2',
        wav
    ]
    subprocess.run(cmd_wav, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    
    with wave.open(wav, 'rb') as w:
        dur = w.getnframes() / float(w.getframerate())
        frames = dur * 30
    
    cues = parse_vtt(vtt)
    all_timing_data[sid] = {
        'durationSec': round(dur, 2),
        'durationFrames': round(frames, 1),
        'cues': cues
    }
    print(f"  -> {dur:.2f}s ({frames:.1f} frames). Found {len(cues)} subtitle cues.")

import json
json_path = os.path.join(OUT_DIR, 'vo-timings.json')
with open(json_path, 'w', encoding='utf-8') as f:
    json.dump(all_timing_data, f, indent=2)

print("\nWrote timing data to:", json_path)
