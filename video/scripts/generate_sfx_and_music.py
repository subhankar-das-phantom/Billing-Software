"""
Studio Audio Asset Generator for Bharat Enterprise 60s Launch Video.
Generates:
1. Studio-Grade Tactile Sound Effects Kit (video/public/audio/sfx/):
   - whoosh-light.wav: Fast, crisp UI card slide whoosh with frequency sweep and stereo panning.
   - whoosh-heavy.wav: Cinematic stereo transition whoosh with low-mid body swoosh and airy high-end shimmer.
   - ui-click.wav: High-end tactile mechanical switch clack (sharp transient click + resonant body).
   - switch-flip.wav: Crisp tactile toggle flip with physical snap.
   - chime-success.wav: Studio metallic coin / register chime chord (high-frequency sparkle + warm harmonic sustain) for payment / reconciliation confirmation.
   - sub-bass.wav: Deep layered cinematic sub braam / 808 drop with punchy 50-60 Hz fundamental, soft saturation harmonic warmth, and smooth exponential decay.
2. 60-Second Ambient Tech Music Bed (video/public/audio/music-bed-60s.wav):
   - Dm9 -> Bbmaj7 -> Fmaj7 -> Cadd9 progression
   - Gentle pulsing LFO, stereo width, 2s fade-in, 3s fade-out.

All audio files are strictly 48,000 Hz, 16-bit stereo WAV.
"""

import os
import numpy as np
import scipy.io.wavfile as wavfile
from scipy import signal

SAMPLE_RATE = 48000

def ensure_stereo_16bit(data, max_peak_db=-1.0):
    """
    Takes float array (N, 2) or (N,), normalizes peak to max_peak_db,
    and returns int16 numpy array (N, 2).
    """
    data = np.asarray(data, dtype=np.float32)
    if data.ndim == 1:
        data = np.column_stack((data, data))
    elif data.shape[1] == 1:
        data = np.column_stack((data[:, 0], data[:, 0]))

    peak = np.max(np.abs(data))
    if peak > 1e-6:
        target_peak = 10.0 ** (max_peak_db / 20.0)
        data = (data / peak) * target_peak

    int_data = np.clip(data * 32767.0, -32768.0, 32767.0).astype(np.int16)
    return int_data

def write_wav(path, data, max_peak_db=-1.0):
    int16_data = ensure_stereo_16bit(data, max_peak_db=max_peak_db)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    wavfile.write(path, SAMPLE_RATE, int16_data)
    dur = len(int16_data) / SAMPLE_RATE
    size = os.path.getsize(path)
    print(f"Generated: {os.path.basename(path)} ({dur:.2f}s, {size} bytes, {SAMPLE_RATE/1000:.1f}kHz 16-bit stereo, peak={max_peak_db:.1f}dBFS)")

