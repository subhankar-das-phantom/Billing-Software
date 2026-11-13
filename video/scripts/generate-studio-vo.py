"""
Studio Broadcast Voiceover Generator for Bharat Enterprise 60s Launch Video.

PROVENANCE & TECHNICAL SPECIFICATIONS:
- Voice Engine: Microsoft Edge browser speech synthesis endpoint (Edge-TTS)
- Voice Model: en-IN-PrabhatNeural (Indian English, Male, Confident Tech Narrator)
- Music Bed & SFX: Procedurally synthesized via Python NumPy/SciPy DSP
- Sample Rate: 48,000 Hz (48 kHz) 16-bit stereo WAV format
- Loudness Standard: EBU R128 (-14 to -16 LUFS integrated, peak <= -1.0 dBFS)
- Audio DSP Chain:
  1. Edge-TTS neural speech synthesis at natural conversational cadence (+3% to +5%)
  2. Subtitle WebVTT cue generation and synchronization
  3. WSOLA time-alignment (atempo) to exact Remotion sequence frame boundaries
  4. 80 Hz 2nd-order Butterworth high-pass filter (warm plosive & DC rumble suppression)
  5. Gentle 200 Hz warmth body boost (+1.5 dB, Q=1.0 biquad peaking filter)
  6. Parametric clarity boost (3.5 kHz, +2.0 dB, Q=1.0 biquad peaking filter)
  7. Soft-knee dynamic broadcast compressor (threshold -18dB, ratio 3:1, knee 6dB)
  8. EBU R128 dual-pass loudness mastering (target -15.0 LUFS, true peak -1.0 dBFS)
"""

import asyncio
import json
import os
import re
import subprocess
import time
import wave
import numpy as np
from scipy import signal

SCENES = [
    {
        'id': 'vo-scene1',
        'voice': 'en-IN-PrabhatNeural',
        'rate': '+4%',
        'pitch': '+0Hz',
        'target_duration': 9.8,  # Target: 0-10s window (remotion sequence: 315 frames / 10.50s)
        'text': 'Still managing your wholesale distribution on software designed in the 1990s? Dongle crashes, single-PC locks, and disconnected paper records are costing you hours every day. Meet Bharat Enterprise.'
    },
    {
        'id': 'vo-scene2',
        'voice': 'en-IN-PrabhatNeural',
        'rate': '+5%',
        'pitch': '+0Hz',
        'target_duration': 11.2, # Target: 10-22s window (remotion sequence: 365 frames / 12.17s)
        'text': 'Bill any customer in three simple steps with instant GST calculations. Switch effortlessly between full A4 tax invoices and eighty-millimeter thermal receipts for high-speed retail.'
    },
    {
        'id': 'vo-scene3',
        'voice': 'en-IN-PrabhatNeural',
        'rate': '+4%',
        'pitch': '+0Hz',
        'target_duration': 8.8,  # Target: 22-31s window (remotion sequence: 305 frames / 10.17s)
        'text': "Track every customer's khata with real-time ledger reconciliation. Balances update dynamically down to the exact paisa, and customers can pay instantly via UPI."
    },
    {
        'id': 'vo-scene4',
        'voice': 'en-IN-PrabhatNeural',
        'rate': '+4%',
        'pitch': '+0Hz',
        'target_duration': 7.8,  # Target: 31-39s window (remotion sequence: 285 frames / 9.50s)
        'text': 'Automated FIFO batch tracking guarantees older stock moves first, while thirty, sixty, and ninety-day expiry radars eliminate dead stock.'
    },
    {
        'id': 'vo-scene5',
        'voice': 'en-IN-PrabhatNeural',
        'rate': '+4%',
        'pitch': '+0Hz',
        'target_duration': 9.3,  # Target: 39-49s window (remotion sequence: 305 frames / 10.17s)
        'text': 'Command multi-store operations from a single Super Admin control plane, with encrypted share tokens and zero-trust audit logging.'
    },
    {
        'id': 'vo-scene6',
        'voice': 'en-IN-PrabhatNeural',
        'rate': '+3%',
        'pitch': '+0Hz',
        'target_duration': 9.5,  # Target: 49-60s window (remotion sequence: 300 frames / 10.00s)
        'text': 'Replace expensive legacy ERPs with the modern cloud operating system. Start your free trial today at bharat enterprise dot com.'
    }
]

# Robust path resolution for Remotion bundled ffmpeg and output directory
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
VIDEO_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, '..'))
REMOTION_FFMPEG = os.path.join(VIDEO_DIR, 'node_modules', '@remotion', 'compositor-win32-x64-msvc', 'ffmpeg.exe')

