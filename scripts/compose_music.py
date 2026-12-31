#!/usr/bin/env python3
"""
Compose, synthesize, and master "A Dream Called Gihansa"
A 100% instrumental dreamy romantic cinematic piece in 5 movements.

Architecture:
  Movement I   (Bars  1-16): First Light & Music Box (D Major, 68 BPM)
  Movement II  (Bars 17-32): Whispering Guitar (D Major, 72 BPM)
  Movement III (Bars 33-48): Butterflies & Memories (D Major -> B7 pivot, 73 BPM)
  Movement IV  (Bars 49-64): A Dream Called Gihansa — Climax (E Major, 75 BPM)
  Movement V   (Bars 65-76): Tender Piano Outro (D Major, ritardando 68 -> 50 BPM)
"""

import json
import math
import os
import random
import struct
import subprocess
import wave
import numpy as np
from scipy import signal

# Reproducible humanization seed
random.seed(20260714)
np.random.seed(20260714)

TPQ = 480  # Ticks per quarter note
SR = 44100
SOUNDFONT = "/usr/share/sounds/sf2/FluidR3_GM.sf2"
ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AUDIO_DIR = os.path.join(ROOT_DIR, "audio")
BUILD_DIR = os.path.join(ROOT_DIR, ".audio_build")


# ---------------------------------------------------------------------------
# Lightweight expressive Standard MIDI File (Type 1) writer
# ---------------------------------------------------------------------------
def encode_vlq(val: int) -> bytes:
    val = max(0, int(val))
    out = [val & 0x7F]
    val >>= 7
    while val:
        out.append((val & 0x7F) | 0x80)
        val >>= 7
    out.reverse()
    return bytes(out)


class MidiTrack:
    def __init__(self, name: str = ""):
        self.events = []  # list of (tick, priority, raw_bytes)
        if name:
            data = name.encode("ascii", errors="ignore")
            self.events.append((0, 0, b"\xFF\x03" + encode_vlq(len(data)) + data))

    def set_tempo(self, tick: int, bpm: float):
        us_per_beat = int(round(60_000_000.0 / bpm))
        self.events.append((int(tick), 1, b"\xFF\x51\x03" + us_per_beat.to_bytes(3, "big")))

    def set_time_sig(self, tick: int, num: int = 4, den: int = 4):
        den_pow = int(round(math.log2(den)))
        self.events.append((int(tick), 1, bytes([0xFF, 0x58, 0x04, num, den_pow, 24, 8])))

    def program_change(self, tick: int, ch: int, program: int):
        self.events.append((int(tick), 2, bytes([0xC0 | (ch & 0x0F), program & 0x7F])))

    def cc(self, tick: int, ch: int, controller: int, value: int):
        value = max(0, min(127, int(round(value))))
        self.events.append((int(tick), 3, bytes([0xB0 | (ch & 0x0F), controller & 0x7F, value])))

    def note(self, start_tick: int, duration_ticks: int, ch: int, pitch: int, vel: int):
        pitch = max(21, min(108, int(pitch)))
        vel = max(1, min(127, int(round(vel))))
        s = max(0, int(round(start_tick)))
        e = max(s + 15, int(round(start_tick + duration_ticks)))
        self.events.append((s, 5, bytes([0x90 | (ch & 0x0F), pitch, vel])))
        self.events.append((e, 4, bytes([0x80 | (ch & 0x0F), pitch, 0])))

    def add_cc_curve(self, start_tick: int, end_tick: int, ch: int, controller: int,
                     start_val: float, end_val: float, steps: int = 16, shape: str = "sine"):
        for i in range(steps + 1):
            t = i / steps
            if shape == "sine":
                u = 0.5 - 0.5 * math.cos(math.pi * t)
            elif shape == "swell":
                # Swell up then slightly relax at end of bar
                u = math.sin(math.pi * t)
                val = start_val + (end_val - start_val) * u
                tick = start_tick + (end_tick - start_tick) * t
                self.cc(int(tick), ch, controller, val)
                continue
            elif shape == "ease_out":
                u = 1.0 - (1.0 - t) ** 2
            else:
                u = t
            val = start_val + (end_val - start_val) * u
            tick = start_tick + (end_tick - start_tick) * t
            self.cc(int(tick), ch, controller, val)

    def to_bytes(self) -> bytes:
        self.events.sort(key=lambda x: (x[0], x[1]))
        body = bytearray()
        prev_tick = 0
        for tick, _, raw in self.events:
            delta = max(0, tick - prev_tick)
            body.extend(encode_vlq(delta))
            body.extend(raw)
            prev_tick = tick
        body.extend(b"\x00\xFF\x2F\x00")
        return b"MTrk" + struct.pack(">I", len(body)) + bytes(body)


def write_midi_file(filepath: str, tracks: list):
    header = b"MThd" + struct.pack(">IHHH", 6, 1, len(tracks), TPQ)
    with open(filepath, "wb") as f:
        f.write(header)
        for trk in tracks:
            f.write(trk.to_bytes())


# ---------------------------------------------------------------------------
# Musical Helpers
# ---------------------------------------------------------------------------
def b2t(bar_0: float, beat_0: float = 0.0) -> int:
    """Convert 0-indexed bar and 0-indexed beat in 4/4 to ticks."""
    return int(round((bar_0 * 4.0 + beat_0) * TPQ))


def human(tick: int, spread_ms: float = 8.0, bpm: float = 72.0) -> int:
    ticks_per_ms = (TPQ * bpm) / 60000.0
    jitter = random.gauss(0.0, spread_ms * 0.45 * ticks_per_ms)
    return max(0, int(round(tick + jitter)))


def hvel(vel: float, spread: float = 3.5) -> int:
    return max(12, min(122, int(round(vel + random.gauss(0.0, spread)))))


# Note MIDI constants helper
NOTE_MAP = {"C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3, "E": 4, "F": 5,
            "F#": 6, "Gb": 6, "G": 7, "G#": 8, "Ab": 8, "A": 9, "A#": 10, "Bb": 10, "B": 11}


def n(name: str) -> int:
    if len(name) >= 3 and name[1] in "#b":
        pc, octv = name[:2], int(name[2:])
    else:
        pc, octv = name[0], int(name[1:])
    return (octv + 1) * 12 + NOTE_MAP[pc]


def tr(pitches, semitones: int):
    if isinstance(pitches, int):
        return pitches + semitones
    return [p + semitones for p in pitches]


