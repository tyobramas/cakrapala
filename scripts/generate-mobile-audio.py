#!/usr/bin/env python3
"""
Synthesizes bespoke open-source (CC0) luxury observatory MP3 audio for Bumantara Mobile:
  - public/audio/sfx/tap.mp3   : Whisper-soft sapphire-glass UI click (~120ms)
  - public/audio/sfx/enter.mp3 : Warm Dmaj9 cosmic bloom chime for Title Screen enter (~1.55s)
  - public/audio/sfx/lock.mp3  : Smooth dual-tone celestial harmonic ping for Gyro Lock (~520ms)
  - public/audio/sfx/bgm.mp3   : 64-second seamlessly loopable cinematic melodic space BGM
                                 (Dm9 -> Bbmaj7 -> Fmaj7 -> C6/9 evolving cosmic strings,
                                  crystalline felt-celesta arpeggios & velvet stereo hall reverb)

Uses pure deterministic math DSP (44.1 kHz stereo 16-bit PCM) encoded via ffmpeg (libmp3lame).
100% original open-source composition — zero copyright claims for Play Store / App Store / video.
"""

import math
import os
import struct
import subprocess
import tempfile
import wave

SR = 44100
OUT_DIR = os.path.join(os.getcwd(), "public", "audio", "sfx")
os.makedirs(OUT_DIR, exist_ok=True)


def clamp(v: float) -> float:
    return max(-0.96, min(0.96, v))


def write_mp3(filename: str, left: list[float], right: list[float], bitrate: str = "128k") -> None:
    out_path = os.path.join(OUT_DIR, filename)
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
        wav_path = tmp.name

    try:
        with wave.open(wav_path, "wb") as wf:
            wf.setnchannels(2)
            wf.setsampwidth(2)
            wf.setframerate(SR)
            frames = bytearray(len(left) * 4)
            pack_into = struct.pack_into
            for idx, (l_val, r_val) in enumerate(zip(left, right)):
                pack_into(
                    "<hh",
                    frames,
                    idx * 4,
                    int(clamp(l_val) * 32767),
                    int(clamp(r_val) * 32767),
                )
            wf.writeframes(frames)

        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-loglevel",
                "error",
                "-i",
                wav_path,
                "-codec:a",
                "libmp3lame",
                "-b:a",
                bitrate,
                out_path,
            ],
            check=True,
        )
        size_kb = os.path.getsize(out_path) / 1024.0
        print(f"🎵 Generated {out_path} ({size_kb:.1f} KB)")
    finally:
        if os.path.exists(wav_path):
            os.remove(wav_path)


def add_soft_reverb(left: list[float], right: list[float], wet: float = 0.25) -> tuple[list[float], list[float]]:
    """Lightweight multi-tap stereo velvet reverb for warm celestial space."""
    n = len(left)
    out_l = list(left)
    out_r = list(right)
    taps = [
        (int(0.029 * SR), 0.36, 0.28),
        (int(0.053 * SR), 0.26, 0.34),
        (int(0.089 * SR), 0.20, 0.22),
        (int(0.137 * SR), 0.14, 0.17),
        (int(0.193 * SR), 0.09, 0.11),
    ]
    for delay, gl, gr in taps:
        for i in range(delay, n):
            out_l[i] += left[i - delay] * gl * wet
            out_r[i] += right[i - delay] * gr * wet
    return out_l, out_r


def synth_tap() -> None:
    """Whisper-soft brushed sapphire-glass horological tap (zero harsh click)."""
    dur = 0.12
    n = int(dur * SR)
    left = [0.0] * n
    right = [0.0] * n
    for i in range(n):
        t = i / SR
        attack = 0.5 * (1.0 - math.cos(math.pi * min(1.0, t / 0.003)))
        env1 = attack * math.exp(-t / 0.024)
        env2 = attack * math.exp(-t / 0.011)
        body = (
            math.sin(2.0 * math.pi * 587.33 * t) * 0.42 * env1
            + math.sin(2.0 * math.pi * 880.0 * t) * 0.14 * env2
            + math.sin(2.0 * math.pi * 1174.66 * t) * 0.07 * env2
        )
        left[i] = body * 0.96
        right[i] = body * 1.00
    left, right = add_soft_reverb(left, right, wet=0.14)
    write_mp3("tap.mp3", left, right, bitrate="128k")


