import asyncio
import os
import edge_tts
import subprocess

SCENES = [
    {
        'id': 'vo-scene1',
        'voice': 'en-US-ChristopherNeural',
        'rate': '+16%',
        'pitch': '-1Hz',
        'text': 'Your ledger says you made twelve lakh rupees. But where did it go? Tally hides it in archaic menus. Marg traps you on one PC. While uncollected khata drains your profits.'
    },
    {
        'id': 'vo-scene2',
        'voice': 'en-US-ChristopherNeural',
        'rate': '+15%',
        'pitch': '-1Hz',
        'text': 'Meet Bharat Enterprise. Instant GST invoicing in fifteen seconds. Clean CGST and SGST splits, instant WhatsApp billing, and one-click printing for A4, A5, and thermal slips.'
    },
    {
        'id': 'vo-scene3',
        'voice': 'en-US-ChristopherNeural',
        'rate': '+15%',
        'pitch': '-1Hz',
        'text': 'Live customer khata with zero rounding drift. Track running balances down to the exact paisa, collect instantly with dynamic UPI QR, and sync payments in real time.'
    },
    {
        'id': 'vo-scene4',
        'voice': 'en-US-ChristopherNeural',
        'rate': '+15%',
        'pitch': '-1Hz',
        'text': 'Automated FIFO batch tracking. Thirty, sixty, and ninety-day expiry radars eliminate dead stock before it costs you a single rupee.'
    },
    {
        'id': 'vo-scene5',
        'voice': 'en-US-ChristopherNeural',
        'rate': '+15%',
        'pitch': '-1Hz',
        'text': 'Governed by a zero-trust Super Admin Control Plane. Real-time multi-tenant telemetry, instant feature overrides, and cryptographic SHA-256 audit logs.'
    },
    {
        'id': 'vo-scene6',
        'voice': 'en-US-ChristopherNeural',
        'rate': '+15%',
        'pitch': '-1Hz',
        'text': 'Ninety percent lower cost than legacy ERPs. Zero training required. Run every store. Control every tenant. Launch your billing platform today.'
    }
]

FFMPEG = r'd:\SIDE PROJECTS\Billing Software\video\node_modules\@remotion\compositor-win32-x64-msvc\ffmpeg.exe'
OUT_DIR = r'd:\SIDE PROJECTS\Billing Software\video\public\audio\vo'

async def generate():
    os.makedirs(OUT_DIR, exist_ok=True)
    results = []
    for scene in SCENES:
        mp3_path = os.path.join(OUT_DIR, f"{scene['id']}.mp3")
        wav_path = os.path.join(OUT_DIR, f"{scene['id']}.wav")
        print(f"Synthesizing {scene['id']} with text: {scene['text'][:40]}...")
        communicate = edge_tts.Communicate(scene['text'], scene['voice'], rate=scene['rate'], pitch=scene['pitch'])
        await communicate.save(mp3_path)
        
        # Convert to 44.1kHz 16-bit WAV
        cmd = [FFMPEG, '-y', '-i', mp3_path, '-acodec', 'pcm_s16le', '-ar', '44100', '-ac', '2', wav_path]
        subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
        
        # Probe wav duration
        import wave
        with wave.open(wav_path, 'rb') as w:
            dur = w.getnframes() / float(w.getframerate())
            frames = dur * 30
            results.append((scene['id'], dur, frames))
    
    print("\n--- Audio Stem Durations ---")
    total_frames = 0
    for sid, dur, frames in results:
        total_frames += frames
        print(f"{sid}: {dur:.2f}s ({frames:.1f} frames @ 30fps)")
    print(f"Total VO Frames: {total_frames:.1f} ({total_frames/30:.2f}s)")

if __name__ == '__main__':
    asyncio.run(generate())

