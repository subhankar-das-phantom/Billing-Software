import os
import subprocess
import wave
import json
import re
import time

SCENES = [
    {
        'id': 'vo-themeB-scene1',
        'voice': 'en-US-AndrewMultilingualNeural',
        'rate': '+18%',
        'pitch': '-1Hz',
        'text': 'Still running your business on clunky 1990s desktop software? Switch to Bharat Enterprise. Modern cloud billing designed for scale.'
    },
    {
        'id': 'vo-themeB-scene2',
        'voice': 'en-US-AndrewMultilingualNeural',
        'rate': '+18%',
        'pitch': '-1Hz',
        'text': 'Generate GST-compliant tax invoices in three seconds. Choose full-sheet A4, thermal rolls, or two-in-one half-sheet cuts with smart row overflow alerts.'
    },
    {
        'id': 'vo-themeB-scene3',
        'voice': 'en-US-AndrewMultilingualNeural',
        'rate': '+18%',
        'pitch': '-1Hz',
        'text': 'Track every single rupee and paisa with real-time Customer Khata. Automatic ledger reconciliation and instant daily cashier closeouts.'
    },
    {
        'id': 'vo-themeB-scene4',
        'voice': 'en-US-AndrewMultilingualNeural',
        'rate': '+18%',
        'pitch': '-1Hz',
        'text': 'Automated FIFO batch tracking with instant expiry alerts. Zero dead stock, protected profit margins, and one-click GST tax slab reports.'
    },
    {
        'id': 'vo-themeB-scene5',
        'voice': 'en-US-AndrewMultilingualNeural',
        'rate': '+18%',
        'pitch': '-1Hz',
        'text': 'Governed by an enterprise Super Admin Control Plane. Diagnostic support sessions, instant multi-branch sync, and cryptographic audit logs.'
    },
    {
        'id': 'vo-themeB-scene6',
        'voice': 'en-US-AndrewMultilingualNeural',
        'rate': '+18%',
        'pitch': '-1Hz',
        'text': 'Stop overpaying for outdated desktop licences. Unlock true enterprise cloud power. Plans start from just 299 rupees per month.'
    }
]

FFMPEG = r'd:\SIDE PROJECTS\Billing Software\video\node_modules\@remotion\compositor-win32-x64-msvc\ffmpeg.exe'
OUT_DIR = r'd:\SIDE PROJECTS\Billing Software\video\public\audio\vo_themeB'
SRC_DIR = r'd:\SIDE PROJECTS\Billing Software\video\src\components\themeB'
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(SRC_DIR, exist_ok=True)

def parse_vtt(vtt_file):
    cues = []
    if not os.path.exists(vtt_file):
        return cues
    with open(vtt_file, 'r', encoding='utf-8') as f:
        content = f.read()
    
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

timing_manifest = {}

for s in SCENES:
    sid = s['id']
    mp3 = os.path.join(OUT_DIR, f"{sid}.mp3")
    wav = os.path.join(OUT_DIR, f"{sid}.wav")
    vtt = os.path.join(OUT_DIR, f"{sid}.vtt")
    
    print(f"Generating {sid} with voice {s['voice']}...")
    cmd_tts = [
        'python', '-m', 'edge_tts',
        '--voice=' + s['voice'],
        '--rate=' + s['rate'],
        '--pitch=' + s['pitch'],
        '--text=' + s['text'],
        '--write-media=' + mp3,
        '--write-subtitles=' + vtt
    ]
    
    # Retry loop for Edge-TTS websocket stability
    for attempt in range(4):
        try:
            res = subprocess.run(cmd_tts, capture_output=True, text=True)
            if res.returncode == 0 and os.path.exists(mp3) and os.path.getsize(mp3) > 1000:
                break
            else:
                print(f"  Attempt {attempt+1} retry: {res.stderr[:100] if res.stderr else 'empty file'}")
                time.sleep(1.5)
        except Exception as e:
            print(f"  Attempt {attempt+1} error: {e}")
            time.sleep(1.5)
    
    # Convert MP3 to 48kHz stereo WAV
    cmd_ff = [
        FFMPEG, '-y',
        '-i', mp3,
        '-ar', '48000',
        '-ac', '2',
        wav
    ]
    subprocess.run(cmd_ff, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    
    # Measure WAV duration
    with wave.open(wav, 'rb') as wf:
        frames = wf.getnframes()
        rate = wf.getframerate()
        dur = frames / float(rate)
    
    cues = parse_vtt(vtt)
    timing_manifest[sid] = {
        'durationSec': round(dur, 2),
        'durationFrames': round(dur * 30),
        'text': s['text'],
        'cues': cues
    }
    print(f" -> {sid}.wav: {dur:.2f}s ({round(dur*30)} frames), {len(cues)} subtitle cues")

# Write subtitles manifest to src/components/themeB/captionsData.json
json_path = os.path.join(SRC_DIR, 'captionsData.json')
with open(json_path, 'w', encoding='utf-8') as f:
    json.dump(timing_manifest, f, indent=2)

print(f"\nManifest successfully written to: {json_path}")