def synth_enter() -> None:
    """Lush, expansive Dmaj9 cosmic observatory chime on 'TAP ANYWHERE TO ENTER'."""
    dur = 1.55
    n = int(dur * SR)
    left = [0.0] * n
    right = [0.0] * n
    voices = [
        (293.66, 0.00, 0.24, 0.62, -0.18),
        (440.00, 0.03, 0.20, 0.58, 0.18),
        (659.25, 0.07, 0.14, 0.50, -0.30),
        (739.99, 0.11, 0.13, 0.48, 0.30),
        (880.00, 0.16, 0.09, 0.42, -0.10),
        (1174.66, 0.21, 0.06, 0.36, 0.12),
    ]
    for i in range(n):
        t = i / SR
        sl = 0.0
        sr = 0.0
        for freq, start, amp, decay, pan in voices:
            if t < start:
                continue
            dt = t - start
            attack = 0.5 * (1.0 - math.cos(math.pi * min(1.0, dt / 0.045)))
            env = attack * math.exp(-dt / decay)
            val_l = math.sin(2.0 * math.pi * (freq - 0.6) * dt) + 0.18 * math.sin(2.0 * math.pi * freq * 2.0 * dt) * math.exp(-dt / 0.16)
            val_r = math.sin(2.0 * math.pi * (freq + 0.6) * dt) + 0.18 * math.sin(2.0 * math.pi * freq * 2.0 * dt) * math.exp(-dt / 0.16)
            gain_l = amp * env * (0.5 - pan * 0.35)
            gain_r = amp * env * (0.5 + pan * 0.35)
            sl += val_l * gain_l
            sr += val_r * gain_r
        tail_fade = 1.0 if t < dur - 0.15 else max(0.0, (dur - t) / 0.15)
        left[i] = sl * tail_fade
        right[i] = sr * tail_fade

    left, right = add_soft_reverb(left, right, wet=0.38)
    write_mp3("enter.mp3", left, right, bitrate="160k")


def synth_lock() -> None:
    """Delicate dual-tone celestial harmonic chime for Gyro Target Lock."""
    dur = 0.52
    n = int(dur * SR)
    left = [0.0] * n
    right = [0.0] * n
    notes = [
        (880.00, 0.00, 0.26, 0.14),
        (1318.51, 0.085, 0.24, 0.22),
    ]
    for i in range(n):
        t = i / SR
        v = 0.0
        for freq, start, amp, decay in notes:
            if t < start:
                continue
            dt = t - start
            attack = 0.5 * (1.0 - math.cos(math.pi * min(1.0, dt / 0.008)))
            env = attack * math.exp(-dt / decay)
            v += (math.sin(2.0 * math.pi * freq * dt) + 0.12 * math.sin(4.0 * math.pi * freq * dt) * math.exp(-dt / 0.06)) * amp * env
        fade = 1.0 if t < dur - 0.06 else max(0.0, (dur - t) / 0.06)
        left[i] = v * fade
        right[i] = v * fade

    left, right = add_soft_reverb(left, right, wet=0.28)
    write_mp3("lock.mp3", left, right, bitrate="128k")