# ---------------------------------------------------------------------------
# Chord Definitions (Rich Cinematic Voicings: bass, lh_arp, pad/strings)
# ---------------------------------------------------------------------------
# Each chord dictionary holds carefully voiced bass, left-hand piano arpeggio,
# acoustic guitar fingerpicking voicing, and orchestral string voicing.
CHORDS_D = {
    "Dmaj9": {
        "bass": n("D2"),
        "lh": [n("D3"), n("A3"), n("E4"), n("F#4")],
        "gtr": [n("D3"), n("A3"), n("D4"), n("F#4"), n("E4"), n("A3")],
        "str": [n("D3"), n("A3"), n("E4"), n("F#4"), n("A4")],
        "pad": [n("D3"), n("A3"), n("F#4")],
    },
    "A/C#": {
        "bass": n("C#2"),
        "lh": [n("C#3"), n("A3"), n("E4"), n("A4")],
        "gtr": [n("C#3"), n("A3"), n("E4"), n("A4"), n("E4"), n("A3")],
        "str": [n("C#3"), n("A3"), n("E4"), n("A4")],
        "pad": [n("C#3"), n("A3"), n("E4")],
    },
    "Bm9": {
        "bass": n("B1"),
        "lh": [n("B2"), n("F#3"), n("C#4"), n("D4")],
        "gtr": [n("B2"), n("F#3"), n("B3"), n("D4"), n("C#4"), n("F#3")],
        "str": [n("B2"), n("F#3"), n("D4"), n("F#4"), n("A4")],
        "pad": [n("B2"), n("F#3"), n("D4")],
    },
    "F#m7": {
        "bass": n("F#2"),
        "lh": [n("F#2"), n("C#3"), n("A3"), n("E4")],
        "gtr": [n("F#2"), n("C#3"), n("A3"), n("C#4"), n("E4"), n("A3")],
        "str": [n("F#3"), n("C#4"), n("E4"), n("A4")],
        "pad": [n("F#3"), n("C#4"), n("A4")],
    },
    "Gmaj9": {
        "bass": n("G2"),
        "lh": [n("G2"), n("D3"), n("A3"), n("B3")],
        "gtr": [n("G2"), n("D3"), n("G3"), n("B3"), n("A3"), n("D3")],
        "str": [n("G3"), n("D4"), n("F#4"), n("B4")],
        "pad": [n("G3"), n("D4"), n("B4")],
    },
    "D/F#": {
        "bass": n("F#2"),
        "lh": [n("F#2"), n("D3"), n("A3"), n("D4")],
        "gtr": [n("F#2"), n("D3"), n("A3"), n("D4"), n("A3"), n("D3")],
        "str": [n("F#3"), n("D4"), n("A4"), n("D5")],
        "pad": [n("F#3"), n("A3"), n("D4")],
    },
    "Em9": {
        "bass": n("E2"),
        "lh": [n("E2"), n("B2"), n("F#3"), n("G3")],
        "gtr": [n("E2"), n("B2"), n("G3"), n("D4"), n("F#4"), n("B3")],
        "str": [n("E3"), n("B3"), n("G4"), n("D5")],
        "pad": [n("E3"), n("B3"), n("G4")],
    },
    "Asus4": {
        "bass": n("A1"),
        "lh": [n("A2"), n("E3"), n("A3"), n("D4")],
        "gtr": [n("A2"), n("E3"), n("A3"), n("D4"), n("E4"), n("A3")],
        "str": [n("A3"), n("D4"), n("E4"), n("A4")],
        "pad": [n("A2"), n("E3"), n("D4")],
    },
    "A": {
        "bass": n("A1"),
        "lh": [n("A2"), n("E3"), n("A3"), n("C#4")],
        "gtr": [n("A2"), n("E3"), n("A3"), n("C#4"), n("E4"), n("A3")],
        "str": [n("A3"), n("C#4"), n("E4"), n("A4")],
        "pad": [n("A2"), n("E3"), n("C#4")],
    },
    "A/G": {
        "bass": n("G2"),
        "lh": [n("G2"), n("E3"), n("A3"), n("C#4")],
        "gtr": [n("G2"), n("E3"), n("A3"), n("C#4"), n("E4"), n("A3")],
        "str": [n("G3"), n("C#4"), n("E4"), n("A4")],
        "pad": [n("G3"), n("E4"), n("A4")],
    },
    "Gm6": {
        "bass": n("G2"),
        "lh": [n("G2"), n("D3"), n("E3"), n("Bb3")],
        "gtr": [n("G2"), n("D3"), n("G3"), n("Bb3"), n("E4"), n("D4")],
        "str": [n("G3"), n("D4"), n("E4"), n("Bb4")],
        "pad": [n("G3"), n("Bb3"), n("E4")],
    },
    "B7sus4": {
        "bass": n("B1"),
        "lh": [n("B2"), n("F#3"), n("A3"), n("E4")],
        "gtr": [n("B2"), n("F#3"), n("A3"), n("E4"), n("F#4"), n("B3")],
        "str": [n("B3"), n("E4"), n("F#4"), n("A4")],
        "pad": [n("B2"), n("F#3"), n("E4")],
    },
    "B7": {
        "bass": n("B1"),
        "lh": [n("B2"), n("F#3"), n("A3"), n("D#4")],
        "gtr": [n("B2"), n("F#3"), n("A3"), n("D#4"), n("F#4"), n("B3")],
        "str": [n("B3"), n("D#4"), n("F#4"), n("A4")],
        "pad": [n("B2"), n("F#3"), n("D#4")],
    },
}


def transpose_chord(chord_dict: dict, semitones: int) -> dict:
    return {
        "bass": chord_dict["bass"] + semitones,
        "lh": [p + semitones for p in chord_dict["lh"]],
        "gtr": [p + semitones for p in chord_dict["gtr"]],
        "str": [p + semitones for p in chord_dict["str"]],
        "pad": [p + semitones for p in chord_dict["pad"]],
    }