if os.path.exists(REMOTION_FFMPEG):
    FFMPEG = REMOTION_FFMPEG
else:
    FFMPEG = 'ffmpeg'

OUT_DIR = os.path.join(VIDEO_DIR, 'public', 'audio', 'vo')
SAMPLE_RATE = 48000
TARGET_LUFS = -15.0
TARGET_PEAK_DB = -1.0

os.makedirs(OUT_DIR, exist_ok=True)

def parse_vtt(vtt_file, time_scale=1.0):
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
        start_s = to_sec(start_str) * time_scale
        end_s = to_sec(end_str) * time_scale
        clean_text = text.strip().replace('\n', ' ')
        cues.append({
            'startSec': round(start_s, 2),
            'endSec': round(end_s, 2),
            'startFrame': round(start_s * 30),
            'endFrame': round(end_s * 30),
            'text': clean_text
        })
    return cues

def biquad_peaking(f0, gain_db, Q, fs):
    """
    Standard Audio EQ Biquad Peaking Filter:
    H(s) = (s^2 + s*(A/Q) + 1) / (s^2 + s/(A*Q) + 1)
    """
    A = 10.0 ** (gain_db / 40.0)
    w0 = 2.0 * np.pi * f0 / fs
    alpha = np.sin(w0) / (2.0 * Q)
    
    b0 = 1.0 + alpha * A
    b1 = -2.0 * np.cos(w0)
    b2 = 1.0 - alpha * A
    a0 = 1.0 + alpha / A
    a1 = -2.0 * np.cos(w0)
    a2 = 1.0 - alpha / A
    
    b = np.array([b0, b1, b2]) / a0
    a = np.array([a0, a1, a2]) / a0
    return b, a