# ==============================================================================
# SFX 1: whoosh-light.wav (Fast, crisp UI card slide whoosh, ~0.38s)
# Architecture:
# - Logarithmic aerodynamic bandpass sweep (380 Hz -> 2800 Hz -> 500 Hz)
# - Airy high-end silky brush (> 4.5 kHz) for modern glass/card slide texture
# - Aerodynamic tonal glide for tangible acoustic motion
# - Dynamic stereo panning sweep from Left (-0.7) to Right (+0.7)
# ==============================================================================
def gen_whoosh_light():
    dur = 0.38
    n = int(SAMPLE_RATE * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    
    t_peak = dur * 0.38
    
    # Fast, responsive attack and smooth decay envelope
    env_rise = np.sin((np.pi / 2) * np.clip(t / t_peak, 0, 1)) ** 2.2
    env_fall = np.exp(-np.maximum(0, t - t_peak) / 0.11)
    env = np.where(t <= t_peak, env_rise, env_fall)
    
    # Smooth boundary taper (zero-crossing immunity)
    edge_len = int(0.005 * SAMPLE_RATE)
    env[:edge_len] *= np.sin(np.linspace(0, np.pi / 2, edge_len)) ** 2
    env[-edge_len:] *= np.cos(np.linspace(0, np.pi / 2, edge_len)) ** 2
    
    # Dual uncorrelated noise generators
    noise_l = np.random.normal(0, 1, n).astype(np.float32)
    noise_r = np.random.normal(0, 1, n).astype(np.float32)
    
    # Aerodynamic frequency sweep
    center_freq = 380.0 + 2420.0 * np.exp(-((t - t_peak) / 0.12) ** 2)
    
    step = 256
    filtered_l = np.zeros(n, dtype=np.float32)
    filtered_r = np.zeros(n, dtype=np.float32)
    
    for i in range(0, n, step):
        chunk_len = min(step, n - i)
        fc = center_freq[i + chunk_len // 2]
        bw = max(120.0, fc * 0.75)
        low = max(60.0, fc - bw / 2)
        high = min(SAMPLE_RATE / 2 - 200, fc + bw / 2)
        b, a = signal.butter(2, [low / (SAMPLE_RATE / 2), high / (SAMPLE_RATE / 2)], btype='band')
        
        start_idx = max(0, i - 64)
        end_idx = min(n, i + chunk_len + 64)
        fl = signal.lfilter(b, a, noise_l[start_idx:end_idx])
        fr = signal.lfilter(b, a, noise_r[start_idx:end_idx])
        offset = i - start_idx
        filtered_l[i:i + chunk_len] = fl[offset:offset + chunk_len]
        filtered_r[i:i + chunk_len] = fr[offset:offset + chunk_len]
        
    # High-end silky brush layer (> 4500 Hz)
    b_hi, a_hi = signal.butter(2, 4500.0 / (SAMPLE_RATE / 2), btype='high')
    air_l = signal.lfilter(b_hi, a_hi, noise_l)
    air_r = signal.lfilter(b_hi, a_hi, noise_r)
    
    # Aerodynamic tonal glide
    f_whistle = 320.0 + 1150.0 * np.exp(-((t - t_peak) / 0.10) ** 2)
    phase_whistle = 2 * np.pi * np.cumsum(f_whistle) / SAMPLE_RATE
    whistle = np.sin(phase_whistle) * 0.12
    
    # Dynamic stereo panning: Left (-0.7) to Right (+0.7)
    pan = -0.7 + 1.4 * (t / dur)
    gl = np.cos((pan + 1.0) * (np.pi / 4))
    gr = np.sin((pan + 1.0) * (np.pi / 4))
    
    out_l = (filtered_l * 0.85 + air_l * 0.40 + whistle) * env * gl
    out_r = (filtered_r * 0.85 + air_r * 0.40 + whistle) * env * gr
    
    return np.column_stack((out_l, out_r))

# ==============================================================================
# SFX 2: whoosh-heavy.wav (Cinematic stereo transition whoosh, ~1.05s)
# Architecture:
# - Low-mid body swoosh with sub-harmonic sweep (50 Hz -> 180 Hz -> 45 Hz)
# - Resonant sweeping bandpass body (140 Hz -> 850 Hz -> 180 Hz)
# - Airy high-end shimmer (> 3.8 kHz) with micro-flutter modulation (18 Hz)
# - Left-to-right cinematic stereo panning trajectory with expansive wash
# ==============================================================================
def gen_whoosh_heavy():
    dur = 1.05
    n = int(SAMPLE_RATE * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    
    t_peak = dur * 0.42
    
    # Asymmetric cinematic swell and wash envelope
    env_rise = np.sin((np.pi / 2) * np.clip(t / t_peak, 0, 1)) ** 2.5
    env_fall = np.exp(-np.maximum(0, t - t_peak) / 0.28)
    master_env = np.where(t <= t_peak, env_rise, env_fall)
    
    fade_len = int(0.01 * SAMPLE_RATE)
    master_env[:fade_len] *= np.sin(np.linspace(0, np.pi / 2, fade_len)) ** 2
    master_env[-fade_len:] *= np.cos(np.linspace(0, np.pi / 2, fade_len)) ** 2
    
    # Low-mid sub-bass pitch glide
    f_sub = 50.0 + 130.0 * np.exp(-((t - t_peak) / 0.22) ** 2)
    phase_sub = 2 * np.pi * np.cumsum(f_sub) / SAMPLE_RATE
    sub_body = np.tanh(np.sin(phase_sub) * 1.5) * 0.8
    
    # Pink noise body
    white_l = np.random.normal(0, 1, n).astype(np.float32)
    white_r = np.random.normal(0, 1, n).astype(np.float32)
    b_pink, a_pink = signal.butter(1, 0.04, btype='low')
    pink_l = signal.lfilter(b_pink, a_pink, white_l)
    pink_r = signal.lfilter(b_pink, a_pink, white_r)
    
    # Resonant sweeping bandpass for low-mid body
    center_freq_mid = 140.0 + 710.0 * np.exp(-((t - t_peak) / 0.25) ** 2)
    step = 256
    mid_l = np.zeros(n, dtype=np.float32)
    mid_r = np.zeros(n, dtype=np.float32)
    
    for i in range(0, n, step):
        chunk_len = min(step, n - i)
        fc = center_freq_mid[i + chunk_len // 2]
        bw = max(80.0, fc * 0.7)
        low = max(35.0, fc - bw / 2)
        high = min(SAMPLE_RATE / 2 - 200, fc + bw / 2)
        b, a = signal.butter(2, [low / (SAMPLE_RATE / 2), high / (SAMPLE_RATE / 2)], btype='band')
        
        start_idx = max(0, i - 64)
        end_idx = min(n, i + chunk_len + 64)
        fl = signal.lfilter(b, a, pink_l[start_idx:end_idx])
        fr = signal.lfilter(b, a, pink_r[start_idx:end_idx])
        offset = i - start_idx
        mid_l[i:i + chunk_len] = fl[offset:offset + chunk_len]
        mid_r[i:i + chunk_len] = fr[offset:offset + chunk_len]
        
    # Airy High-End Shimmer Layer (> 3.8 kHz) with micro-flutter
    b_hp, a_hp = signal.butter(2, 3800.0 / (SAMPLE_RATE / 2), btype='high')
    air_raw_l = signal.lfilter(b_hp, a_hp, white_l)
    air_raw_r = signal.lfilter(b_hp, a_hp, white_r)
    
    shimmer_mod_l = 0.75 + 0.25 * np.sin(2 * np.pi * 18.0 * t)
    shimmer_mod_r = 0.75 + 0.25 * np.cos(2 * np.pi * 18.0 * t)
    air_env = master_env ** 1.3
    air_l = air_raw_l * shimmer_mod_l * air_env
    air_r = air_raw_r * shimmer_mod_r * air_env
    
    # Cinematic stereo trajectory: Left (-0.6) to Right (+0.6)
    pan = -0.6 + 1.2 * (t / dur)
    gl = np.cos((pan + 1.0) * (np.pi / 4))
    gr = np.sin((pan + 1.0) * (np.pi / 4))
    
    layer_low = sub_body * master_env * 0.65
    layer_mid_l = mid_l * master_env * gl * 1.1
    layer_mid_r = mid_r * master_env * gr * 1.1
    layer_air_l = air_l * 0.45 * gl
    layer_air_r = air_r * 0.45 * gr
    
    out_l = layer_low + layer_mid_l + layer_air_l
    out_r = layer_low + layer_mid_r + layer_air_r
    
    return np.column_stack((out_l, out_r))

# ==============================================================================
# SFX 3: ui-click.wav (Tactile mechanical switch clack, ~0.048s)
# Architecture:
# - Sharp transient impact spike (3.8 kHz, 6.5 kHz, 8.4 kHz) decaying in 1.2 ms
# - Resonant housing acoustic body (580 Hz thump, 1420 Hz clack, 2450 Hz housing)
# - Tactile leaf contact ping (3650 Hz metallic ring)
# - Plastic friction texture burst in first 3.5 ms
# - Micro-spatial Haas acoustic realism
# ==============================================================================
def gen_ui_click():
    dur = 0.048
    n = int(SAMPLE_RATE * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    
    # Sharp keycap/stem transient spike
    snap1 = np.sin(2 * np.pi * 3800 * t) * np.exp(-t / 0.0012)
    snap2 = np.sin(2 * np.pi * 6500 * t) * 0.6 * np.exp(-t / 0.0008)
    snap3 = np.sin(2 * np.pi * 8400 * t) * 0.3 * np.exp(-t / 0.0006)
    transient = snap1 + snap2 + snap3
    
    # Resonant switch housing acoustic body
    body_low = np.sin(2 * np.pi * 580 * t) * np.exp(-t / 0.018)
    body_mid = np.sin(2 * np.pi * 1420 * t) * 0.7 * np.exp(-t / 0.012)
    body_high = np.sin(2 * np.pi * 2450 * t) * 0.45 * np.exp(-t / 0.007)
    resonant_body = body_low + body_mid + body_high
    
    # Tactile spring/leaf rebound ring
    leaf = np.sin(2 * np.pi * 3650 * t) * 0.28 * np.exp(-t / 0.006)
    
    # Textured friction burst
    noise = np.random.normal(0, 1, n).astype(np.float32)
    b_n, a_n = signal.butter(2, [1800.0 / (SAMPLE_RATE / 2), 6500.0 / (SAMPLE_RATE / 2)], btype='band')
    noise_filt = signal.lfilter(b_n, a_n, noise) * np.exp(-t / 0.0035) * 0.35
    
    click_mono = transient * 0.75 + resonant_body * 0.60 + leaf + noise_filt
    
    fade_end = int(0.003 * SAMPLE_RATE)
    click_mono[-fade_end:] *= np.cos(np.linspace(0, np.pi / 2, fade_end)) ** 2
    
    # Micro-spatial width
    delay_samp = 4
    click_r = np.roll(click_mono, delay_samp)
    click_r[:delay_samp] = 0
    
    out_l = click_mono * 0.98 + click_r * 0.05
    out_r = click_mono * 0.92 + click_r * 0.15
    
    return np.column_stack((out_l, out_r))

# ==============================================================================
# SFX 4: switch-flip.wav (Crisp tactile toggle flip with physical snap, ~0.095s)
# Architecture:
# - Event 1 (t = 0 ms): Detent slip / unlatch friction (2200 Hz & 3800 Hz)
# - Event 2 (t = 24 ms): Rocker snap / seat impact (720 Hz thump + 2850 Hz clack + 4800 Hz snap)
# - Dynamic stereo displacement: Phase 1 panned left (-0.25), Phase 2 panned right (+0.25)
# ==============================================================================
def gen_switch_flip():
    dur = 0.095
    n = int(SAMPLE_RATE * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    
    # Phase 1: Unlatch / detent departure at t = 0
    t1 = t
    snap1 = np.sin(2 * np.pi * 2200 * t1) * np.exp(-t1 / 0.006)
    snap1_hi = np.sin(2 * np.pi * 3800 * t1) * 0.5 * np.exp(-t1 / 0.004)
    body1 = np.sin(2 * np.pi * 440 * t1) * 0.4 * np.exp(-t1 / 0.012)
    unlatch = (snap1 + snap1_hi + body1) * 0.55
    
    # Phase 2: Seating impact & physical snap at t = 24 ms
    dt2 = 0.024
    mask2 = t >= dt2
    t2 = np.maximum(0, t - dt2)
    
    impact_thump = np.sin(2 * np.pi * 720 * t2) * np.exp(-t2 / 0.020)
    impact_mid = np.sin(2 * np.pi * 1550 * t2) * 0.75 * np.exp(-t2 / 0.012)
    impact_snap = np.sin(2 * np.pi * 2850 * t2) * 0.65 * np.exp(-t2 / 0.008)
    impact_ping = np.sin(2 * np.pi * 4800 * t2) * 0.40 * np.exp(-t2 / 0.005)
    leaf_ring = np.sin(2 * np.pi * 3400 * t2) * 0.25 * np.exp(-t2 / 0.015)
    
    noise = np.random.normal(0, 1, n).astype(np.float32)
    b_n, a_n = signal.butter(2, [2000.0 / (SAMPLE_RATE / 2), 7000.0 / (SAMPLE_RATE / 2)], btype='band')
    noise_snap = signal.lfilter(b_n, a_n, noise) * np.exp(-t2 / 0.004) * 0.35
    
    impact = np.zeros(n, dtype=np.float32)
    impact[mask2] = (
        impact_thump[mask2] +
        impact_mid[mask2] +
        impact_snap[mask2] +
        impact_ping[mask2] +
        leaf_ring[mask2] +
        noise_snap[mask2]
    ) * 0.95
    
    # Physical rocker movement: unlatch panned left (-0.25), impact panned right (+0.25)
    pan1 = -0.25
    g1_l = np.cos((pan1 + 1.0) * (np.pi / 4))
    g1_r = np.sin((pan1 + 1.0) * (np.pi / 4))
    
    pan2 = 0.25
    g2_l = np.cos((pan2 + 1.0) * (np.pi / 4))
    g2_r = np.sin((pan2 + 1.0) * (np.pi / 4))
    
    out_l = unlatch * g1_l + impact * g2_l
    out_r = unlatch * g1_r + impact * g2_r
    
    fade_end = int(0.005 * SAMPLE_RATE)
    out_l[-fade_end:] *= np.cos(np.linspace(0, np.pi / 2, fade_end)) ** 2
    out_r[-fade_end:] *= np.cos(np.linspace(0, np.pi / 2, fade_end)) ** 2
    
    return np.column_stack((out_l, out_r))

# ==============================================================================
# SFX 5: chime-success.wav (Studio metallic coin & register chime chord, ~1.65s)
# Architecture:
# - Layer 1: Dual metallic coin / cash register strikes (t = 0 ms, t = 38 ms)
# - Layer 2: Uplifting Fmaj9 bell chime arpeggio (F5, A5, C6, E6, G6)
# - Realistic bell inharmonicity (1.0x, 2.0x, 2.756x glassy partial, 4.07x shimmer)
# - High-frequency crystalline sparkle sheen (> 3.1 kHz)
# - Expansive stereo spread across the soundstage (-0.35 to +0.40)
# ==============================================================================
def gen_chime_success():
    dur = 1.65
    n = int(SAMPLE_RATE * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    
    mix_l = np.zeros(n, dtype=np.float32)
    mix_r = np.zeros(n, dtype=np.float32)
    
    # 1. Metallic Coin Clinks (Cash Register / Coin Impact)
    # Coin 1 at t = 0 ms
    coin1_modes = [(3140, 0.35, 0.040), (5280, 0.25, 0.025), (7460, 0.18, 0.015), (9320, 0.10, 0.010)]
    for cf, camp, cdec in coin1_modes:
        c_sig = np.sin(2 * np.pi * cf * t) * np.exp(-t / cdec) * camp
        mix_l += c_sig * 0.70
        mix_r += c_sig * 0.40
        
    # Coin 2 at t = 38 ms
    dt_coin2 = 0.038
    mask_c2 = t >= dt_coin2
    t_c2 = np.maximum(0, t - dt_coin2)
    coin2_modes = [(3750, 0.30, 0.035), (6120, 0.22, 0.020), (8340, 0.15, 0.012), (10450, 0.08, 0.008)]
    for cf, camp, cdec in coin2_modes:
        c_sig = np.zeros(n, dtype=np.float32)
        c_sig[mask_c2] = np.sin(2 * np.pi * cf * t_c2[mask_c2]) * np.exp(-t_c2[mask_c2] / cdec) * camp
        mix_l += c_sig * 0.40
        mix_r += c_sig * 0.70
        
    # 2. Studio Bell Chime Arpeggio: Fmaj9 chord
    notes = [
        (0.000, 698.46, 0.45, 1.25, -0.35), # F5
        (0.055, 880.00, 0.55, 1.30, -0.15), # A5
        (0.110, 1046.50, 0.75, 1.35, 0.05), # C6
        (0.165, 1318.51, 0.90, 1.40, 0.25), # E6
        (0.220, 1567.98, 0.70, 1.45, 0.40), # G6
    ]
    
    for delay, freq, amp, decay_rate, pan in notes:
        idx_start = int(delay * SAMPLE_RATE)
        t_note = t[idx_start:] - delay
        n_note = len(t_note)
        
        # Bell acoustics: fundamental + detuned chorus + harmonics + glassy inharmonics
        fund = np.sin(2 * np.pi * freq * t_note)
        fund_chorus = 0.25 * np.sin(2 * np.pi * (freq + 1.2) * t_note)
        harm2 = 0.32 * np.sin(2 * np.pi * freq * 2.001 * t_note)
        harm3 = 0.18 * np.sin(2 * np.pi * freq * 2.756 * t_note) # Glassy chime partial
        harm4 = 0.09 * np.sin(2 * np.pi * freq * 4.070 * t_note)
        harm5 = 0.04 * np.sin(2 * np.pi * freq * 5.420 * t_note)
        
        att_len = int(0.003 * SAMPLE_RATE)
        att_env = np.ones(n_note, dtype=np.float32)
        att_env[:att_len] = np.sin(np.linspace(0, np.pi / 2, att_len)) ** 2
        
        decay_env = np.exp(-t_note * (3.6 / decay_rate)) * att_env
        note_sig = (fund + fund_chorus + harm2 + harm3 + harm4 + harm5) * amp * decay_env
        
        gl = np.cos((pan + 1.0) * np.pi / 4)
        gr = np.sin((pan + 1.0) * np.pi / 4)
        
        mix_l[idx_start:] += note_sig * gl
        mix_r[idx_start:] += note_sig * gr
        
    # High-frequency sparkle sheen
    dt_sparkle = 0.22
    mask_sp = t >= dt_sparkle
    sparkle = np.sin(2 * np.pi * 3135.96 * (t - dt_sparkle)) * np.exp(-np.maximum(0, t - dt_sparkle) / 0.4) * 0.12 * mask_sp
    mix_l += sparkle * 0.35
    mix_r += sparkle * 0.55
    
    fade_end = int(0.03 * SAMPLE_RATE)
    mix_l[-fade_end:] *= np.cos(np.linspace(0, np.pi / 2, fade_end)) ** 2
    mix_r[-fade_end:] *= np.cos(np.linspace(0, np.pi / 2, fade_end)) ** 2
    
    return np.column_stack((mix_l, mix_r))

# ==============================================================================
# SFX 6: sub-bass.wav (Cinematic sub braam / 808 drop, ~1.45s)
# Architecture:
# - Punchy pitch drop: 145 Hz -> 56 Hz in 22 ms, settling smoothly to 50 Hz
# - Pure fundamental sub layer (50-60 Hz) strictly mono centered
# - Rich cinematic braam saturation with 2nd, 3rd, and 4th harmonics via tanh drive
# - Dynamic lowpass sweep on harmonics (220 Hz -> 90 Hz)
# - Tactile transient beater knock (160 Hz) and attack snap (1250 Hz)
# - Smooth exponential decay over 1.45s
# ==============================================================================
def gen_sub_bass():
    dur = 1.45
    n = int(SAMPLE_RATE * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    
    # 1. Punchy pitch trajectory
    f_pitch = 50.0 + 6.0 * np.exp(-t / 0.35) + 89.0 * np.exp(-t / 0.022)
    phase = 2 * np.pi * np.cumsum(f_pitch) / SAMPLE_RATE
    
    # 2. Pure Sub Fundamental
    sub_fund = np.sin(phase)
    
    # 3. Layered Braam Harmonics with Warm Saturation
    braam_phase = 2 * np.pi * np.cumsum(f_pitch * 1.002) / SAMPLE_RATE
    harm2_phase = 2 * np.pi * np.cumsum(f_pitch * 2.0) / SAMPLE_RATE
    harm3_phase = 2 * np.pi * np.cumsum(f_pitch * 3.0) / SAMPLE_RATE
    harm4_phase = 2 * np.pi * np.cumsum(f_pitch * 4.0) / SAMPLE_RATE
    
    raw_braam = (
        0.70 * np.sin(phase) +
        0.35 * np.sin(braam_phase) +
        0.25 * np.sin(harm2_phase) +
        0.18 * np.sin(harm3_phase) +
        0.08 * np.sin(harm4_phase)
    )
    
    sat_braam = np.tanh(raw_braam * 2.2) * 0.75
    b_lp, a_lp = signal.butter(2, 220.0 / (SAMPLE_RATE / 2), btype='low')
    warm_body = signal.lfilter(b_lp, a_lp, sat_braam)
    
    # 4. Punchy Beater Knock & Snap Transient (first 15 ms)
    punch_env = np.exp(-t / 0.012)
    punch_knock = np.sin(2 * np.pi * 160 * t) * 0.5 * punch_env
    snap = np.sin(2 * np.pi * 1250 * t) * 0.25 * np.exp(-t / 0.005)
    click_transient = punch_knock + snap
    
    # 5. Envelope
    att_len = int(0.003 * SAMPLE_RATE)
    att = np.ones(n, dtype=np.float32)
    att[:att_len] = np.sin(np.linspace(0, np.pi / 2, att_len)) ** 2
    
    decay_env = (0.45 * np.exp(-t / 0.22) + 0.55 * np.exp(-t / 0.65)) * att
    combined_mono = (sub_fund * 0.65 + warm_body * 0.70 + click_transient * 0.40) * decay_env
    
    # 6. Subtle stereo spread strictly on the warm mid-harmonics (sub remains centered mono)
    b_mid, a_mid = signal.butter(2, [120.0 / (SAMPLE_RATE / 2), 600.0 / (SAMPLE_RATE / 2)], btype='band')
    stereo_harmonics = signal.lfilter(b_mid, a_mid, warm_body * decay_env)
    
    delay_samples = int(0.0015 * SAMPLE_RATE)
    stereo_r = np.roll(stereo_harmonics, delay_samples)
    stereo_r[:delay_samples] = 0
    
    out_l = combined_mono + 0.12 * stereo_harmonics
    out_r = combined_mono - 0.12 * stereo_r
    
    return np.column_stack((out_l, out_r))

# ==============================================================================
# MUSIC BED: music-bed-60s.wav (60s warm ambient synth progression)
# Progression: Dm9 -> Bbmaj7 -> Fmaj7 -> Cadd9 (Looping twice, 7.5s per chord)
# ==============================================================================
def gen_music_bed_60s():
    dur = 60.0
    n = int(SAMPLE_RATE * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    
    chords = [
        {"root": 73.42, "notes": [73.42, 146.83, 174.61, 220.0, 261.63, 329.63, 440.0]},
        {"root": 58.27, "notes": [58.27, 116.54, 174.61, 220.0, 293.66, 349.23, 440.0]},
        {"root": 87.31, "notes": [43.65, 87.31, 130.81, 174.61, 220.0, 261.63, 329.63]},
        {"root": 65.41, "notes": [65.41, 98.00, 130.81, 196.00, 293.66, 329.63, 392.00]}
    ]
    
    chord_len = 7.5
    num_chords = int(dur / chord_len)
    
    pad_l = np.zeros(n, dtype=np.float64)
    pad_r = np.zeros(n, dtype=np.float64)
    bass_l = np.zeros(n, dtype=np.float64)
    bass_r = np.zeros(n, dtype=np.float64)
    pulse_l = np.zeros(n, dtype=np.float64)
    pulse_r = np.zeros(n, dtype=np.float64)
    
    for c_idx in range(num_chords):
        c_info = chords[c_idx % len(chords)]
        t_start = c_idx * chord_len
        crossfade = 1.5
        t_end = min(dur, (c_idx + 1) * chord_len + crossfade)
        n_start = int(t_start * SAMPLE_RATE)
        n_end = int(t_end * SAMPLE_RATE)
        seg_len = n_end - n_start
        t_seg = np.linspace(0, t_end - t_start, seg_len, endpoint=False)
        
        env_seg = np.ones(seg_len, dtype=np.float64)
        fade_samples = int(crossfade * SAMPLE_RATE)
        if c_idx > 0:
            env_seg[:fade_samples] = np.sin(np.linspace(0, np.pi / 2, fade_samples)) ** 2
        if c_idx < num_chords - 1:
            env_seg[-fade_samples:] = np.cos(np.linspace(0, np.pi / 2, fade_samples)) ** 2
            
        chord_pad_l = np.zeros(seg_len, dtype=np.float64)
        chord_pad_r = np.zeros(seg_len, dtype=np.float64)
        for i, freq in enumerate(c_info["notes"]):
            detune = 1.0 + 0.0018 * (i - len(c_info["notes"]) / 2)
            osc_l = np.sin(2 * np.pi * freq * t_seg) + 0.2 * np.sin(2 * np.pi * freq * 2.0 * t_seg)
            osc_r = np.sin(2 * np.pi * freq * detune * t_seg) + 0.2 * np.sin(2 * np.pi * freq * 2.0 * detune * t_seg)
            
            note_pan = ((i % 3) - 1) * 0.35
            gl = np.cos((note_pan + 1.0) * np.pi / 4)
            gr = np.sin((note_pan + 1.0) * np.pi / 4)
            
            weight = 1.0 / (1.0 + 0.15 * i)
            chord_pad_l += osc_l * weight * gl
            chord_pad_r += osc_r * weight * gr
            
        root_f = c_info["root"]
        bass_osc = np.sin(2 * np.pi * root_f * t_seg) + 0.25 * np.sin(2 * np.pi * root_f * 2 * t_seg)
        bass_sat = np.tanh(bass_osc * 1.4) * 0.75
        
        lfo_rate = 3.2
        pulse_mod = 0.65 + 0.35 * (np.sin(2 * np.pi * lfo_rate * t_seg) ** 2)
        chord_pulse_l = chord_pad_l * pulse_mod * 0.4
        chord_pulse_r = chord_pad_r * pulse_mod * 0.4
        
        pad_l[n_start:n_end] += chord_pad_l * env_seg
        pad_r[n_start:n_end] += chord_pad_r * env_seg
        bass_l[n_start:n_end] += bass_sat * env_seg
        bass_r[n_start:n_end] += bass_sat * env_seg
        pulse_l[n_start:n_end] += chord_pulse_l * env_seg
        pulse_r[n_start:n_end] += chord_pulse_r * env_seg
        
    b_lp, a_lp = signal.butter(3, 1400.0 / (SAMPLE_RATE / 2), btype='low')
    pad_l = signal.lfilter(b_lp, a_lp, pad_l)
    pad_r = signal.lfilter(b_lp, a_lp, pad_r)
    
    pan_lfo = np.sin(2 * np.pi * 0.08 * t) * 0.18
    pan_gain_l = np.cos((pan_lfo + 1.0) * np.pi / 4)
    pan_gain_r = np.sin((pan_lfo + 1.0) * np.pi / 4)
    
    mix_l = pad_l * 0.65 * pan_gain_l + bass_l * 0.55 + pulse_l * 0.35
    mix_r = pad_r * 0.65 * pan_gain_r + bass_r * 0.55 + pulse_r * 0.35
    
    fade_in_len = int(2.0 * SAMPLE_RATE)
    fade_out_len = int(3.0 * SAMPLE_RATE)
    
    fade_in = np.sin(np.linspace(0, np.pi / 2, fade_in_len)) ** 2
    fade_out = np.cos(np.linspace(0, np.pi / 2, fade_out_len)) ** 2
    
    mix_l[:fade_in_len] *= fade_in
    mix_r[:fade_in_len] *= fade_in
    mix_l[-fade_out_len:] *= fade_out
    mix_r[-fade_out_len:] *= fade_out
    
    return np.column_stack((mix_l, mix_r))

# ==============================================================================
# MAIN GENERATOR
# ==============================================================================
if __name__ == "__main__":
    script_dir = os.path.dirname(os.path.abspath(__file__))
    video_dir = os.path.dirname(script_dir)
    audio_dir = os.path.join(video_dir, "public", "audio")
    sfx_dir = os.path.join(audio_dir, "sfx")
    
    print("--- Synthesizing Studio SFX Kit (48kHz, 16-bit Stereo) ---")
    write_wav(os.path.join(sfx_dir, "whoosh-light.wav"), gen_whoosh_light(), max_peak_db=-1.5)
    write_wav(os.path.join(sfx_dir, "whoosh-heavy.wav"), gen_whoosh_heavy(), max_peak_db=-1.0)
    write_wav(os.path.join(sfx_dir, "ui-click.wav"), gen_ui_click(), max_peak_db=-1.5)
    write_wav(os.path.join(sfx_dir, "switch-flip.wav"), gen_switch_flip(), max_peak_db=-1.5)
    write_wav(os.path.join(sfx_dir, "chime-success.wav"), gen_chime_success(), max_peak_db=-1.0)
    write_wav(os.path.join(sfx_dir, "sub-bass.wav"), gen_sub_bass(), max_peak_db=-1.0)
    
    print("\n--- Synthesizing 60s Ambient Tech Music Bed ---")
    write_wav(os.path.join(audio_dir, "music-bed-60s.wav"), gen_music_bed_60s(), max_peak_db=-1.0)
    
    print("\n--- All SFX and Music Bed generation complete! ---")