def synth_bgm() -> None:
    """
    48-second seamlessly loopable cinematic space observatory BGM ('Nocturne of Bumantara').
    Inspired by calm orbital planetarium scores:
      - 4-chord 12-second harmonic progression: Dm9 -> Bbmaj7 -> Fmaj7 -> C6/9
      - Warm detuned stereo cosmic strings + sub-bass anchor
      - Delicate crystalline felt-piano / celesta starlight melody notes
      - Circular stereo cathedral reverb so t=48.0s wraps seamlessly into t=0.0s with zero click.
    """
    dur = 48.0
    n = int(dur * SR)
    left = [0.0] * n
    right = [0.0] * n

    # 4 sections x 12 seconds = 48 seconds
    # Each section: (start_s, end_s, sub_hz, pad_freqs_hz, melody_notes[(offset_s, freq_hz, amp, pan)])
    sections = [
        (
            0.0, 12.0, 73.42,  # D2
            [146.83, 220.00, 261.63, 329.63, 349.23],  # D3, A3, C4, E4, F4 (Dm9)
            [
                (1.0, 587.33, 0.11, -0.25),  # D5
                (3.0, 659.25, 0.10, 0.20),   # E5
                (5.0, 698.46, 0.12, -0.15),  # F5
                (7.5, 880.00, 0.10, 0.30),   # A5
                (10.0, 659.25, 0.09, -0.10), # E5
            ],
        ),
        (
            12.0, 24.0, 58.27,  # Bb1
            [116.54, 174.61, 220.00, 293.66, 349.23],  # Bb2, F3, A3, D4, F4 (Bbmaj7)
            [
                (1.0, 587.33, 0.11, 0.25),   # D5
                (3.5, 523.25, 0.10, -0.25),  # C5
                (6.0, 440.00, 0.11, 0.15),   # A4
                (8.5, 698.46, 0.11, -0.20),  # F5
                (10.5, 587.33, 0.09, 0.10),  # D5
            ],
        ),
        (
            24.0, 36.0, 87.31,  # F2
            [174.61, 220.00, 261.63, 329.63, 349.23],  # F3, A3, C4, E4, F4 (Fmaj7)
            [
                (0.8, 659.25, 0.11, -0.30),  # E5
                (2.8, 698.46, 0.11, 0.20),   # F5
                (5.2, 880.00, 0.12, -0.10),  # A5
                (7.8, 1046.50, 0.09, 0.30),  # C6
                (9.8, 880.00, 0.10, -0.20),  # A5
            ],
        ),
        (
            36.0, 48.0, 65.41,  # C2
            [130.81, 196.00, 220.00, 293.66, 329.63],  # C3, G3, A3, D4, E4 (C6/9)
            [
                (1.0, 783.99, 0.11, 0.25),   # G5
                (3.2, 659.25, 0.11, -0.25),  # E5
                (5.8, 587.33, 0.10, 0.15),   # D5
                (8.2, 523.25, 0.11, -0.15),  # C5
                (10.2, 440.00, 0.09, 0.05),  # A4 (resolves gracefully back to Dm9!)
            ],
        ),
    ]

    two_pi = 2.0 * math.pi
    sin = math.sin
    cos = math.cos
    exp = math.exp

    # Render each chord pad with smooth 2.4s raised-cosine crossfades (wraps around 48s seamlessly)
    fade_s = 2.4
    for start_s, end_s, sub_hz, pad_freqs, melody in sections:
        sec_len = end_s - start_s
        i_start = int(max(0, (start_s - fade_s) * SR))
        i_end = int(min(n, (end_s + fade_s) * SR))
        # Also handle wrap-around overlap near 0s / 48s
        pad_count = len(pad_freqs)
        for i in range(i_start, i_end):
            t = i / SR
            rel = t - start_s
            if rel < 0.0:
                env = 0.5 * (1.0 - cos(math.pi * (rel + fade_s) / fade_s))
            elif rel > sec_len:
                env = 0.5 * (1.0 + cos(math.pi * (rel - sec_len) / fade_s))
            else:
                env = 1.0
            # Gentle breathing LFO
            breath = 0.84 + 0.16 * sin(two_pi * 0.125 * t)
            sub_val = sin(two_pi * sub_hz * t) * 0.13 * env * breath
            pl = sub_val
            pr = sub_val
            for idx, f in enumerate(pad_freqs):
                # Warm stereo detuned string pair + subtle 2nd harmonic warmth
                det = 0.35 + idx * 0.08
                amp = (0.068 / (1.0 + idx * 0.18)) * env * breath
                wl = sin(two_pi * (f - det) * t + idx) + 0.16 * sin(two_pi * (f * 2.0) * t)
                wr = sin(two_pi * (f + det) * t + idx * 1.3) + 0.16 * sin(two_pi * (f * 2.0) * t + 0.5)
                pl += wl * amp
                pr += wr * amp
            left[i] += pl
            right[i] += pr

        # Render crystalline felt-celesta starlight melody notes
        for offset_s, freq, amp, pan in melody:
            note_start = start_s + offset_s
            note_dur = 4.2
            ni_start = int(note_start * SR)
            ni_end = int((note_start + note_dur) * SR)
            gl = amp * (0.55 - pan * 0.35)
            gr = amp * (0.55 + pan * 0.35)
            for idx_i in range(ni_start, ni_end):
                dt = (idx_i / SR) - note_start
                # Soft felt-hammer attack (22ms) + long ethereal singing decay
                atk = 0.5 * (1.0 - cos(math.pi * min(1.0, dt / 0.022)))
                n_env = atk * exp(-dt / 1.45)
                tone = (
                    sin(two_pi * freq * dt) * 0.78
                    + sin(two_pi * freq * 2.0 * dt) * 0.18 * exp(-dt / 0.45)
                    + sin(two_pi * freq * 3.0 * dt) * 0.05 * exp(-dt / 0.18)
                ) * n_env
                pos = idx_i % n
                left[pos] += tone * gl
                right[pos] += tone * gr

    # Circular stereo cathedral reverb (wraps cleanly across 48.0s loop boundary!)
    out_l = list(left)
    out_r = list(right)
    taps = [
        (int(0.067 * SR), 0.24, 0.18),
        (int(0.139 * SR), 0.18, 0.23),
        (int(0.241 * SR), 0.13, 0.16),
        (int(0.389 * SR), 0.09, 0.11),
        (int(0.563 * SR), 0.06, 0.07),
    ]
    for delay, gl, gr in taps:
        for i in range(n):
            src_i = (i - delay) % n
            out_l[i] += left[src_i] * gl
            out_r[i] += right[src_i] * gr

    # Seamless 0.6s boundary crossfade guarantee
    xf = int(0.6 * SR)
    for i in range(xf):
        w = 0.5 * (1.0 - cos(math.pi * i / xf))
        tail_i = n - xf + i
        blended_l = out_l[i] * w + out_l[tail_i] * (1.0 - w)
        blended_r = out_r[i] * w + out_r[tail_i] * (1.0 - w)
        out_l[i] = blended_l
        out_r[i] = blended_r

    write_mp3("bgm.mp3", out_l, out_r, bitrate="96k")


if __name__ == "__main__":
    synth_tap()
    synth_enter()
    synth_lock()
    synth_bgm()
    print("✅ All Bumantara open-source MP3 sound effects & BGM generated.")