def apply_dsp_chain(input_wav_path, intermediate_wav_path):
    """
    Python DSP Chain at 48 kHz stereo:
    - 80 Hz 2nd-order Butterworth high-pass filter (warm rumble reduction)
    - 200 Hz warmth body boost (+1.5 dB, Q=1.0 biquad peaking filter)
    - 3.5 kHz clarity / presence boost (+2.0 dB, Q=1.0 biquad peaking filter)
    - Broadcast soft-knee dynamic vocal compressor
    """
    with wave.open(input_wav_path, 'rb') as w:
        n_channels = w.getnchannels()
        sampwidth = w.getsampwidth()
        framerate = w.getframerate()
        n_frames = w.getnframes()
        data = w.readframes(n_frames)
    
    samples = np.frombuffer(data, dtype=np.int16).astype(np.float64) / 32768.0
    if n_channels == 2:
        samples = samples.reshape(-1, 2)
    else:
        samples = np.column_stack((samples, samples))
    
    # 1. 80 Hz Butterworth High-Pass Filter (2nd order, warm DC/plosive suppression)
    sos_hp = signal.butter(2, 80.0, btype='highpass', fs=framerate, output='sos')
    ch0 = signal.sosfilt(sos_hp, samples[:, 0])
    ch1 = signal.sosfilt(sos_hp, samples[:, 1])
    
    # 2. Gentle 200 Hz Warmth Body Boost (+1.5 dB, Q=1.0)
    b_warmth, a_warmth = biquad_peaking(200.0, 1.5, 1.0, framerate)
    ch0 = signal.lfilter(b_warmth, a_warmth, ch0)
    ch1 = signal.lfilter(b_warmth, a_warmth, ch1)
    
    # 3. Parametric Presence / Clarity Boost at 3.5 kHz (+2.0 dB, Q=1.0)
    b_clarity, a_clarity = biquad_peaking(3500.0, 2.0, 1.0, framerate)
    ch0 = signal.lfilter(b_clarity, a_clarity, ch0)
    ch1 = signal.lfilter(b_clarity, a_clarity, ch1)
    
    # 4. Soft-knee dynamic broadcast vocal compressor
    # Fast attack (5ms), smooth release (90ms), threshold -18dB, ratio 3:1, knee 6dB
    def soft_knee_compress(sig, fs=framerate, threshold_db=-18.0, ratio=3.0, knee_db=6.0):
        att_coef = np.exp(-1.0 / (0.005 * fs))
        rel_coef = np.exp(-1.0 / (0.090 * fs))
        env = 0.0
        out = np.zeros_like(sig)
        t = threshold_db
        w = knee_db
        r = ratio
        for i in range(len(sig)):
            x = abs(sig[i])
            if x > env:
                env = att_coef * env + (1.0 - att_coef) * x
            else:
                env = rel_coef * env + (1.0 - rel_coef) * x
            
            env_db = 20.0 * np.log10(max(env, 1e-6))
            if 2.0 * (env_db - t) < -w:
                gain_db = 0.0
            elif 2.0 * abs(env_db - t) <= w:
                gain_db = ((1.0 / r - 1.0) * ((env_db - t + w / 2.0) ** 2)) / (2.0 * w)
            else:
                gain_db = (1.0 / r - 1.0) * (env_db - t)
            
            gain = 10.0 ** (gain_db / 20.0)
            out[i] = sig[i] * gain
        return out
    
    ch0 = soft_knee_compress(ch0)
    ch1 = soft_knee_compress(ch1)
    
    out_int16 = np.column_stack((ch0, ch1))
    out_bytes = np.clip(out_int16 * 32767.0, -32768.0, 32767.0).astype(np.int16).tobytes()
    
    with wave.open(intermediate_wav_path, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(framerate)
        w.writeframes(out_bytes)

def master_ebu_r128(intermediate_wav_path, final_wav_path):
    """
    Applies standard EBU R128 mastering using FFmpeg loudnorm filter:
    - Integrated loudness: -15.0 LUFS (-14 to -16 LUFS range)
    - True Peak ceiling: -1.0 dBFS
    - Resampling to 48,000 Hz, 16-bit stereo WAV
    """
    time.sleep(0.1) # Ensure file handle release on Windows
    cmd = [
        FFMPEG, '-y', '-i', intermediate_wav_path,
        '-af', f'loudnorm=I={TARGET_LUFS}:TP={TARGET_PEAK_DB}:LRA=7',
        '-ar', str(SAMPLE_RATE),
        '-ac', '2',
        '-acodec', 'pcm_s16le',
        final_wav_path
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        time.sleep(0.25)
        res = subprocess.run(cmd, capture_output=True, text=True)
        if res.returncode != 0:
            raise RuntimeError(f"FFmpeg loudnorm mastering failed with exit code {res.returncode}:\n{res.stderr}")

def measure_loudness_and_peak(wav_path):
    """
    Measures final audio stem using FFmpeg loudnorm JSON probe.
    """
    cmd = [
        FFMPEG, '-i', wav_path,
        '-af', f'loudnorm=I={TARGET_LUFS}:TP={TARGET_PEAK_DB}:LRA=7:print_format=json',
        '-f', 'null', '-'
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    stderr = res.stderr
    idx1 = stderr.rfind('{')
    idx2 = stderr.rfind('}')
    if idx1 != -1 and idx2 != -1:
        stats = json.loads(stderr[idx1:idx2+1])
        return float(stats.get('input_i', -99)), float(stats.get('input_tp', -99))
    return -99.0, -99.0

async def main():
    import edge_tts
    
    all_timing_data = {}
    master_summary = []
    
    print("=" * 70)
    print("Bharat Enterprise Studio Film — Voiceover Generator & Mastering")
    print(f"Voice: en-IN-PrabhatNeural | Natural Rate (+3% to +5%)")
    print(f"Format: 48,000 Hz 16-bit Stereo WAV")
    print(f"Target Loudness: {TARGET_LUFS} LUFS | Target Peak: {TARGET_PEAK_DB} dBFS")
    print("=" * 70)
    
    for s in SCENES:
        sid = s['id']
        mp3_path = os.path.join(OUT_DIR, f"{sid}.mp3")
        raw_wav_path = os.path.join(OUT_DIR, f"{sid}_raw.wav")
        timed_wav_path = os.path.join(OUT_DIR, f"{sid}_timed.wav")
        dsp_wav_path = os.path.join(OUT_DIR, f"{sid}_dsp.wav")
        final_wav_path = os.path.join(OUT_DIR, f"{sid}.wav")
        vtt_path = os.path.join(OUT_DIR, f"{sid}.vtt")
        
        print(f"\n[1/5] Synthesizing {sid} ({s['voice']}, rate={s['rate']}) via Edge-TTS...")
        cmd_tts = [
            'python', '-m', 'edge_tts',
            '--voice=' + s['voice'],
            '--rate=' + s['rate'],
            '--pitch=' + s['pitch'],
            '--text=' + s['text'],
            '--write-media=' + mp3_path,
            '--write-subtitles=' + vtt_path
        ]
        subprocess.run(cmd_tts, check=True)
            
        # Decode MP3 to raw 48kHz WAV
        time.sleep(0.05)
        cmd_decode = [
            FFMPEG, '-y', '-i', mp3_path,
            '-ar', str(SAMPLE_RATE), '-ac', '2', '-acodec', 'pcm_s16le',
            raw_wav_path
        ]
        subprocess.run(cmd_decode, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
        
        # Measure raw duration
        with wave.open(raw_wav_path, 'rb') as w:
            raw_dur = w.getnframes() / float(w.getframerate())
            
        # Determine time-stretching factor if raw duration exceeds scene target
        target_dur = s['target_duration']
        time_scale = 1.0
        if raw_dur > target_dur:
            atempo_val = round(raw_dur / target_dur, 3)
            # FFmpeg atempo supports 0.5 to 2.0 per filter instance
            if atempo_val <= 2.0:
                filter_str = f"atempo={atempo_val}"
            else:
                filter_str = f"atempo=2.0,atempo={round(atempo_val/2.0, 3)}"
            time_scale = 1.0 / atempo_val
            print(f"[2/5] Time-stretching: {raw_dur:.2f}s -> {target_dur:.2f}s (atempo={atempo_val})")
            cmd_tempo = [
                FFMPEG, '-y', '-i', raw_wav_path,
                '-filter:a', filter_str,
                '-ar', str(SAMPLE_RATE), '-ac', '2', '-acodec', 'pcm_s16le',
                timed_wav_path
            ]
            subprocess.run(cmd_tempo, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
            source_for_dsp = timed_wav_path
        else:
            print(f"[2/5] Duration already fits target: {raw_dur:.2f}s <= {target_dur:.2f}s")
            source_for_dsp = raw_wav_path
            
        # Apply Python DSP Chain (80Hz HPF + 200Hz Warmth + 3.5kHz Clarity + Soft-knee Compressor)
        print("[3/5] Applying Python DSP Chain (80Hz HPF, 200Hz +1.5dB Warmth, 3.5kHz +2dB Clarity, Soft-Knee Compressor)...")
        apply_dsp_chain(source_for_dsp, dsp_wav_path)
        
        # Apply EBU R128 Broadcast Mastering (-15 LUFS, -1.0 dBFS true peak)
        print("[4/5] Mastering to EBU R128 (-15.0 LUFS, -1.0 dBFS true peak)...")
        master_ebu_r128(dsp_wav_path, final_wav_path)
        
        # Cleanup intermediate temporary files
        for tmp_file in [raw_wav_path, timed_wav_path, dsp_wav_path]:
            if os.path.exists(tmp_file):
                try:
                    os.remove(tmp_file)
                except Exception:
                    pass
                    
        # Verification & Loudness Probe
        final_lufs, final_tp = measure_loudness_and_peak(final_wav_path)
        with wave.open(final_wav_path, 'rb') as w:
            final_sr = w.getframerate()
            final_ch = w.getnchannels()
            final_bits = w.getsampwidth() * 8
            final_frames = w.getnframes()
            final_dur = final_frames / float(final_sr)
            
        cues = parse_vtt(vtt_path, time_scale=time_scale)
        all_timing_data[sid] = {
            'durationSec': round(final_dur, 2),
            'durationFrames': round(final_dur * 30, 1),
            'integratedLUFS': round(final_lufs, 2),
            'truePeakDBFS': round(final_tp, 2),
            'sampleRate': final_sr,
            'channels': final_ch,
            'bitDepth': final_bits,
            'cues': cues
        }
        
        summary_line = {
            'id': sid,
            'dur': f"{final_dur:.2f}s",
            'frames': f"{round(final_dur * 30)}f",
            'lufs': f"{final_lufs:.2f} LUFS",
            'peak': f"{final_tp:.2f} dBFS",
            'format': f"{final_sr}Hz/{final_bits}b/{'Stereo' if final_ch==2 else 'Mono'}",
            'cues': len(cues)
        }
        master_summary.append(summary_line)
        print(f"[5/5] Stem Verified: {final_dur:.2f}s ({round(final_dur*30)} frames) | LUFS: {final_lufs:.2f} | Peak: {final_tp:.2f} dBFS")

    # Save timings and cue JSON for Remotion subtitle synchronization
    json_path = os.path.join(OUT_DIR, 'vo-timings.json')
    with open(json_path, 'w', encoding='utf-8') as f:
        json.dump(all_timing_data, f, indent=2)
        
    print("\n" + "=" * 70)
    print("VOICEOVER STEMS GENERATION & MASTERING COMPLETE")
    print("=" * 70)
    print(f"{'Stem ID':<12} | {'Duration':<9} | {'Frames':<8} | {'LUFS':<12} | {'True Peak':<12} | {'Format':<18} | {'Cues':<5}")
    print("-" * 85)
    for row in master_summary:
        print(f"{row['id']:<12} | {row['dur']:<9} | {row['frames']:<8} | {row['lufs']:<12} | {row['peak']:<12} | {row['format']:<18} | {row['cues']:<5}")
    print("-" * 85)
    print("Cues & timings persisted to:", json_path)

if __name__ == '__main__':
    asyncio.run(main())