# ---------------------------------------------------------------------------
# Composition Builder
# ---------------------------------------------------------------------------
def build_composition():
    """
    Constructs all tracks and returns:
      - meta_track (tempo & time signature)
      - stem_tracks: dict of stem_name -> list of MidiTrack
      - all_tracks: combined list for saving complete .mid
      - movement_times: list of dicts with accurate start/end seconds
    """
    meta = MidiTrack("Tempo & Meta")
    meta.set_time_sig(0, 4, 4)

    # Expressive tempo map (gentle organic breathing / rubato)
    tempo_points = [
        (0, 68.0),   # Mov I: Intimate music box & piano
        (8, 70.0),
        (16, 72.0),  # Mov II: Whispering acoustic guitar enters
        (24, 73.0),
        (32, 72.5),  # Mov III: Butterflies & Memories (strings bloom)
        (40, 74.0),
        (46, 71.0),  # Breath before glorious modulation
        (47, 69.0),
        (48, 75.0),  # Mov IV: Climax in E Major!
        (56, 76.0),
        (62, 73.0),  # Winding down from peak
        (63, 70.0),
        (64, 68.0),  # Mov V: Tender Piano Outro back in D Major
        (68, 65.0),
        (71, 61.0),
        (73, 56.0),
        (74, 52.0),
        (75, 48.0),
    ]
    for bar_idx, bpm in tempo_points:
        meta.set_tempo(b2t(bar_idx), bpm)

    # Compute exact timestamp (in seconds) for any bar using tempo_points
    def bar_to_seconds(target_bar: float) -> float:
        sec = 0.0
        for idx, (b_start, bpm) in enumerate(tempo_points):
            b_end = tempo_points[idx + 1][0] if idx + 1 < len(tempo_points) else 100.0
            if target_bar <= b_start:
                break
            span = min(target_bar, b_end) - b_start
            if span > 0:
                sec += span * 4.0 * (60.0 / bpm)
        return sec

    # Instrument tracks (100% instrumental — zero vocals!)
    trk_piano = MidiTrack("Grand Piano")
    trk_mbox = MidiTrack("Music Box")
    trk_celesta = MidiTrack("Celesta")
    trk_harp = MidiTrack("Orchestral Harp")
    trk_guitar = MidiTrack("Acoustic Guitar")
    trk_strings = MidiTrack("Orchestral Strings")
    trk_slowstr = MidiTrack("Warm Slow Strings")
    trk_cello = MidiTrack("Solo Cello")
    trk_violin = MidiTrack("Solo Violin")
    trk_pad = MidiTrack("Dreamy Warm Pad")
    trk_perc = MidiTrack("Delicate Percussion")

    # Channel & GM Program assignment
    # Ch 9 is reserved for GM percussion
    CH_PIANO = 0
    CH_MBOX = 1
    CH_CELESTA = 2
    CH_HARP = 3
    CH_GUITAR = 4
    CH_STRINGS = 5
    CH_SLOWSTR = 6
    CH_CELLO = 7
    CH_VIOLIN = 8
    CH_PERC = 9
    CH_PAD = 10

    trk_piano.program_change(0, CH_PIANO, 0)       # Acoustic Grand Piano
    trk_mbox.program_change(0, CH_MBOX, 10)        # Music Box
    trk_celesta.program_change(0, CH_CELESTA, 8)   # Celesta
    trk_harp.program_change(0, CH_HARP, 46)        # Orchestral Harp
    trk_guitar.program_change(0, CH_GUITAR, 24)    # Acoustic Guitar (Nylon)
    trk_strings.program_change(0, CH_STRINGS, 48)  # String Ensemble 1
    trk_slowstr.program_change(0, CH_SLOWSTR, 49)  # String Ensemble 2 (Slow)
    trk_cello.program_change(0, CH_CELLO, 42)      # Cello
    trk_violin.program_change(0, CH_VIOLIN, 40)    # Violin
    trk_pad.program_change(0, CH_PAD, 89)          # Pad 2 (Warm)

    # Stereo panning (0=L, 64=Center, 127=R) & initial mix levels (CC7) & reverb send (CC91)
    mix_setup = [
        (trk_piano,   CH_PIANO,   64, 112, 42),
        (trk_mbox,    CH_MBOX,    82,  82, 65),
        (trk_celesta, CH_CELESTA, 44,  76, 65),
        (trk_harp,    CH_HARP,    36,  86, 60),
        (trk_guitar,  CH_GUITAR,  46,  92, 38),
        (trk_strings, CH_STRINGS, 74,  98, 72),
        (trk_slowstr, CH_SLOWSTR, 52,  92, 76),
        (trk_cello,   CH_CELLO,   78,  96, 58),
        (trk_violin,  CH_VIOLIN,  54,  94, 62),
        (trk_pad,     CH_PAD,     64,  74, 80),
        (trk_perc,    CH_PERC,    64,  76, 48),
    ]
    for trk, ch, pan, vol, rev in mix_setup:
        trk.cc(0, ch, 10, pan)
        trk.cc(0, ch, 7, vol)
        trk.cc(0, ch, 91, rev)
        trk.cc(0, ch, 11, 100)  # Expression baseline

    # -----------------------------------------------------------------------
    # Musical Pattern Helpers
    # -----------------------------------------------------------------------
    def piano_pedal_bar(bar_idx: int, half_change: bool = False):
        t0 = b2t(bar_idx)
        trk_piano.cc(max(0, t0 - 20), CH_PIANO, 64, 0)
        trk_piano.cc(t0 + 18, CH_PIANO, 64, 127)
        if half_change:
            t_mid = b2t(bar_idx, 2.0)
            trk_piano.cc(t_mid - 20, CH_PIANO, 64, 0)
            trk_piano.cc(t_mid + 18, CH_PIANO, 64, 127)

    def piano_lh_flowing(bar_idx: int, chord: dict, vel: int = 58, style: str = "gentle"):
        """Expressive flowing cinema piano left-hand accompaniment."""
        lh = chord["lh"]
        bass = chord["bass"]
        if style == "sparse":
            # Soft warm open fifth + 9th roll on beat 1 and beat 3
            for i, p in enumerate([lh[0], lh[1], lh[2]]):
                trk_piano.note(human(b2t(bar_idx, 0.0) + i * 26), int(3.8 * TPQ),
                               CH_PIANO, p, hvel(vel - 4 + i * 2))
            trk_piano.note(human(b2t(bar_idx, 2.5)), int(1.4 * TPQ),
                           CH_PIANO, lh[3], hvel(vel - 8))
        elif style == "gentle":
            # 8-note cinematic ballad arpeggio (1-5-9-10-9-5-9-10)
            seq = [lh[0], lh[1], lh[2], lh[3], lh[2], lh[1], lh[2], lh[3]]
            vels = [vel, vel - 8, vel - 6, vel - 4, vel - 9, vel - 11, vel - 7, vel - 6]
            for idx, (p, v) in enumerate(zip(seq, vels)):
                beat = idx * 0.5
                dur = 1.8 * TPQ if idx == 0 else 0.9 * TPQ
                trk_piano.note(human(b2t(bar_idx, beat)), int(dur), CH_PIANO, p, hvel(v))
        elif style == "climax":
            # Deep octave bass + lush sweeping 8th-note chords
            trk_piano.note(human(b2t(bar_idx, 0.0)), int(3.8 * TPQ), CH_PIANO, bass, hvel(vel + 10))
            seq = [lh[0], lh[1], lh[2], lh[3], lh[1] + 12, lh[3], lh[2], lh[1]]
            for idx, p in enumerate(seq):
                beat = idx * 0.5
                v = vel + 4 if idx in (0, 4) else vel - 5
                trk_piano.note(human(b2t(bar_idx, beat)), int(1.2 * TPQ), CH_PIANO, p, hvel(v))
        elif style == "outro":
            # Ultra-tender rolled warm chord
            for i, p in enumerate(lh):
                trk_piano.note(human(b2t(bar_idx, 0.0) + i * 42), int(3.9 * TPQ),
                               CH_PIANO, p, hvel(vel - 6 + i))

    def guitar_fingerpick(bar_idx: int, chord: dict, vel: int = 58):
        """Delicate acoustic nylon guitar fingerpicking (p-i-m-a-m-i-m-a)."""
        g = chord["gtr"]
        pattern = [
            (0.0, g[0], vel + 4, 1.8),
            (0.5, g[1], vel - 6, 1.0),
            (1.0, g[2], vel - 4, 1.0),
            (1.5, g[3], vel - 2, 1.2),
            (2.0, g[1], vel - 7, 1.0),
            (2.5, g[4], vel - 3, 1.2),
            (3.0, g[2], vel - 5, 1.0),
            (3.5, g[5], vel - 8, 0.9),
        ]
        for beat, p, v, dur in pattern:
            trk_guitar.note(human(b2t(bar_idx, beat), 6.0), int(dur * TPQ), CH_GUITAR, p, hvel(v, 3.0))

    def pad_sustain(bar_idx: int, chord: dict, expr_start: int = 55, expr_end: int = 72):
        t0 = b2t(bar_idx)
        t1 = b2t(bar_idx + 1)
        trk_pad.add_cc_curve(t0, t1, CH_PAD, 11, expr_start, expr_end, steps=8, shape="sine")
        for p in chord["pad"]:
            trk_pad.note(t0, int(4.05 * TPQ), CH_PAD, p, 64)

    def strings_bar(bar_idx: int, chord: dict, expr_lo: int, expr_hi: int,
                    include_fast: bool = True, octave_lift: bool = False):
        t0 = b2t(bar_idx)
        t1 = b2t(bar_idx + 1)
        trk_slowstr.add_cc_curve(t0, t1, CH_SLOWSTR, 11, expr_lo, expr_hi, steps=12, shape="swell")
        for p in chord["str"]:
            trk_slowstr.note(t0, int(4.08 * TPQ), CH_SLOWSTR, p, 78)
        if include_fast:
            trk_strings.add_cc_curve(t0, t1, CH_STRINGS, 11, expr_lo + 4, expr_hi + 8, steps=12, shape="swell")
            notes = list(chord["str"])
            if octave_lift:
                notes.append(chord["str"][-1] + 12)
                notes.append(chord["bass"] + 12)
            for p in notes:
                trk_strings.note(t0, int(4.05 * TPQ), CH_STRINGS, p, 84)

    def harp_ripple(bar_idx: int, beat: float, pitches: list, step_beats: float = 0.16, vel: int = 62):
        for i, p in enumerate(pitches):
            t = b2t(bar_idx, beat + i * step_beats)
            trk_harp.note(human(t, 4.0), int(2.6 * TPQ), CH_HARP, p, hvel(vel + i * 2, 2.5))

    def play_melody(trk: MidiTrack, ch: int, start_bar: int, phrase: list,
                    transpose_st: int = 0, vel_scale: float = 1.0, octave_double: bool = False):
        """
        phrase: list of (bar_offset, beat, pitch_str, dur_beats, velocity)
        """
        for b_off, beat, p_str, dur, vel in phrase:
            pitch = n(p_str) + transpose_st
            t = human(b2t(start_bar + b_off, beat), 7.0)
            v = hvel(vel * vel_scale, 3.0)
            trk.note(t, int(dur * TPQ * 0.96), ch, pitch, v)
            if octave_double:
                trk.note(t + 10, int(dur * TPQ * 0.95), ch, pitch + 12, max(20, v - 10))

    # =======================================================================
    # SIGNATURE MELODIES ("A Dream Called Gihansa")
    # =======================================================================

    # The iconic "Gihansa Motif" (Music Box — 8 bars)
    MBOX_INTRO_A = [
        # Bar 0 (Dmaj9): dreamy ascending butterfly motif
        (0, 0.0, "F#6", 1.0, 58), (0, 1.0, "A6", 0.5, 62), (0, 1.5, "B6", 0.5, 64),
        (0, 2.0, "A6", 1.0, 60), (0, 3.0, "F#6", 0.5, 55), (0, 3.5, "E6", 0.5, 52),
        # Bar 1 (Bm9): tender answer
        (1, 0.0, "D6", 1.5, 56), (1, 1.5, "E6", 0.5, 54), (1, 2.0, "F#6", 1.5, 60),
        (1, 3.5, "A6", 0.5, 56),
        # Bar 2 (Gmaj9): innocent wonder
        (2, 0.0, "B6", 1.0, 62), (2, 1.0, "A6", 0.5, 58), (2, 1.5, "F#6", 0.5, 56),
        (2, 2.0, "E6", 1.0, 55), (2, 3.0, "D6", 1.0, 52),
        # Bar 3 (Asus4 -> A): gentle sigh
        (3, 0.0, "E6", 2.0, 56), (3, 2.0, "C#6", 1.5, 50), (3, 3.5, "E6", 0.5, 48),
    ]

    # Piano lyrical A-Theme (8 bars, deeply romantic & singable)
    THEME_A_PART1 = [
        # Bar 0 (Dmaj9)
        (0, 0.0, "F#5", 1.5, 68), (0, 1.5, "G5", 0.5, 65), (0, 2.0, "A5", 1.5, 74),
        (0, 3.5, "F#5", 0.5, 64),
        # Bar 1 (A/C#)
        (1, 0.0, "E5", 2.0, 68), (1, 2.0, "A5", 1.0, 72), (1, 3.0, "E5", 1.0, 63),
        # Bar 2 (Bm9)
        (2, 0.0, "D5", 1.5, 66), (2, 1.5, "E5", 0.5, 64), (2, 2.0, "F#5", 1.5, 72),
        (2, 3.5, "D5", 0.5, 62),
        # Bar 3 (F#m7)
        (3, 0.0, "C#5", 2.0, 64), (3, 2.0, "E5", 1.0, 66), (3, 3.0, "F#5", 1.0, 68),
        # Bar 4 (Gmaj9)
        (4, 0.0, "B5", 1.5, 76), (4, 1.5, "A5", 0.5, 72), (4, 2.0, "G5", 1.0, 70),
        (4, 3.0, "F#5", 1.0, 68),
        # Bar 5 (D/F#)
        (5, 0.0, "A5", 2.0, 74), (5, 2.0, "F#5", 1.0, 68), (5, 3.0, "D5", 1.0, 64),
        # Bar 6 (Em9)
        (6, 0.0, "G5", 1.5, 70), (6, 1.5, "F#5", 0.5, 68), (6, 2.0, "E5", 1.5, 66),
        (6, 3.5, "D5", 0.5, 62),
        # Bar 7 (Asus4 -> A)
        (7, 0.0, "E5", 2.5, 70), (7, 2.5, "D5", 0.5, 64), (7, 3.0, "C#5", 1.0, 62),
    ]

    # Second half of A-Theme (soaring emotional peak of verse!)
    THEME_A_PART2 = [
        # Bar 0 (Dmaj9)
        (0, 0.0, "F#5", 1.0, 72), (0, 1.0, "A5", 1.0, 76), (0, 2.0, "D6", 1.5, 82),
        (0, 3.5, "C#6", 0.5, 76),
        # Bar 1 (A/C#)
        (1, 0.0, "B5", 1.0, 78), (1, 1.0, "A5", 2.0, 75), (1, 3.0, "E5", 1.0, 68),
        # Bar 2 (Bm9)
        (2, 0.0, "F#5", 1.5, 74), (2, 1.5, "G5", 0.5, 72), (2, 2.0, "A5", 1.5, 78),
        (2, 3.5, "B5", 0.5, 74),
        # Bar 3 (F#m7)
        (3, 0.0, "A5", 2.0, 74), (3, 2.0, "F#5", 1.0, 70), (3, 3.0, "E5", 1.0, 68),
        # Bar 4 (Gmaj9)
        (4, 0.0, "B5", 1.0, 80), (4, 1.0, "C#6", 1.0, 82), (4, 2.0, "D6", 1.5, 85),
        (4, 3.5, "B5", 0.5, 78),
        # Bar 5 (D/F#)
        (5, 0.0, "A5", 2.0, 78), (5, 2.0, "F#5", 1.0, 72), (5, 3.0, "D5", 1.0, 68),
        # Bar 6 (Em9)
        (6, 0.0, "E5", 1.0, 70), (6, 1.0, "F#5", 1.0, 74), (6, 2.0, "G5", 1.0, 76),
        (6, 3.0, "A5", 1.0, 78),
        # Bar 7 (Asus4 -> A)
        (7, 0.0, "A5", 1.5, 76), (7, 1.5, "G5", 0.5, 72), (7, 2.0, "E5", 2.0, 70),
    ]

    # Nostalgic B-Theme (Movement III — Butterflies & Memories, 16 bars, modulates to E Maj at end!)
    THEME_B = [
        # Bar 0 (Gmaj9)
        (0, 0.0, "B5", 1.5, 74), (0, 1.5, "A5", 0.5, 72), (0, 2.0, "B5", 1.0, 78),
        (0, 3.0, "D6", 1.0, 82),
        # Bar 1 (A/G)
        (1, 0.0, "C#6", 2.0, 80), (1, 2.0, "A5", 1.5, 74), (1, 3.5, "G5", 0.5, 70),
        # Bar 2 (F#m7)
        (2, 0.0, "A5", 1.5, 76), (2, 1.5, "G5", 0.5, 72), (2, 2.0, "F#5", 1.0, 74),
        (2, 3.0, "A5", 1.0, 76),
        # Bar 3 (Bm9)
        (3, 0.0, "F#5", 2.0, 72), (3, 2.0, "D5", 1.5, 68), (3, 3.5, "E5", 0.5, 68),
        # Bar 4 (Em9)
        (4, 0.0, "G5", 1.5, 74), (4, 1.5, "A5", 0.5, 76), (4, 2.0, "B5", 1.5, 80),
        (4, 3.5, "G5", 0.5, 74),
        # Bar 5 (A)
        (5, 0.0, "A5", 2.0, 78), (5, 2.0, "E5", 1.0, 72), (5, 3.0, "G5", 1.0, 74),
        # Bar 6 (Dmaj9)
        (6, 0.0, "F#5", 2.5, 76), (6, 2.5, "E5", 0.5, 72), (6, 3.0, "D5", 1.0, 70),
        # Bar 7 (Dmaj9 -> anticipation)
        (7, 0.0, "A5", 2.0, 74), (7, 2.0, "F#5", 1.0, 72), (7, 3.0, "A5", 1.0, 76),
        # Bar 8 (Gmaj9 — deeper yearning)
        (8, 0.0, "B5", 1.5, 80), (8, 1.5, "C#6", 0.5, 82), (8, 2.0, "D6", 1.5, 86),
        (8, 3.5, "B5", 0.5, 80),
        # Bar 9 (Gm6 — heartwarming nostalgic borrowed minor iv!)
        (9, 0.0, "Bb5", 2.0, 82), (9, 2.0, "A5", 1.0, 78), (9, 3.0, "G5", 1.0, 74),
        # Bar 10 (D/F#)
        (10, 0.0, "A5", 2.0, 78), (10, 2.0, "F#5", 1.5, 74), (10, 3.5, "D5", 0.5, 70),
        # Bar 11 (Bm9)
        (11, 0.0, "F#5", 2.0, 76), (11, 2.0, "D5", 1.0, 72), (11, 3.0, "E5", 1.0, 74),
        # Bar 12 (Em9)
        (12, 0.0, "G5", 1.5, 78), (12, 1.5, "A5", 0.5, 80), (12, 2.0, "B5", 2.0, 84),
        # Bar 13 (Asus4)
        (13, 0.0, "A5", 2.0, 82), (13, 2.0, "B5", 1.0, 84), (13, 3.0, "C#6", 1.0, 86),
        # Bar 14 (B7sus4 — lifting toward E Major!)
        (14, 0.0, "E6", 2.0, 88), (14, 2.0, "D#6", 1.0, 86), (14, 3.0, "C#6", 1.0, 84),
        # Bar 15 (B7 — breathless cinematic crest!)
        (15, 0.0, "B5", 2.0, 88), (15, 2.0, "F#5", 1.0, 82), (15, 3.0, "G#5", 1.0, 86),
    ]

    # =======================================================================
    # MOVEMENT I (Bars 0-15): First Light & Music Box (D Major)
    # =======================================================================
    prog_m1 = [
        "Dmaj9", "Bm9", "Gmaj9", "Asus4",
        "Dmaj9", "Bm9", "Gmaj9", "A",
        "Dmaj9", "A/C#", "Bm9", "F#m7",
        "Gmaj9", "D/F#", "Em9", "A",
    ]
    for i, cname in enumerate(prog_m1):
        bar = i
        chd = CHORDS_D[cname]
        piano_pedal_bar(bar)
        if i < 4:
            # First 4 bars: pure magical music box + whisper-soft high piano chords + airy pad
            if i >= 2:
                pad_sustain(bar, chd, 28 + i * 4, 38 + i * 4)
            # Soft single piano bell-tones anchoring harmony
            trk_piano.note(human(b2t(bar, 0.0)), int(3.8 * TPQ), CH_PIANO, chd["lh"][0], hvel(42))
            trk_piano.note(human(b2t(bar, 0.15)), int(3.6 * TPQ), CH_PIANO, chd["lh"][2], hvel(38))
        elif i < 8:
            # Bars 4-7: Piano joins with sparse warm voicings, celesta doubles music box lightly
            piano_lh_flowing(bar, chd, vel=48, style="sparse")
            pad_sustain(bar, chd, 40, 52)
        else:
            # Bars 8-15: Piano blooms into gentle lyrical A-Theme with soft flowing LH!
            piano_lh_flowing(bar, chd, vel=54, style="gentle")
            pad_sustain(bar, chd, 46, 58)
            if i in (8, 12):
                harp_ripple(bar, 0.0, [p + 12 for p in chd["lh"]], 0.18, vel=46)

    # Music Box intro (bars 0-3 and 4-7)
    play_melody(trk_mbox, CH_MBOX, 0, MBOX_INTRO_A, vel_scale=0.95)
    play_melody(trk_mbox, CH_MBOX, 4, MBOX_INTRO_A, vel_scale=0.88)
    play_melody(trk_celesta, CH_CELESTA, 4, MBOX_INTRO_A, transpose_st=-12, vel_scale=0.58)

    # Piano lyrical statement (bars 8-15)
    play_melody(trk_piano, CH_PIANO, 8, THEME_A_PART1, vel_scale=0.88)
    # Subtle butterfly music-box echoes on bar 11 & bar 15
    trk_mbox.note(human(b2t(11, 2.0)), int(1.0 * TPQ), CH_MBOX, n("A6"), 48)
    trk_mbox.note(human(b2t(11, 2.5)), int(1.0 * TPQ), CH_MBOX, n("F#6"), 46)
    trk_mbox.note(human(b2t(11, 3.0)), int(1.2 * TPQ), CH_MBOX, n("E6"), 44)
    trk_mbox.note(human(b2t(15, 2.0)), int(1.0 * TPQ), CH_MBOX, n("E6"), 48)
    trk_mbox.note(human(b2t(15, 2.5)), int(1.0 * TPQ), CH_MBOX, n("A6"), 50)
    trk_mbox.note(human(b2t(15, 3.0)), int(1.2 * TPQ), CH_MBOX, n("F#6"), 46)

    # =======================================================================
    # MOVEMENT II (Bars 16-31): Whispering Guitar (D Major)
    # =======================================================================
    prog_m2 = [
        "Dmaj9", "A/C#", "Bm9", "F#m7",
        "Gmaj9", "D/F#", "Em9", "A",
        "Dmaj9", "A/C#", "Bm9", "F#m7",
        "Gmaj9", "D/F#", "Em9", "Asus4",
    ]
    for i, cname in enumerate(prog_m2):
        bar = 16 + i
        chd = CHORDS_D[cname]
        piano_pedal_bar(bar)
        piano_lh_flowing(bar, chd, vel=58 if i < 8 else 63, style="gentle")
        guitar_fingerpick(bar, chd, vel=58 if i < 8 else 63)
        pad_sustain(bar, chd, 52, 66)
        if i >= 8:
            # Warm strings gently whisper in during second half of Movement II
            strings_bar(bar, chd, expr_lo=38 + (i - 8) * 3, expr_hi=56 + (i - 8) * 3, include_fast=False)
        if i in (16 - 16, 24 - 16):
            harp_ripple(bar, 0.0, [p + 12 for p in chd["lh"]], 0.16, vel=54)

    # Piano melody across Movement II
    play_melody(trk_piano, CH_PIANO, 16, THEME_A_PART1, vel_scale=0.96)
    play_melody(trk_piano, CH_PIANO, 24, THEME_A_PART2, vel_scale=1.00)

    # Warm Solo Cello counter-melody entering at bar 20 (heartfelt singing bass/tenor voice!)
    CELLO_M2 = [
        (0, 0.0, "G3", 2.0, 68), (0, 2.0, "B3", 2.0, 72),
        (1, 0.0, "A3", 3.0, 74), (1, 3.0, "F#3", 1.0, 68),
        (2, 0.0, "G3", 2.0, 70), (2, 2.0, "E3", 2.0, 66),
        (3, 0.0, "E3", 2.0, 68), (3, 2.0, "A3", 2.0, 72),
        # Second 8 bars (bars 24-31)
        (4, 0.0, "A3", 2.0, 74), (4, 2.0, "F#3", 2.0, 72),
        (5, 0.0, "E3", 2.0, 70), (5, 2.0, "A3", 2.0, 74),
        (6, 0.0, "B3", 2.0, 76), (6, 2.0, "D4", 2.0, 78),
        (7, 0.0, "C#4", 2.0, 76), (7, 2.0, "A3", 2.0, 72),
        (8, 0.0, "B3", 2.0, 78), (8, 2.0, "G3", 2.0, 74),
        (9, 0.0, "F#3", 2.0, 74), (9, 2.0, "A3", 2.0, 76),
        (10, 0.0, "G3", 2.0, 76), (10, 2.0, "B3", 2.0, 78),
        (11, 0.0, "A3", 3.5, 76),
    ]
    for b_off, beat, p_str, dur, vel in CELLO_M2:
        t0 = b2t(20 + b_off, beat)
        t1 = b2t(20 + b_off, beat + dur)
        trk_cello.add_cc_curve(t0, t1, CH_CELLO, 11, 68, 96, steps=8, shape="swell")
        trk_cello.cc(t0, CH_CELLO, 1, 36)  # warm gentle vibrato
        trk_cello.note(t0, int(dur * TPQ * 0.98), CH_CELLO, n(p_str), vel)

    # Music box sparkles at phrase turns
    play_melody(trk_mbox, CH_MBOX, 24, MBOX_INTRO_A, vel_scale=0.68)

    # =======================================================================
    # MOVEMENT III (Bars 32-47): Butterflies & Memories (D Major -> B7)
    # =======================================================================
    prog_m3 = [
        "Gmaj9", "A/G", "F#m7", "Bm9",
        "Em9", "A", "Dmaj9", "Dmaj9",
        "Gmaj9", "Gm6", "D/F#", "Bm9",
        "Em9", "Asus4", "B7sus4", "B7",
    ]
    for i, cname in enumerate(prog_m3):
        bar = 32 + i
        chd = CHORDS_D[cname]
        piano_pedal_bar(bar)
        piano_lh_flowing(bar, chd, vel=64 + i // 2, style="gentle" if i < 12 else "climax")
        guitar_fingerpick(bar, chd, vel=60)
        pad_sustain(bar, chd, 62, 78)

        # Strings steadily bloom toward the modulation!
        expr_lo = min(98, 56 + i * 2)
        expr_hi = min(116, 76 + i * 2)
        strings_bar(bar, chd, expr_lo=expr_lo, expr_hi=expr_hi, include_fast=True, octave_lift=(i >= 10))

        # Subtle delicate percussion: soft shaker (82) / triangle (81) / warm brush feel
        if i % 2 == 0:
            trk_perc.note(human(b2t(bar, 0.0), 4.0), TPQ // 2, CH_PERC, 81, hvel(34))  # Open triangle shimmer
        for beat in [1.0, 2.0, 3.0]:
            trk_perc.note(human(b2t(bar, beat), 6.0), TPQ // 4, CH_PERC, 82, hvel(26 + (i // 4) * 3))  # Soft shaker
        # Gentle cinematic heartbeat low tom / soft kick on beat 1 of second half
        if i >= 8:
            trk_perc.note(human(b2t(bar, 0.0), 4.0), TPQ // 2, CH_PERC, 41, hvel(42 + (i - 8) * 3))

        # Harp transitions on key harmonic turns (esp. Gm6 & B7 lift!)
        if i in (0, 8, 9, 14, 15):
            arp = [p + 12 for p in chd["lh"]] + [chd["lh"][0] + 24, chd["lh"][1] + 24]
            harp_ripple(bar, 2.5 if i == 15 else 0.0, arp, 0.14, vel=62 + (6 if i >= 14 else 0))

    # Piano B-Theme
    play_melody(trk_piano, CH_PIANO, 32, THEME_B, vel_scale=1.02)

    # Solo Violin joins gently at bar 40 (emotional soaring duet with piano!)
    VIOLIN_M3 = [
        (0, 0.0, "B5", 2.0, 74), (0, 2.0, "D6", 2.0, 80),
        (1, 0.0, "Bb5", 2.0, 82), (1, 2.0, "G5", 2.0, 76),
        (2, 0.0, "A5", 2.0, 78), (2, 2.0, "F#5", 2.0, 74),
        (3, 0.0, "F#5", 2.0, 74), (3, 2.0, "D5", 2.0, 70),
        (4, 0.0, "G5", 2.0, 78), (4, 2.0, "B5", 2.0, 84),
        (5, 0.0, "A5", 2.0, 82), (5, 2.0, "C#6", 2.0, 88),
        (6, 0.0, "E6", 2.0, 92), (6, 2.0, "D#6", 2.0, 90),
        (7, 0.0, "B5", 3.5, 92),
    ]
    for b_off, beat, p_str, dur, vel in VIOLIN_M3:
        t0 = b2t(40 + b_off, beat)
        t1 = b2t(40 + b_off, beat + dur)
        trk_violin.add_cc_curve(t0, t1, CH_VIOLIN, 11, 70, 108, steps=10, shape="swell")
        trk_violin.cc(t0, CH_VIOLIN, 1, 48)
        trk_violin.note(t0, int(dur * TPQ * 0.99), CH_VIOLIN, n(p_str), vel)

    # Cymbal swell into Climax at bar 47 (gentle soft suspended cymbal crescendo)
    for step in range(12):
        t = b2t(47, 1.5 + step * 0.2)
        trk_perc.note(t, TPQ // 2, CH_PERC, 55, int(18 + step * 4.5))  # Splash/Ride soft roll

    # =======================================================================
    # MOVEMENT IV (Bars 48-63): A Dream Called Gihansa — Breathtaking Climax!
    # Modulated +2 semitones to radiant E MAJOR!
    # =======================================================================
    prog_m4_base = [
        "Dmaj9", "A/C#", "Bm9", "F#m7",
        "Gmaj9", "D/F#", "Em9", "A",
        "Dmaj9", "A/C#", "Bm9", "F#m7",
        "Gmaj9", "Gm6", "D/F#", "A",  # last bar transitions smoothly back to D Major!
    ]
    for i, cname in enumerate(prog_m4_base):
        bar = 48 + i
        # Bar 63 (i==15) is the pivot back to D Major (Asus4 -> A in D Major, i.e., transpose 0!)
        st = 2 if i < 15 else 0
        chd = transpose_chord(CHORDS_D[cname if i < 15 else "Asus4"], st)
        piano_pedal_bar(bar)
        piano_lh_flowing(bar, chd, vel=76 if i < 13 else 64, style="climax" if i < 14 else "gentle")
        if i < 14:
            guitar_fingerpick(bar, chd, vel=56)
        pad_sustain(bar, chd, 76 if i < 14 else 58, 92 if i < 14 else 48)

        # Full lush sweeping orchestral strings!
        if i < 14:
            strings_bar(bar, chd, expr_lo=88, expr_hi=120, include_fast=True, octave_lift=True)
        else:
            # Gentle exhale back toward quiet intimacy
            strings_bar(bar, chd, expr_lo=72 - (i - 14) * 20, expr_hi=46 - (i - 14) * 16,
                        include_fast=(i == 14), octave_lift=False)

        # Cascading orchestral harp on every 2nd bar of climax
        if i in (0, 2, 4, 8, 10, 12, 13):
            arp = [p + 12 for p in chd["lh"]] + [chd["lh"][0] + 24, chd["lh"][2] + 24]
            harp_ripple(bar, 0.0, arp, 0.13, vel=70)

        # Delicate cinematic percussion in climax
        if i == 0 or i == 8:
            trk_perc.note(b2t(bar, 0.0), TPQ, CH_PERC, 49, 64)  # Warm cymbal bloom
            trk_perc.note(b2t(bar, 0.0), TPQ, CH_PERC, 35, 62)  # Soft warm bass bloom
        if i < 13:
            trk_perc.note(human(b2t(bar, 0.0), 4.0), TPQ // 2, CH_PERC, 41, hvel(54))
            trk_perc.note(human(b2t(bar, 2.0), 5.0), TPQ // 2, CH_PERC, 43, hvel(42))
            for beat in [0.5, 1.5, 2.5, 3.5]:
                trk_perc.note(human(b2t(bar, beat), 6.0), TPQ // 4, CH_PERC, 82, hvel(32))
            if i % 2 == 0:
                trk_perc.note(human(b2t(bar, 0.0), 4.0), TPQ // 2, CH_PERC, 81, hvel(42))

    # Piano Emotional Octave Climax Melody in E Major!
    play_melody(trk_piano, CH_PIANO, 48, THEME_A_PART1, transpose_st=2, vel_scale=1.12, octave_double=True)

    # Second half climax (bars 56-63) — highest emotional swell, then gentle melt into D Major!
    CLIMAX_PART2 = [
        # Bars 56-61 in E Major (transposed +2 from D notation)
        (0, 0.0, "F#5", 1.0, 82), (0, 1.0, "A5", 1.0, 86), (0, 2.0, "D6", 1.5, 92), (0, 3.5, "C#6", 0.5, 86),
        (1, 0.0, "B5", 1.0, 88), (1, 1.0, "A5", 2.0, 84), (1, 3.0, "E5", 1.0, 78),
        (2, 0.0, "F#5", 1.5, 84), (2, 1.5, "G5", 0.5, 82), (2, 2.0, "A5", 1.5, 88), (2, 3.5, "B5", 0.5, 84),
        (3, 0.0, "A5", 2.0, 84), (3, 2.0, "F#5", 1.0, 80), (3, 3.0, "E5", 1.0, 76),
        (4, 0.0, "B5", 1.0, 88), (4, 1.0, "C#6", 1.0, 90), (4, 2.0, "D6", 2.0, 94),
        # Bar 61 (Am6 in E Maj = Gm6 +2): melting tender sigh
        (5, 0.0, "Bb5", 2.0, 86), (5, 2.0, "A5", 1.0, 80), (5, 3.0, "G5", 1.0, 74),
        # Bar 62 (E/G# = D/F# +2)
        (6, 0.0, "A5", 2.0, 76), (6, 2.0, "F#5", 2.0, 70),
    ]
    play_melody(trk_piano, CH_PIANO, 56, CLIMAX_PART2, transpose_st=2, vel_scale=1.05, octave_double=True)
    # Bar 63: pivot back home to D Major (Asus4 -> A)
    play_melody(trk_piano, CH_PIANO, 63, [
        (0, 0.0, "A5", 1.5, 66), (0, 1.5, "G5", 0.5, 62), (0, 2.0, "E5", 2.0, 58)
    ], transpose_st=0, vel_scale=0.95)

    # Soaring Solo Violin & Cello in Climax!
    play_melody(trk_violin, CH_VIOLIN, 48, THEME_A_PART1, transpose_st=2, vel_scale=1.02)
    play_melody(trk_violin, CH_VIOLIN, 56, CLIMAX_PART2[:16], transpose_st=2, vel_scale=1.05)
    for bar in range(48, 62):
        trk_violin.add_cc_curve(b2t(bar), b2t(bar + 1), CH_VIOLIN, 11, 86, 116, steps=10, shape="swell")
        trk_violin.cc(b2t(bar), CH_VIOLIN, 1, 52)
        chd_e = transpose_chord(CHORDS_D[prog_m4_base[bar - 48]], 2)
        trk_cello.add_cc_curve(b2t(bar), b2t(bar + 1), CH_CELLO, 11, 80, 108, steps=8, shape="swell")
        trk_cello.note(b2t(bar), int(3.95 * TPQ), CH_CELLO, chd_e["bass"] + 12, 86)

    # Shimmering Celesta & Music Box harmonics over the climax
    play_melody(trk_celesta, CH_CELESTA, 48, MBOX_INTRO_A, transpose_st=2, vel_scale=0.82)
    play_melody(trk_mbox, CH_MBOX, 56, MBOX_INTRO_A, transpose_st=2, vel_scale=0.78)

    # =======================================================================
    # MOVEMENT V (Bars 64-75): Peaceful Tender Piano Outro (D Major)
    # =======================================================================
    prog_m5 = [
        "Dmaj9", "A/C#", "Bm9", "F#m7",
        "Gmaj9", "D/F#", "Em9", "Asus4",
        "Dmaj9", "Bm9", "Gmaj9", "Dmaj9",
    ]
    for i, cname in enumerate(prog_m5):
        bar = 64 + i
        chd = CHORDS_D[cname]
        piano_pedal_bar(bar)
        if i < 4:
            piano_lh_flowing(bar, chd, vel=64 - i * 2, style="gentle")
            pad_sustain(bar, chd, 56 - i * 4, 48 - i * 4)
            # Soft warm strings lingering gently for the first 2 bars of outro
            if i < 2:
                strings_bar(bar, chd, expr_lo=46 - i * 12, expr_hi=34 - i * 10, include_fast=False)
        elif i < 8:
            piano_lh_flowing(bar, chd, vel=58 - (i - 4) * 2, style="sparse")
            pad_sustain(bar, chd, 40 - (i - 4) * 4, 32 - (i - 4) * 4)
        elif i < 11:
            piano_lh_flowing(bar, chd, vel=54 - (i - 8) * 3, style="outro")
            if i < 10:
                pad_sustain(bar, chd, 26, 18)
        else:
            # Final bar 75: timeless, radiant rolled Dmaj9 chord held into warm silence!
            final_chord = [n("D2"), n("A2"), n("D3"), n("F#3"), n("A3"), n("E4"), n("F#4"), n("A4"), n("D5")]
            for idx, p in enumerate(final_chord):
                trk_piano.note(b2t(bar, 0.0) + idx * 55, int(6.5 * TPQ),
                               CH_PIANO, p, max(44, 66 - idx))
            # Final whisper of harp & music box shimmer on D6 - E6 - F#6 - A6
            harp_ripple(bar, 0.5, [n("D5"), n("F#5"), n("A5"), n("E6"), n("F#6")], 0.28, vel=54)
            trk_mbox.note(b2t(bar, 2.0), int(4.0 * TPQ), CH_MBOX, n("F#6"), 54)
            trk_mbox.note(b2t(bar, 2.6), int(3.5 * TPQ), CH_MBOX, n("A6"), 48)

    # Tender Piano Outro melody (bars 64-71: intimate warm echo of A-theme)
    play_melody(trk_piano, CH_PIANO, 64, THEME_A_PART1, vel_scale=0.92)
    # Final whispered Music Box Gihansa Motif (bars 72-74)
    OUTRO_WHISPER = [
        (0, 0.0, "F#6", 1.2, 58), (0, 1.2, "A6", 0.8, 60), (0, 2.0, "B6", 1.0, 58), (0, 3.0, "A6", 1.0, 54),
        (1, 0.0, "F#6", 1.5, 56), (1, 1.5, "E6", 0.5, 52), (1, 2.0, "D6", 2.0, 54),
        (2, 0.0, "B5", 1.5, 54), (2, 1.5, "A5", 0.5, 50), (2, 2.0, "F#5", 1.5, 52), (2, 3.5, "E5", 0.5, 48),
    ]
    play_melody(trk_mbox, CH_MBOX, 72, OUTRO_WHISPER, vel_scale=0.96)
    play_melody(trk_piano, CH_PIANO, 72, [
        (0, 0.0, "F#5", 2.0, 62), (0, 2.0, "A5", 2.0, 60),
        (1, 0.0, "F#5", 2.0, 58), (1, 2.0, "D5", 2.0, 55),
        (2, 0.0, "G5", 2.0, 56), (2, 2.0, "F#5", 1.5, 54), (2, 3.5, "E5", 0.5, 50),
    ], vel_scale=0.96)

    # Calculate exact movement timestamps for synced website chapters
    movements = [
        {
            "id": "movement-1",
            "roman": "I",
            "title": "First Light & Music Box",
            "start": round(bar_to_seconds(0), 2),
            "end": round(bar_to_seconds(16), 2),
            "key": "D Major · 68 BPM",
            "instruments": "Delicate Piano, Vintage Music Box, Celesta, Soft Ambient Pad",
            "caption": "Like the quiet second you first realize someone has gently changed your entire world."
        },
        {
            "id": "movement-2",
            "roman": "II",
            "title": "Whispering Guitar",
            "start": round(bar_to_seconds(16), 2),
            "end": round(bar_to_seconds(32), 2),
            "key": "D Major · 72 BPM",
            "instruments": "Acoustic Nylon Guitar Fingerpicking, Piano, Solo Cello",
            "caption": "Warm afternoon light, unhurried conversations, and the soft laughter that stays with you."
        },
        {
            "id": "movement-3",
            "roman": "III",
            "title": "Butterflies & Memories",
            "start": round(bar_to_seconds(32), 2),
            "end": round(bar_to_seconds(48), 2),
            "key": "D Major → B7 Lift · 73 BPM",
            "instruments": "Orchestral Strings, Solo Violin, Harp Ripples, Delicate Shimmer",
            "caption": "Sweet nostalgia, fluttering butterflies, and every unspoken moment you wish could last forever."
        },
        {
            "id": "movement-4",
            "roman": "IV",
            "title": "A Dream Called Gihansa",
            "start": round(bar_to_seconds(48), 2),
            "end": round(bar_to_seconds(64), 2),
            "key": "E Major · 75 BPM",
            "instruments": "Full Cinematic Orchestra, Octave Piano, Sweeping Strings, Harp & Celesta",
            "caption": "A breathtaking swell of pure admiration — a love story told entirely without words."
        },
        {
            "id": "movement-5",
            "roman": "V",
            "title": "Tender Piano Outro",
            "start": round(bar_to_seconds(64), 2),
            "end": round(bar_to_seconds(77.5), 2),
            "key": "D Major · Ritardando",
            "instruments": "Intimate Solo Piano, Whispered Music Box Echo, Harp",
            "caption": "Peaceful starlight, lingering warmth, and a quiet promise kept close to the heart."
        },
    ]

    stems = {
        "piano_keys": [meta, trk_piano, trk_mbox, trk_celesta, trk_harp],
        "guitar":     [meta, trk_guitar],
        "orchestra":  [meta, trk_strings, trk_slowstr, trk_cello, trk_violin, trk_pad],
        "percussion": [meta, trk_perc],
    }
    all_tracks = [
        meta, trk_piano, trk_mbox, trk_celesta, trk_harp,
        trk_guitar, trk_strings, trk_slowstr, trk_cello, trk_violin,
        trk_pad, trk_perc,
    ]
    return stems, all_tracks, movements


# ---------------------------------------------------------------------------
# Studio Mastering DSP (Lush Concert-Hall Reverb, Warm EQ, Mid/Side, Limiter)
# ---------------------------------------------------------------------------
def read_wav_stereo(path: str) -> np.ndarray:
    with wave.open(path, "rb") as wf:
        nch = wf.getnchannels()
        nframes = wf.getnframes()
        raw = wf.readframes(nframes)
        data = np.frombuffer(raw, dtype=np.int16).astype(np.float64) / 32768.0
        if nch == 2:
            data = data.reshape(-1, 2)
        else:
            data = np.column_stack([data, data])
    return data


def write_wav_stereo(path: str, audio: np.ndarray):
    clipped = np.clip(audio, -0.999, 0.999)
    pcm = (clipped * 32767.0).astype(np.int16)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())


def make_concert_hall_ir(rt60: float = 2.6, predelay_ms: float = 24.0) -> np.ndarray:
    """Generate a smooth, warm, non-metallic stereo concert-hall impulse response."""
    length = int(SR * (rt60 + 0.6))
    t = np.arange(length) / SR
    ir = np.zeros((length, 2), dtype=np.float64)

    # Smooth early reflections (rich warm wooden hall)
    early_taps = [
        (0.011, 0.34, 0.16), (0.017, 0.18, 0.32), (0.023, 0.25, 0.21),
        (0.031, 0.17, 0.26), (0.041, 0.20, 0.15), (0.053, 0.14, 0.19),
    ]
    for dt, gl, gr in early_taps:
        idx = int(dt * SR)
        if idx < length:
            ir[idx, 0] += gl
            ir[idx, 1] += gr

    # Decorrelated lush velvet-like diffuse tail
    predelay = int((predelay_ms / 1000.0) * SR)
    tail_len = length - predelay
    t_tail = np.arange(tail_len) / SR
    decay = np.exp(-6.907755 * t_tail / rt60)
    # Soft fade-in on diffuse tail to avoid harshness
    fade_in = np.minimum(1.0, t_tail / 0.045)
    env = decay * fade_in

    noise_l = np.random.randn(tail_len) * env
    noise_r = np.random.randn(tail_len) * env

    # Warm high-frequency damping (concert hall air absorption)
    b_lp, a_lp = signal.butter(2, 4200.0 / (SR * 0.5), btype="low")
    b_hp, a_hp = signal.butter(2, 110.0 / (SR * 0.5), btype="high")
    tail_l = signal.lfilter(b_hp, a_hp, signal.lfilter(b_lp, a_lp, noise_l))
    tail_r = signal.lfilter(b_hp, a_hp, signal.lfilter(b_lp, a_lp, noise_r))

    ir[predelay:, 0] += tail_l * 0.22
    ir[predelay:, 1] += tail_r * 0.22

    # Normalize IR energy
    energy = np.sqrt(np.mean(ir ** 2) * length) + 1e-12
    ir /= energy
    return ir


def convolve_stereo(audio: np.ndarray, ir: np.ndarray, wet: float = 0.28) -> np.ndarray:
    l_wet = signal.fftconvolve(audio[:, 0], ir[:, 0], mode="full")[:len(audio)]
    r_wet = signal.fftconvolve(audio[:, 1], ir[:, 1], mode="full")[:len(audio)]
    out = np.empty_like(audio)
    out[:, 0] = audio[:, 0] * (1.0 - wet * 0.35) + l_wet * wet
    out[:, 1] = audio[:, 1] * (1.0 - wet * 0.35) + r_wet * wet
    return out


def biquad_shelf(audio: np.ndarray, freq: float, gain_db: float, kind: str = "high") -> np.ndarray:
    A = 10.0 ** (gain_db / 40.0)
    w0 = 2.0 * math.pi * freq / SR
    cos_w0 = math.cos(w0)
    sin_w0 = math.sin(w0)
    alpha = sin_w0 / 2.0 * math.sqrt(2.0)
    two_sqrt_A_alpha = 2.0 * math.sqrt(A) * alpha
    if kind == "low":
        b0 = A * ((A + 1) - (A - 1) * cos_w0 + two_sqrt_A_alpha)
        b1 = 2 * A * ((A - 1) - (A + 1) * cos_w0)
        b2 = A * ((A + 1) - (A - 1) * cos_w0 - two_sqrt_A_alpha)
        a0 = (A + 1) + (A - 1) * cos_w0 + two_sqrt_A_alpha
        a1 = -2 * ((A - 1) + (A + 1) * cos_w0)
        a2 = (A + 1) + (A - 1) * cos_w0 - two_sqrt_A_alpha
    else:
        b0 = A * ((A + 1) + (A - 1) * cos_w0 + two_sqrt_A_alpha)
        b1 = -2 * A * ((A - 1) + (A + 1) * cos_w0)
        b2 = A * ((A + 1) + (A - 1) * cos_w0 - two_sqrt_A_alpha)
        a0 = (A + 1) - (A - 1) * cos_w0 + two_sqrt_A_alpha
        a1 = 2 * ((A - 1) - (A + 1) * cos_w0)
        a2 = (A + 1) - (A - 1) * cos_w0 - two_sqrt_A_alpha
    b = np.array([b0, b1, b2]) / a0
    a = np.array([1.0, a1 / a0, a2 / a0])
    out = np.empty_like(audio)
    out[:, 0] = signal.lfilter(b, a, audio[:, 0])
    out[:, 1] = signal.lfilter(b, a, audio[:, 1])
    return out


def mid_side_width(audio: np.ndarray, width: float = 1.18) -> np.ndarray:
    mid = 0.5 * (audio[:, 0] + audio[:, 1])
    side = 0.5 * (audio[:, 0] - audio[:, 1]) * width
    return np.column_stack([mid + side, mid - side])


def render_stem(mid_path: str, wav_path: str, gain: float = 0.55):
    cmd = [
        "fluidsynth", "-ni", "-q",
        "-F", wav_path,
        "-r", str(SR),
        "-g", str(gain),
        "-R", "0",  # We apply our own lush stereo concert-hall convolution reverb!
        "-C", "1",
        SOUNDFONT, mid_path,
    ]
    subprocess.run(cmd, check=True)


def main():
    os.makedirs(AUDIO_DIR, exist_ok=True)
    os.makedirs(BUILD_DIR, exist_ok=True)

    print("1/5 Composing expressive multi-track score: 'A Dream Called Gihansa'...")
    stems, all_tracks, movements = build_composition()

    full_mid = os.path.join(AUDIO_DIR, "a-dream-called-gihansa.mid")
    write_midi_file(full_mid, all_tracks)

    print("2/5 Rendering high-resolution instrument stems via FluidSynth + FluidR3_GM...")
    stem_audio = {}
    for name, tracks in stems.items():
        mpath = os.path.join(BUILD_DIR, f"{name}.mid")
        wpath = os.path.join(BUILD_DIR, f"{name}.wav")
        write_midi_file(mpath, tracks)
        render_stem(mpath, wpath, gain=0.50)
        stem_audio[name] = read_wav_stereo(wpath)

    # Pad all stems to uniform length + 4.5s lush reverb tail
    max_len = max(len(a) for a in stem_audio.values()) + int(4.5 * SR)
    for name in stem_audio:
        a = stem_audio[name]
        if len(a) < max_len:
            pad = np.zeros((max_len - len(a), 2), dtype=np.float64)
            stem_audio[name] = np.vstack([a, pad])

    print("3/5 Sculpting concert-hall acoustics, warmth & stereo depth...")
    hall_warm = make_concert_hall_ir(rt60=2.7, predelay_ms=22.0)
    hall_lush = make_concert_hall_ir(rt60=3.4, predelay_ms=30.0)

    # Treat each stem tailored to its cinematic role
    piano = convolve_stereo(stem_audio["piano_keys"], hall_warm, wet=0.32)
    piano = biquad_shelf(piano, 220.0, +1.2, "low")
    piano = biquad_shelf(piano, 8500.0, +1.4, "high")

    guitar = convolve_stereo(stem_audio["guitar"], hall_warm, wet=0.22)
    guitar = biquad_shelf(guitar, 260.0, +1.5, "low")
    guitar = mid_side_width(guitar, 1.12)

    orch = convolve_stereo(stem_audio["orchestra"], hall_lush, wet=0.40)
    orch = biquad_shelf(orch, 180.0, +1.8, "low")
    orch = biquad_shelf(orch, 7500.0, +1.8, "high")
    orch = mid_side_width(orch, 1.24)

    perc = convolve_stereo(stem_audio["percussion"], hall_warm, wet=0.26)

    # Balanced cinematic stem mix (rich orchestra bloom in Movements III-IV)
    mix = piano * 1.08 + guitar * 0.84 + orch * 0.96 + perc * 0.68

    # Master bus polish: clean sub-30Hz rumble, subtle analog warmth, transparent limiting
    b_sub, a_sub = signal.butter(2, 28.0 / (SR * 0.5), btype="high")
    mix[:, 0] = signal.lfilter(b_sub, a_sub, mix[:, 0])
    mix[:, 1] = signal.lfilter(b_sub, a_sub, mix[:, 1])

    # Preserve authentic cinematic dynamic arc with gentle slow optical mastering glue
    # (lifts intimate intro/outro for phone & laptop speakers while keeping a ~10-11 dB climax swell)
    mono_sq = np.mean(mix ** 2, axis=1)
    # Smooth RMS detector (~0.9s window)
    win = int(0.9 * SR)
    kernel = np.ones(win, dtype=np.float64) / win
    rms_env = np.sqrt(signal.fftconvolve(mono_sq, kernel, mode="same") + 1e-12)
    rms_db = 20.0 * np.log10(rms_env + 1e-12)

    # Gentle 2.4:1 compression above -34 dBFS with smooth knee
    thresh_db = -34.0
    ratio = 2.4
    over_db = np.maximum(0.0, rms_db - thresh_db)
    gain_red_db = over_db * (1.0 - 1.0 / ratio)
    # Smooth gain curve slightly more so there's zero pumping
    smooth_win = int(0.6 * SR)
    gain_red_db = signal.fftconvolve(gain_red_db, np.ones(smooth_win) / smooth_win, mode="same")
    gain_lin = 10.0 ** (-gain_red_db / 20.0)
    mix = mix * gain_lin[:, None]

    # Normalize cleanly to -1.1 dBFS ceiling with very gentle tape warmth
    peak = np.max(np.abs(mix)) + 1e-12
    mix = mix / peak * 0.90
    mix = np.tanh(mix * 1.06) / math.tanh(1.06) * 0.88

    # Clean gentle fade-in (120ms) and silky fade-out (2.8s at end)
    fi = int(0.12 * SR)
    mix[:fi] *= np.linspace(0.0, 1.0, fi)[:, None]

    # Trim trailing near-silence past -60 dBFS while preserving natural concert-hall decay
    env_mono = np.max(np.abs(mix), axis=1)
    nonzero = np.where(env_mono > 0.001)[0]
    if len(nonzero) > 0:
        end_idx = min(len(mix), int(nonzero[-1]) + int(1.8 * SR))
        mix = mix[:end_idx]
    fo = min(len(mix) // 4, int(2.8 * SR))
    mix[-fo:] *= (np.linspace(1.0, 0.0, fo) ** 1.6)[:, None]

    total_sec = round(len(mix) / SR, 2)
    movements[-1]["end"] = total_sec

    public_audio_dir = os.path.join(ROOT_DIR, "public", "audio")
    os.makedirs(public_audio_dir, exist_ok=True)
    master_wav = os.path.join(BUILD_DIR, "a-dream-called-gihansa-master.wav")
    master_mp3 = os.path.join(public_audio_dir, "background-music.mp3")
    write_wav_stereo(master_wav, mix)

    print("4/5 Encoding 320 kbps studio MP3 with ID3 metadata (preserving natural dynamics)...")
    subprocess.run([
        "ffmpeg", "-y", "-loglevel", "error",
        "-i", master_wav,
        "-codec:a", "libmp3lame", "-b:a", "320k",
        "-metadata", "title=A Dream Called Gihansa",
        "-metadata", "artist=Dedicated to Gihansa",
        "-metadata", "album=A Dream Called Gihansa",
        "-metadata", "genre=Cinematic Romantic Instrumental",
        "-metadata", "comment=Instrumental only — piano, music box, acoustic guitar, orchestral strings & warm pads.",
        master_mp3,
    ], check=True)

    # Export exact movement metadata for the website player
    meta_json_path = os.path.join(AUDIO_DIR, "movements.json")
    with open(meta_json_path, "w", encoding="utf-8") as f:
        json.dump({
            "title": "A Dream Called Gihansa",
            "duration": total_sec,
            "movements": movements,
        }, f, indent=2)

    # Cleanup intermediate build WAV/MID stems
    for fn in os.listdir(BUILD_DIR):
        os.remove(os.path.join(BUILD_DIR, fn))
    os.rmdir(BUILD_DIR)

    print(f"5/5 Done! Mastered MP3 ({total_sec:.1f}s) -> {master_mp3}")
    for m in movements:
        print(f"    {m['roman']}. {m['title']} ({m['start']}s - {m['end']}s)")


if __name__ == "__main__":
    main()
