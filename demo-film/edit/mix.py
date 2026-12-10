"""
The soundtrack: an original score for piano and a small string section (solo violin, a violin/viola pad and
cello), synthesised from scratch (no samples, no downloads), the narration placed exactly where the timeline
says, soft interface sounds, and the music ducked under the voice.

Piano model: per note, inharmonic partials (stiff-string stretch), two slightly detuned strings per partial
(warm beating), two-stage decay (prompt sound + aftersound), hammer onset; notes are cached per pitch and
velocity (a small LRU cache, so memory stays bounded).

Bowed-string model (see `bowed`): a band-limited sawtooth (the Helmholtz motion of a bowed string) built
additively, with a bow-position comb (every ~9th harmonic weak), brightness that follows the bow pressure
(louder = more upper harmonics), vibrato around 5.5 Hz that fades in after the attack, slow pitch drift, a
breath of bow noise, and a fixed body filter (formant peaks, e.g. ~280 Hz, 2.5 kHz and 3.5 kHz for the
violin) followed by a gentle low-pass so it stays warm rather than buzzy. Because the body resonances are
fixed while the pitch moves, vibrato also moves the harmonics across the resonances, which is a large part
of what makes a violin sound like one. Section parts (pads) use several detuned players per note.

A synthetic hall reverb (stereo, frequency-dependent decay) glues it together; strings get an extra send.

  python demo-film/edit/mix.py                       # the real film
  python demo-film/edit/mix.py --timeline t.json --music-only --out a.wav --music-out b.wav --previews
"""
import argparse, json, os, math, time
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")   # per-thread BLAS buffers would commit ~0.7 GB we never use
from collections import OrderedDict
from types import SimpleNamespace
import numpy as np
import soundfile as sf
from scipy.signal import oaconvolve, butter, sosfilt, resample_poly

HERE = os.path.dirname(os.path.abspath(__file__))
FILM = os.path.dirname(HERE)
PUBLIC = os.path.join(FILM, "studio", "public")
SR = 48000
rng = np.random.default_rng(7)          # piano and humanisation
srng = np.random.default_rng(11)        # strings

def midi_hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)

# ================================================================================================ mixing bus
class Bus:
    """Stereo dry bus plus a mono reverb send. Constant-power pan; keeps energy per instrument for the report."""
    def __init__(self, n):
        self.n = n
        self.dry = np.zeros((2, n), np.float32)
        self.send = np.zeros(n, np.float32)
        self.energy = {}

    def add(self, at, mono, pan=0.0, send=0.0, tag="piano"):
        i = int(round(at * SR))
        if i >= self.n or i + len(mono) <= 0:
            return
        if i < 0:
            mono, i = mono[-i:], 0
        seg = mono[: self.n - i]
        a = (float(np.clip(pan, -1, 1)) + 1) * math.pi / 4
        self.dry[0, i:i + len(seg)] += seg * math.cos(a)
        self.dry[1, i:i + len(seg)] += seg * math.sin(a)
        if send:
            self.send[i:i + len(seg)] += seg * send
        self.energy[tag] = self.energy.get(tag, 0.0) + float(np.dot(seg, seg))

BUS = None   # set in main()

# ================================================================================================ piano
NOTE_LEN = 7.5
CACHE_MAX = 160                          # ~1.4 MB per note: bounded at about 230 MB, freed before the reverb
cache = OrderedDict()

def piano_note(m, vel):
    """Mono note, NOTE_LEN seconds, velocity bucket 0..1"""
    key = (m, round(vel * 8) / 8)
    if key in cache:
        cache.move_to_end(key)
        return cache[key]
    v = key[1]
    f0 = midi_hz(m)
    n = int(NOTE_LEN * SR)
    t = np.arange(n) / SR                             # float64 for the phase; the rest in float32
    t32 = t.astype(np.float32)
    out = np.zeros(n, np.float32)
    B = 0.00035 * (1 + max(0, m - 60) / 30)          # inharmonicity grows up the keyboard
    t60 = np.interp(m, [21, 48, 72, 96, 108], [9.0, 6.5, 3.6, 1.6, 0.9])
    bright = 0.55 + 0.6 * v                           # harder hits excite higher partials
    for k in range(1, 16):
        fk = k * f0 * math.sqrt(1 + B * k * k)
        if fk > SR * 0.45:
            break
        amp = (1 / k ** (1.35 - 0.45 * bright)) * (0.92 if k % 2 == 0 else 1.0)
        if k == 1:
            amp *= 0.85
        tau_fast = (t60 / 6.9) * 0.18 / (1 + 0.35 * k)
        tau_slow = (t60 / 6.9) / (1 + 0.11 * k * k ** 0.5)
        env = (0.55 * amp) * np.exp(t32 * np.float32(-1 / tau_fast)) + (0.45 * amp) * np.exp(t32 * np.float32(-1 / tau_slow))
        for detune in (-0.9, 0.7):                    # two strings, cents apart
            ph = rng.uniform(0, 1)
            cyc = np.mod(t * (fk * 2 ** (detune / 1200)) + ph, 1.0).astype(np.float32)
            out += env * np.sin(cyc * np.float32(2 * np.pi))
    # hammer onset and a little felt thump
    att = int(0.004 * SR)
    out[:att] *= 0.5 - 0.5 * np.cos(np.linspace(0, np.pi, att))
    thump_n = int(0.03 * SR)
    thump = rng.standard_normal(thump_n) * np.exp(-np.arange(thump_n) / (0.006 * SR))
    sos = butter(2, min(0.45, (f0 * 3) / (SR / 2)), output="sos")
    out[:thump_n] += sosfilt(sos, thump) * 0.08 * v
    tail = int(0.6 * SR)                              # low notes still ring at NOTE_LEN: fade, never cut
    out[-tail:] *= 0.5 + 0.5 * np.cos(np.linspace(0, np.pi, tail))
    out *= (0.25 + 0.75 * v) / (np.abs(out).max() + 1e-9)
    cache[key] = out.astype(np.float32)
    if len(cache) > CACHE_MAX:
        cache.popitem(last=False)
    return cache[key]

def play(at, m, vel, length=None, gain=1.0):
    """Places a note; `length` = time until the damper falls (release 0.35 s)"""
    if at >= BUS.n / SR:
        return
    vel = float(np.clip(vel * rng.uniform(0.93, 1.07), 0.05, 1))
    at += rng.uniform(-0.012, 0.012)
    note = piano_note(m, vel)
    if length is not None and int(length * SR) < len(note):
        note = note.copy()
        cut = int(length * SR)
        rel = int(0.35 * SR)
        end = min(len(note), cut + rel)
        note[cut:end] *= np.linspace(1, 0, end - cut) ** 2
        note = note[:end]
    pan = np.clip((m - 60) / 40, -0.6, 0.6)          # low notes left, high notes right
    BUS.add(at, note * gain if gain != 1.0 else note, pan, 0.0, "piano")

def roll(at, notes, vel, length, spread=0.09, rise=0.03):
    """A rolled (spread) chord, bottom to top"""
    for j, m in enumerate(notes):
        play(at + j * spread, m, vel + rise * j, length=length)

# ================================================================================================ strings
def peaking(f, q, gain_db):
    """RBJ peaking-EQ biquad as one SOS row"""
    A = 10 ** (gain_db / 40)
    w0 = 2 * math.pi * f / SR
    al = math.sin(w0) / (2 * q)
    b = [1 + al * A, -2 * math.cos(w0), 1 - al * A]
    a = [1 + al / A, -2 * math.cos(w0), 1 - al / A]
    return np.array([[b[0] / a[0], b[1] / a[0], b[2] / a[0], 1.0, a[1] / a[0], a[2] / a[0]]])

def body(hp, peaks, lp):
    """Instrument body: high-pass below the range, formant peaks, warm low-pass"""
    rows = [butter(2, hp / (SR / 2), btype="high", output="sos")]
    rows += [peaking(f, q, g) for f, q, g in peaks]
    rows.append(butter(2, lp / (SR / 2), output="sos"))
    return np.vstack(rows)

# vib_rate Hz, vib_cents depth, drift cents, fc = (soft, loud) brightness corner Hz, kmax harmonics, noise level
VIOLIN = SimpleNamespace(name="violin", vib_rate=5.5, vib_cents=24, drift=2.5, fc=(2400, 6000), kmax=40, noise=0.010,
                         fund=0.75, sos=body(190, [(280, 1.3, 3), (1300, 1.0, -1), (2500, 2.0, 7), (3500, 2.5, 6)], 8000))
VIOLINS = SimpleNamespace(name="violins", vib_rate=5.6, vib_cents=14, drift=3.0, fc=(1600, 3800), kmax=24, noise=0.006,
                          fund=0.85, sos=body(190, [(280, 1.3, 3), (1300, 1.0, -1.5), (2500, 2.5, 4), (3500, 3.0, 3)], 5600))
VIOLA = SimpleNamespace(name="viola", vib_rate=5.2, vib_cents=14, drift=3.0, fc=(1200, 3000), kmax=24, noise=0.006,
                        fund=0.9, sos=body(120, [(230, 1.2, 4), (1100, 1.0, -1.5), (1900, 2.0, 3), (3000, 2.5, 2)], 4800))
CELLO = SimpleNamespace(name="cello", vib_rate=5.0, vib_cents=15, drift=2.5, fc=(700, 2000), kmax=40, noise=0.006,
                        fund=1.0, sos=body(55, [(110, 1.0, 4), (300, 1.4, 2), (800, 1.2, -2), (2000, 2.0, 2)], 3600))
_NOISE_SOS = butter(2, [1500 / (SR / 2), 6000 / (SR / 2)], btype="band", output="sos")
STRING_GAIN = 0.16                          # strings against the piano (tuned by the energy report)

def wobble(n, rate_hz, rs):
    """Slow random wobble, about unit amplitude: random points a few times a second, interpolated"""
    pts = int(n / SR * rate_hz) + 3
    return np.interp(np.arange(n), np.linspace(0, n, pts), rs.standard_normal(pts)).astype(np.float32)

def bowed(pitch, amp, vib, spec, rs):
    """One bowed-string player. pitch: MIDI per sample (glides allowed), amp: bow envelope (0..1, also drives
    brightness), vib: vibrato depth 0..1 per sample. Returns the mono signal after the body filter."""
    n = len(amp)
    rate = spec.vib_rate * rs.uniform(0.95, 1.05) * (1 + 0.04 * wobble(n, 1.2, rs))
    vph = np.cumsum(rate, dtype=np.float64) * (2 * np.pi / SR) + rs.uniform(0, 2 * np.pi)
    cents = spec.vib_cents * vib * np.sin(vph) + spec.drift * wobble(n, 1.5, rs)
    f = 440.0 * 2 ** ((pitch - 69 + cents / 100) / 12)
    theta = np.mod(np.cumsum(f, dtype=np.float64) * (2 * np.pi / SR), 2 * np.pi).astype(np.float32)
    f32 = f.astype(np.float32)
    bright = np.clip(amp, 0, 1).astype(np.float32)
    q = np.exp(-f32 / (spec.fc[0] + (spec.fc[1] - spec.fc[0]) * bright))      # per-harmonic rolloff
    K = int(max(1, min(spec.kmax, 0.42 * SR / f.max())))                     # stays well below Nyquist
    beta = rs.uniform(0.10, 0.125)                                           # bow position on the string
    # sin(k*theta) by the Chebyshev recurrence: one multiply-add per harmonic instead of a sin()
    s_prev = np.zeros(n, np.float32)
    s_cur = np.sin(theta)
    c2 = 2 * np.cos(theta)
    w = q.copy()
    acc = s_cur * w * spec.fund                                              # body radiates the fundamental weakly
    norm = w * w * spec.fund ** 2
    tmp = np.empty(n, np.float32)
    wk = np.empty(n, np.float32)
    for k in range(2, K + 1):
        np.multiply(c2, s_cur, out=tmp)
        tmp -= s_prev
        s_prev, s_cur, tmp = s_cur, tmp, s_prev
        w *= q
        comb = 1.0 if k < 0.5 / beta else 0.3 + 0.7 * abs(math.sin(math.pi * k * beta))   # notches near k = 1/beta
        np.multiply(w, comb / k, out=wk)
        np.multiply(s_cur, wk, out=tmp)
        acc += tmp
        np.multiply(wk, wk, out=tmp)
        norm += tmp
    acc /= np.sqrt(0.5 * norm) + 1e-6                                        # unit RMS whatever the brightness
    acc *= amp
    noise = sosfilt(_NOISE_SOS, rs.standard_normal(n)).astype(np.float32)
    acc += noise * (np.clip(amp, 0, 1) ** 1.5) * (spec.noise * 6)
    acc = np.concatenate([acc, np.zeros(int(0.08 * SR), np.float32)])     # room for the body filter to ring out
    return sosfilt(spec.sos, acc).astype(np.float32)

def ramp_up(x):
    """0..1 -> raised-cosine 0..1 (no corners, so no clicks)"""
    return np.sin(np.clip(x, 0, 1) * np.pi / 2) ** 2

PAN = {"violin": -0.15, "violins": -0.45, "viola": 0.25, "cello": 0.45}

def string_note(at, dur, m, vel, spec, attack=0.35, release=0.7, voices=1, detune=7.0, swell=0.12,
                vib_delay=0.25, send=0.5, gain=1.0, decay=0.0):
    """One sustained (or short, with a small attack) note; voices > 1 makes an ensemble of detuned players.
    swell: rise and fall inside the note; decay: a diminuendo over the note (0..1)."""
    n = int((dur + release) * SR)
    if n <= 0:
        return
    t = np.arange(n, dtype=np.float32) / SR
    attack = min(attack, max(0.01, dur * 0.8))
    x = np.clip(t / max(dur, 1e-3), 0, 1)
    env = ramp_up(t / attack) * (1 + swell * np.sin(np.pi * x)) * (1 - decay * x)
    env *= 1 - ramp_up((t - dur) / release)
    vib = ramp_up((t - vib_delay) / 0.5)                         # vibrato fades in after the bow attack
    for v in range(voices):
        cents = 0.0 if voices == 1 else detune * (2 * v / (voices - 1) - 1) + srng.uniform(-1.5, 1.5)
        scoop = -0.10 * np.exp(-t / 0.05)                         # fingers settle into the pitch
        y = bowed(m + cents / 100 + scoop, env * vel, vib * srng.uniform(0.7, 1.0), spec, srng)
        off = 0.0 if voices == 1 else srng.uniform(-0.035, 0.035)
        spread = 0.0 if voices == 1 else 0.18 * (2 * v / (voices - 1) - 1)
        BUS.add(at + off, y * (STRING_GAIN * gain / math.sqrt(voices)), PAN[spec.name] + spread, send, spec.name)

def violin_line(notes, spec=VIOLIN, attack=0.3, release=0.8, voices=1, detune=6.0, send=0.55, gain=1.0, shift=0):
    """A legato phrase on one bow arm: notes = [(at, dur, midi, vel)], contiguous. Short glides between
    notes, a small dip at each bow change, a swell inside each note and vibrato that blooms on every note."""
    if not notes:
        return
    t0 = notes[0][0]
    t1 = notes[-1][0] + notes[-1][1]
    n = int((t1 - t0 + release) * SR)
    t = np.arange(n, dtype=np.float32) / SR
    px, py, ax, ay = [], [], [], []
    vib = np.zeros(n, np.float32)
    dip = np.ones(n, np.float32)
    for i, (at, dur, m, v) in enumerate(notes):
        s = at - t0
        g = 0.035 if i else 0.0
        px += [s + g, s + dur - 0.035]
        py += [m + shift, m + shift]
        v *= 1 + 0.012 * (m - 76)                                   # higher notes sing out a little more
        ax += [s + 0.02, s + 0.55 * dur, s + dur - 0.02]
        ay += [v * 0.88, v, v * 0.95]
        a, b = int(s * SR), int((s + dur) * SR) if i < len(notes) - 1 else n
        local = t[a:b] - s
        vib[a:b] = 0.12 + 0.88 * ramp_up((local - 0.22) / 0.45)
        if i:
            dip *= 1 - 0.22 * np.exp(-(((t - s) / 0.03) ** 2))
    pitch = np.interp(t, px, py).astype(np.float32)
    amp = np.interp(t, ax, ay).astype(np.float32) * dip
    amp *= ramp_up(t / attack) * (1 - ramp_up((t - (t1 - t0)) / release))
    for v in range(voices):
        cents = 0.0 if voices == 1 else detune * (2 * v / (voices - 1) - 1) + srng.uniform(-1.5, 1.5)
        y = bowed(pitch + cents / 100, amp, vib, spec, srng)
        off = 0.0 if voices == 1 else srng.uniform(-0.03, 0.03)
        spread = 0.0 if voices == 1 else 0.2 * (2 * v / (voices - 1) - 1)
        BUS.add(t0 + off, y * (STRING_GAIN * gain / math.sqrt(voices)), PAN[spec.name] + spread, send, spec.name)

def string_chords(events, attack=0.6, release=1.2, gain=1.0):
    """A sustained part for the section: events = [(at, dur, [midi...], vel)]. Notes common to adjacent
    chords are tied (players hold them), the rest move. Register picks the player: cello / viola / violins."""
    active, done = {}, []
    for at, dur, notes, vel in events:
        for m in list(active):
            if m not in notes or abs(active[m][1] - at) > 0.05:
                done.append((m, *active.pop(m)))
        for m in notes:
            if m in active:
                active[m][1] = at + dur
            else:
                active[m] = [at, at + dur, vel]
    done += [(m, *v) for m, v in active.items()]
    for m, s, e, vel in done:
        spec, voices = (CELLO, 2) if m < 48 else (VIOLA, 2) if m < 62 else (VIOLINS, 3)
        string_note(s, e - s, m, vel, spec, attack=attack, release=release, voices=voices, swell=0.08, gain=gain)

def short_note(at, m, vel, spec, dur=0.22, voices=1):
    """Staccato-ish / spiccato bow stroke: quick attack, short release"""
    string_note(at, dur, m, vel, spec, attack=0.02, release=0.10, voices=voices, swell=0.0, vib_delay=0.5,
                send=0.35)

# ================================================================================================ score
BPM = 70
BEAT = 60 / BPM
BAR = 4 * BEAT
# Chords as MIDI numbers: (bass, voicing)
CH = {
    "D":    (38, [62, 66, 69, 73, 76]),   # Dmaj9
    "Bm":   (35, [62, 66, 69, 73, 74]),   # Bm9 (B D F# A C#)
    "G":    (31, [59, 62, 66, 69, 74]),   # Gmaj9 (G B D F# A)
    "A69":  (33, [61, 64, 69, 71, 76]),   # A6/9
    "D/F#": (42, [62, 66, 69, 74, 78]),   # D/F#
    "Em":   (40, [62, 66, 67, 71, 74]),   # Em9 (E G B D F#)
    "G7":   (31, [59, 62, 66, 71, 74]),   # Gmaj7
    "Asus": (33, [62, 64, 69, 71, 76]),   # Asus4 -> A
    "A":    (33, [61, 64, 69, 73, 76]),   # A
    "Em7":  (40, [62, 67, 71, 74, 79]),   # Em7
}
PROG_MAIN = [CH[k] for k in ("D", "Bm", "G", "A69", "D/F#", "Em", "G7", "Asus")]
PROG_B = [CH[k] for k in ("Bm", "G7", "D", "A", "Bm", "G", "Em7", "A")]      # relative-minor colour
PROG_DEV = [(35, [62, 66, 69, 73]), (31, [59, 62, 66, 69]), (38, [62, 66, 69, 73]), (33, [61, 64, 69, 73])]
DEV_PAD = [[54, 62], [55, 62], [57, 62], [57, 61]]                          # violas + violins, held low
MELODY = [76, 74, 73, 74, 71, 69, 71, 73]   # piano top line, one note per two bars

# The theme (violin), one list of (midi, beats) per bar of PROG_MAIN
THEME = [
    [(78, 2), (76, 1), (78, 1)],      # D      F#  E  F#
    [(74, 2), (71, 1), (73, 1)],      # Bm     D   B  C#
    [(83, 2), (81, 1), (79, 1)],      # G      B   A  G
    [(78, 2), (76, 2)],               # A6/9   F#  E
    [(81, 3), (78, 1)],               # D/F#   A   F#
    [(79, 2), (78, 1), (76, 1)],      # Em     G   F#  E
    [(74, 2), (76, 1), (78, 1)],      # G      D   E  F#
    [(76, 4)],                        # Asus   E (half cadence)
]
B_LINE = [[(78, 4)], [(79, 2), (78, 1), (74, 1)], [(81, 4)], [(76, 2), (73, 2)],
          [(74, 2), (78, 2)], [(83, 3), (81, 1)], [(79, 2), (76, 2)], [(73, 4)]]
DEV_LINES = [  # four bars each over Bm G D A
    [[(78, 4)], [(79, 2), (83, 2)], [(81, 3), (78, 1)], [(76, 4)]],
    [[(83, 2), (86, 2)], [(86, 2), (83, 2)], [(81, 2), (78, 2)], [(85, 4)]],
]
CLOSE_PROG = [CH["G"], CH["A"], (35, [62, 66, 69, 74, 78]), (31, [59, 62, 67, 71, 74]), CH["D/F#"], CH["Em7"], CH["A"]]
CLOSE_LINE = [[(83, 2), (86, 2)], [(85, 2), (88, 2)], [(90, 3), (88, 1)], [(86, 2), (83, 1), (86, 1)],
              [(93, 4)], [(91, 2), (90, 1), (88, 1)], [(88, 2), (85, 2)]]
# Main-section texture, one 8-bar cycle each: which bars the violin sings (it breathes in the others)
CYCLES = [("A", {0, 1, 4, 5}), ("A", {2, 3, 6, 7}), ("B", {0, 1, 2, 4, 5, 6}), ("A", set())]

def cello_root(bass):
    """The bass note folded into the cello's singing octave D2..C#3"""
    while bass < 38:
        bass += 12
    while bass >= 50:
        bass -= 12
    return bass

def pad_voicing(voicing):
    return sorted(voicing[:3])

def bar_notes(bar, t, bar_len, vel, end):
    """One bar of (midi, beats) -> [(at, dur, midi, vel)], clipped at `end`"""
    out, k = [], 0.0
    for m, beats in bar:
        at = t + k * bar_len / 4
        dur = beats * bar_len / 4
        if at >= end - 0.3:
            break
        out.append((at, min(dur, end - at), m, vel))
        k += beats
    return out

def breathe(notes, beats=0.35):
    """Shortens the last note of a phrase so the player breathes before the next one"""
    if notes:
        at, dur, m, v = notes[-1]
        notes[-1] = (at, max(0.3, dur - beats * BEAT), m, v)
    return notes

def lift(c, chord, inten):
    """A small lift on a chapter card: a string swell that crests on the cue, a low root and a piano chime"""
    bass, voicing = chord
    for m in (voicing[1] + 12, voicing[2] + 12):
        string_note(c - 1.5, 2.6, m, 0.36 * inten, VIOLINS, attack=1.5, release=2.2, voices=3, swell=0.0)
    string_note(c - 1.2, 3.0, cello_root(bass), 0.34 * inten, CELLO, attack=1.0, release=2.0, voices=2)
    play(c, bass, 0.34, length=3.5)
    roll(c + 0.25, [m + 12 for m in voicing[-3:]], 0.20, 2.5, spread=0.16, rise=0.0)

def section_intro(logo_at, end):
    """Intimate piano; harmony walks back from the logo so the bar before it is A, the logo D. A violin
    enters two bars before the logo and rises into it with the strings swelling; a bright ringing chord on it."""
    nb = max(0, int((logo_at - 0.4) / BAR))
    back = ["Asus", "G", "Bm", "D"]
    names = [back[(nb - 1 - i) % 4] for i in range(nb)]
    t0 = logo_at - nb * BAR
    tops = {"D": [(78, 2), (76, 2)], "Bm": [(74, 2), (73, 2)], "G": [(71, 2), (74, 2)], "Asus": [(73, 2), (76, 2)]}
    pads = []
    for i, name in enumerate(names):
        t = t0 + i * BAR
        x = i / max(1, nb)
        bass, voicing = CH[name]
        play(t, bass, 0.26 + 0.08 * x, length=BAR)
        roll(t + 0.05, voicing[:4], 0.18 + 0.08 * x, BAR, spread=0.12, rise=0.03)
        for k, (m, beats) in enumerate(tops[name]):
            play(t + k * 2 * BEAT + 0.3, m + 12, 0.20 + 0.06 * x, length=2 * BEAT * 1.4)
        if i >= nb - 3:
            pads.append((t, BAR, pad_voicing(voicing), 0.12 + 0.10 * x))
    string_chords(pads, attack=1.6, release=1.0)
    # violin: two bars rising into the logo, then holds the fifth over the logo chord
    v0 = logo_at - 2 * BAR
    line = [(v0, 2 * BEAT, 69, 0.30), (v0 + 2 * BEAT, 2 * BEAT, 74, 0.38),
            (v0 + 4 * BEAT, 3 * BEAT, 76, 0.48), (v0 + 7 * BEAT, BEAT, 78, 0.58), (logo_at, 4.5, 81, 0.66)]
    line = [n for n in line if n[0] >= 0.3]
    violin_line(line, attack=0.6, release=2.5)
    # the logo: strings swell to it, low D, a ringing Dmaj9 spread upward with a high sparkle
    for m, spec, vo in ((50, CELLO, 2), (38, CELLO, 2), (57, VIOLA, 2), (62, VIOLA, 2),
                        (66, VIOLINS, 3), (69, VIOLINS, 3), (74, VIOLINS, 3)):
        string_note(logo_at - 2.4, 3.6, m, 0.55, spec, attack=2.4, release=3.5, voices=vo, swell=0.0)
    play(logo_at - 0.05, 26, 0.55, length=6)
    play(logo_at - 0.05, 38, 0.5, length=6)
    for j, m in enumerate([62, 66, 69, 73, 76, 81, 86, 90]):
        play(logo_at + j * 0.07, m, 0.42 + 0.03 * j, length=6)
    # if the walkthrough is still a while away, a soft tail: Bm then G under the logo's ring
    t = logo_at + 2 * BAR
    for name in ("Bm", "G"):
        if t < end - 1.0:
            bass, voicing = CH[name]
            play(t, bass, 0.24, length=BAR)
            roll(t + 0.05, voicing[:4], 0.17, BAR, spread=0.14)
            t += BAR

def section_main(start, end, chapters):
    """Walkthrough: piano arpeggios, quiet pads, a violin counter-melody that breathes, a lift at each
    chapter. The bar grid restarts on every chapter cue so each lift lands on a downbeat; textures evolve
    over 8-bar cycles (theme fragments, a B section in the relative minor, a piano-only breath)."""
    bounds = [start] + [c for c in chapters if start + 4 < c < end - 2] + [end]
    span = max(1.0, end - start)
    cyc = 0
    pads, cello = [], []
    for si in range(len(bounds) - 1):
        seg0, seg1 = bounds[si], bounds[si + 1]
        t, pos, phrase = seg0, 0, []
        while t < seg1 - 0.2:
            x = (t - start) / span
            inten = 0.55 + 0.2 * x
            kind, sing = CYCLES[cyc % len(CYCLES)]
            prog, line = (PROG_B, B_LINE) if kind == "B" else (PROG_MAIN, THEME)
            bass, voicing = prog[pos]
            if t == seg0 and (si > 0 or seg0 in chapters):
                lift(seg0, (bass, voicing), inten)
            # piano: bass + fifth, eighth-note arpeggio
            play(t, bass, 0.30 * inten / 0.6, length=BAR)
            if t + 2 * BEAT < seg1:
                play(t + 2 * BEAT, bass + 7, 0.18, length=2 * BEAT)
            for k, idx in enumerate([0, 2, 1, 3, 2, 4, 3, 1]):
                at = t + k * BEAT / 2
                if at >= seg1:
                    break
                play(at, voicing[idx % len(voicing)], (0.16 + (0.05 if k % 4 == 0 else 0)) * inten / 0.6,
                     length=BEAT * 1.6)
            # strings: quiet pad every bar, cello from the second cycle on
            dur = min(BAR, seg1 - t)
            pads.append((t, dur, pad_voicing(voicing), 0.20 * inten))
            if cyc > 0:
                cello.append((t, dur, [cello_root(bass)], 0.24 * inten))
            # violin sings, or rests while the piano answers
            if pos in sing:
                phrase += bar_notes(line[pos], t, BAR, 0.46 + 0.2 * x, seg1)
            else:
                if phrase:
                    violin_line(breathe(phrase))
                    phrase = []
                if pos % 2 == 0 and kind == "A":
                    play(t + 0.02, MELODY[(pos // 2 + cyc) % len(MELODY)] + 12, 0.24, length=BAR * 1.8)
            t += BAR
            pos += 1
            if pos == 8:
                pos, cyc = 0, cyc + 1
        if phrase:
            violin_line(breathe(phrase))
        if pos:                         # a fresh cycle after each chapter
            cyc += 1
    string_chords(pads, attack=0.8, release=1.4)
    string_chords(cello, attack=0.6, release=1.2)

def section_dev(start, end, chapters):
    """Engineering: a confident pulse in B minor. Cello ostinato in 3+3+2 eighths, repeated piano eighths,
    staccato string chords join after four bars, a bold violin line after eight, a crescendo into the close."""
    t, bar = start, 0
    span = max(1.0, end - start)
    pads, phrase = [], []
    while t < end - 0.2:
        x = (t - start) / span
        inten = 0.68 + 0.27 * x
        bass, voicing = PROG_DEV[bar % 4]
        play(t, bass - 12 if bass > 30 else bass, 0.34 * inten / 0.7, length=BAR)
        r = cello_root(bass)
        for k, step in enumerate([0, 0, 7, 0, 12, 7, 0, 7]):
            at = t + k * BEAT / 2
            if at >= end:
                break
            accent = k in (0, 3, 6)
            play(at, bass + 12, (0.13 + (0.06 if accent else 0)) * inten / 0.7, length=BEAT / 2)
            if k % 2 == 0:
                play(at, voicing[(k // 2 + bar) % len(voicing)] + 12, 0.15 * inten / 0.7, length=BEAT * 1.2)
            short_note(at, r + step, (0.40 + (0.18 if accent else 0)) * inten, CELLO, dur=0.30)
            if bar >= 4 and accent:
                for m in (voicing[0] - 12 + 12 * (voicing[0] < 60), voicing[1], voicing[2] + 12):
                    short_note(at, m, 0.34 * inten, VIOLA if m < 62 else VIOLINS, dur=0.20, voices=2)
        pads.append((t, min(BAR, end - t), DEV_PAD[bar % 4], 0.16 * inten))
        if bar >= 8:
            block = (bar - 8) // 4
            lines = DEV_LINES[block % 2]
            phrase += bar_notes(lines[bar % 4], t, BAR, 0.55 + 0.25 * x, end)
            if bar % 4 == 3 or t + BAR >= end - 0.2:
                violin_line(breathe(phrase), shift=12 if block >= 2 and block % 2 == 0 else 0)
                phrase = []
        t += BAR
        bar += 1
    if phrase:
        violin_line(breathe(phrase))
    string_chords(pads, attack=0.6, release=1.0)
    for c in chapters:
        if start + 4 < c < end - 2:
            lift(c, PROG_DEV[int((c - start) / BAR) % 4], 0.8)
    # crescendo into the close: violins and violas swell on the A chord
    for m, spec in ((57, VIOLA), (64, VIOLINS), (69, VIOLINS), (73, VIOLINS)):
        string_note(end - 2 * BAR, 2 * BAR, m, 0.55, spec, attack=2 * BAR * 0.9, release=0.6,
                    voices=3 if spec is VIOLINS else 2, swell=0.0)

def section_close(start, end_card, total):
    """The climax: everything plays. Violin theme soars to A6 over the section, piano in broad arpeggios,
    cello singing the bass, then a long D major chord under the end card that rings to the end."""
    span = end_card - start
    nb = int(np.clip(round(span / BAR), 0, len(CLOSE_PROG)))
    if span < 1.5:
        nb = 0
    bl = span / nb if nb else BAR
    prog, line = CLOSE_PROG[len(CLOSE_PROG) - nb:], CLOSE_LINE[len(CLOSE_LINE) - nb:]
    phrase, pads, cello = [], [], []
    for i, ((bass, voicing), bar) in enumerate(zip(prog, line)):
        t = start + i * bl
        inten = 0.85 + 0.15 * i / max(1, nb - 1)
        play(t, bass, 0.55 * inten, length=bl)
        play(t, bass + 12, 0.45 * inten, length=bl)
        roll(t + 0.02, voicing, 0.32 * inten, bl * 1.1, spread=0.06, rise=0.02)
        arp = voicing + [m + 12 for m in voicing[1:4]]
        for k, idx in enumerate([0, 2, 4, 5, 6, 5, 3, 2]):
            play(t + k * bl / 8, arp[idx], (0.24 + (0.06 if k % 4 == 0 else 0)) * inten, length=bl / 4)
        pads.append((t, bl, sorted([voicing[0] - 5 if voicing[0] >= 62 else voicing[0], voicing[1], voicing[2],
                                    voicing[1] + 12, voicing[2] + 12]), 0.42 * inten))
        cello.append((t, bl, [cello_root(bass)], 0.55 * inten))
        phrase += bar_notes(bar, t, bl, 0.70 + 0.2 * i / max(1, nb - 1), end_card)
    # the final chord: the violin resolves to D6 and holds it, everything rings under the end card
    hold = max(2.0, total - end_card - 1.2)
    phrase.append((end_card, hold, 86, 0.70))
    violin_line(phrase, attack=0.4, release=1.0)
    if nb:
        line_low = [(at, d, m - 12, v * 0.8) for at, d, m, v in phrase]          # the section doubles it
        violin_line(line_low, spec=VIOLINS, voices=3, attack=0.4, release=1.0, gain=0.8)
    string_chords(pads, attack=0.5, release=1.0)
    string_chords(cello, attack=0.4, release=1.0)
    for m, spec, vo, vel in ((38, CELLO, 2, 0.6), (50, CELLO, 2, 0.5), (57, VIOLA, 2, 0.45), (62, VIOLA, 2, 0.45),
                             (66, VIOLINS, 3, 0.42), (69, VIOLINS, 3, 0.42), (74, VIOLINS, 3, 0.4)):
        string_note(end_card, hold, m, vel, spec, attack=0.5, release=1.0, voices=vo, swell=0.0, decay=0.5)
    for j, m in enumerate([26, 38, 50, 62, 66, 69, 73, 76, 81]):
        play(end_card + j * 0.09, m, 0.36 + 0.02 * j, length=hold + 0.5)

# ================================================================================================ effects
def hall_ir(seconds=3.4, seed=3):
    r = np.random.default_rng(seed)
    n = int(seconds * SR)
    t = np.arange(n) / SR
    chans = []
    for c in range(2):
        noise = r.standard_normal(n)
        lo = sosfilt(butter(2, 2500 / (SR / 2), output="sos"), noise)
        hi = noise - lo
        ir = lo * np.exp(-t / 0.66) + hi * np.exp(-t / 0.22)        # highs die faster
        ir[: int(0.022 * SR)] = 0                                   # pre-delay
        early = np.zeros(n)
        for d, g in ((0.011, 0.5), (0.019, 0.35), (0.027, 0.3), (0.041, 0.2)):
            early[int((d + 0.003 * c) * SR)] += g
        chans.append(((ir / np.abs(ir).max()) * 0.6 + early).astype(np.float32))
    return chans

def convolve_long(x, ir, out, extra=None, chunk=20 * SR):
    """Overlap-add convolution of (x + extra) in chunks (bounded memory); adds into `out`"""
    for a in range(0, len(x), chunk):
        seg = x[a:a + chunk] if extra is None else x[a:a + chunk] + extra[a:a + chunk]
        y = oaconvolve(seg, ir)
        e = min(len(out), a + len(y))
        out[a:e] += y[: e - a]

def sosfilt_inplace(sos, x, chunk=10 * SR):
    """sosfilt over a long float32 array, in chunks with carried state (float64 maths, bounded memory)"""
    zi = np.zeros((sos.shape[0], 2))
    for a in range(0, len(x), chunk):
        y, zi = sosfilt(sos, x[a:a + chunk], zi=zi)
        x[a:a + chunk] = y

def smooth_env(x, attack=0.12, release=0.55):
    a = math.exp(-1 / (attack * SR))
    r = math.exp(-1 / (release * SR))
    # run at a coarse rate for speed, then upsample
    step = 48
    xs = x[::step].astype(np.float32)
    ys = np.empty_like(xs)
    y = 0.0
    a2, r2 = a ** step, r ** step
    for k, v in enumerate(xs):
        y = (a2 * y + (1 - a2) * v) if v > y else (r2 * y + (1 - r2) * v)
        ys[k] = y
    return np.repeat(ys, step)[: len(x)]

def voice_chain(v):
    """Broadcast polish for the narrator: rumble out, a little less boxiness, a touch of presence, then gentle
    levelling so every line sits at the same loudness (no pumping: slow release, low ratio)"""
    sos = np.vstack([butter(2, 75 / (SR / 2), btype="high", output="sos"), peaking(260, 1.0, -1.5), peaking(3400, 0.9, 1.8), peaking(7500, 0.8, 1.2)])
    v = sosfilt(sos, v).astype(np.float32)
    step = 240                                                   # 5 ms blocks
    n = len(v) // step
    lvl = np.sqrt(np.mean(v[: n * step].reshape(n, step) ** 2, axis=1) + 1e-12)
    env = np.empty(n, dtype=np.float32)
    y, a, r = 0.0, math.exp(-step / (0.010 * SR)), math.exp(-step / (0.180 * SR))
    for k in range(n):
        y = a * y + (1 - a) * lvl[k] if lvl[k] > y else r * y + (1 - r) * lvl[k]
        env[k] = y
    thr, ratio = 10 ** (-24 / 20), 2.2
    gain = np.where(env > thr, (env / thr) ** (1 / ratio - 1), 1.0).astype(np.float32)
    g = np.interp(np.arange(len(v)), (np.arange(n) + 0.5) * step, gain).astype(np.float32)
    v *= g * 10 ** (2.5 / 20)                                    # make-up
    return v


def write_wav(path, stereo, subtype, scale=1.0):
    """Writes a (2, n) float32 array in blocks (no full-size transposed copy)"""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with sf.SoundFile(path, "w", SR, 2, subtype=subtype) as f:
        for a in range(0, stereo.shape[1], 10 * SR):
            f.write((stereo[:, a:a + 10 * SR].T * scale).astype(np.float32))

def memory_note():
    """Current / peak private memory of this process (Windows only; empty elsewhere)"""
    if os.name != "nt":
        return ""
    import ctypes, ctypes.wintypes as wt
    class PMC(ctypes.Structure):
        _fields_ = [("cb", wt.DWORD), ("faults", wt.DWORD)] + [(k, ctypes.c_size_t) for k in (
            "peak_ws", "ws", "qpp", "qp", "qpnp", "qnp", "private", "peak_private")]
    k32 = ctypes.WinDLL("kernel32")
    k32.GetCurrentProcess.restype = wt.HANDLE
    k32.K32GetProcessMemoryInfo.argtypes = [wt.HANDLE, ctypes.POINTER(PMC), wt.DWORD]
    p = PMC(cb=ctypes.sizeof(PMC))
    if not k32.K32GetProcessMemoryInfo(k32.GetCurrentProcess(), ctypes.byref(p), p.cb):
        return ""
    return f"   memory {p.private / 2**30:.2f} GiB (peak {p.peak_private / 2**30:.2f})"

# ================================================================================================ main
def main():
    global BUS
    ap = argparse.ArgumentParser()
    ap.add_argument("--timeline", default=os.path.join(FILM, "studio", "src", "timeline.json"))
    ap.add_argument("--music-only", action="store_true", help="skip the narration files (ducking still follows voiceAt/voiceDur)")
    ap.add_argument("--out", default=os.path.join(PUBLIC, "soundtrack.wav"))
    ap.add_argument("--music-out", default=os.path.join(FILM, ".state", "music-only.wav"))
    ap.add_argument("--previews", action="store_true", help="also write 60 s excerpts to .state/music-preview-*.wav")
    args = ap.parse_args()
    clock = time.time()
    lap = lambda what: print(f"  {what:<12} {time.time() - clock:6.1f} s{memory_note()}", flush=True)

    TL = json.load(open(args.timeline, encoding="utf-8"))
    FPS = TL["fps"]
    TOTAL = TL["seconds"] + 1.0
    N = int(TOTAL * SR)
    BUS = Bus(N)

    # ---- cues (sane fallbacks when a cue is missing)
    cues = TL["cues"]
    cue = lambda kind, default: next((c["at"] for c in cues if c["kind"] == kind), default)
    logo_at = cue("logo", min(20.0, TOTAL * 0.1))
    close_at = cue("close", max(TOTAL - 30, TOTAL * 0.85))
    dev_at = min(cue("dev", close_at), close_at)
    chapters = sorted(c["at"] for c in cues if c["kind"] == "chapter")
    end_item = next((it for it in TL["items"] if it["type"] == "end"), None)
    end_at = end_item["from"] / FPS if end_item else max(close_at, TOTAL - 5.5)
    end_at = float(np.clip(end_at, close_at, TOTAL - 2.0))
    first_chapter = next((c for c in chapters if c > logo_at + 2), logo_at + 8)
    first_chapter = min(first_chapter, dev_at)

    section_intro(logo_at, first_chapter)
    lap("intro")
    section_main(first_chapter, dev_at, chapters)
    lap("walkthrough")
    section_dev(dev_at, close_at, chapters)
    lap("dev")
    section_close(close_at, end_at, TOTAL)
    lap("close")
    energy = BUS.energy
    cache.clear()

    # ---- hall reverb (strings get an extra send), then tone
    hp = butter(2, 30 / (SR / 2), btype="high", output="sos")
    for c in range(2):
        sosfilt_inplace(hp, BUS.dry[c])
    ir = hall_ir()
    music = BUS.dry
    for c in range(2):                                         # one channel at a time: bounded memory
        wet = np.zeros(N, np.float32)
        convolve_long(music[c], ir[c], wet, extra=BUS.send)
        music[c] *= 0.78
        wet *= 0.30
        music[c] += wet
        del wet
    BUS.send = None
    lp = butter(1, 9000 / (SR / 2), output="sos")            # soften the very top
    for c in range(2):
        sosfilt_inplace(lp, music[c])
    rms = math.sqrt(sum(float(np.dot(music[c], music[c])) for c in range(2)) / (2 * N)) + 1e-9
    music *= 10 ** (-22 / 20) / rms                           # bed level before ducking
    lap("reverb")

    # ---- report the score's arc (before ducking) and optional previews
    def sec_rms(a, b):
        a, b = int(max(0, a) * SR), int(min(TOTAL, b) * SR)
        if b - a < SR:
            return float("nan")
        ss = sum(float(np.dot(music[c, a:b], music[c, a:b])) for c in range(2))
        return 20 * math.log10(math.sqrt(ss / (2 * (b - a))) + 1e-12)
    sections = [("intro", 0, logo_at), ("logo", logo_at, first_chapter), ("walkthrough", first_chapter, dev_at),
                ("dev", dev_at, close_at), ("close", close_at, end_at), ("end card", end_at, TOTAL)]
    print("  arc (dBFS, before ducking): " + ", ".join(f"{n} {sec_rms(a, b):.1f}" for n, a, b in sections))
    tot = sum(energy.values()) + 1e-12
    print("  energy share: " + ", ".join(f"{k} {100 * v / tot:.0f}%" for k, v in sorted(energy.items())))
    if args.previews:
        mid = chapters[len(chapters) // 2] if chapters else (first_chapter + dev_at) / 2
        for name, a in (("intro", 0.0), ("walkthrough", max(first_chapter, mid - 25)), ("dev", dev_at - 5),
                        ("close", max(0.0, TOTAL - 60))):
            seg = music[:, int(a * SR):int(min(TOTAL, a + 60) * SR)]
            pk = float(np.abs(seg).max()) + 1e-9
            write_wav(os.path.join(FILM, ".state", f"music-preview-{name}.wav"), seg, "PCM_24", 0.8 / pk)

    # ---- narration + duck
    voice = np.zeros(N, dtype=np.float32)
    active = np.zeros(N, dtype=bool)
    for it in TL["items"]:
        if it["type"] not in ("clip", "motion"):
            continue
        i = int(it["voiceAt"] / FPS * SR)
        if args.music_only:                                 # no audio: duck where the voice would be
            active[i:i + int(it.get("voiceDur", 0) / FPS * SR)] = True
            continue
        w, sr = sf.read(os.path.join(PUBLIC, "voice", f"{it['id']}.wav"), dtype="float32")
        if w.ndim > 1:
            w = w.mean(axis=1)
        if sr != SR:
            g = math.gcd(sr, SR)
            w = resample_poly(w, SR // g, sr // g).astype(np.float32)
        seg = w[: max(0, N - i)]
        voice[i:i + len(seg)] += seg
        active[i:i + len(seg)] = True
    if not args.music_only:
        voice = voice_chain(voice)
    duck = smooth_env(active)
    del active
    duck *= -(1 - 10 ** (-12.5 / 20))                           # -12.5 dB under the voice
    duck += 1
    music *= duck
    del duck
    lap("duck")

    # ---- interface sounds
    sfx = np.zeros(N, dtype=np.float32)
    def click(at, gain=0.05):
        n = int(0.03 * SR)
        t = np.arange(n) / SR
        s = (np.sin(2 * np.pi * 2400 * t) * np.exp(-t / 0.004) * 0.6 + rng.standard_normal(n) * np.exp(-t / 0.002) * 0.4)
        i = int(at * SR)
        if i + n < N:
            sfx[i:i + n] += s.astype(np.float32) * gain

    def whoosh(at, length=0.7, gain=0.05):
        n = int(length * SR)
        noise = rng.standard_normal(n)
        t = np.linspace(0, 1, n)
        out = np.zeros(n)
        for lo, hi in ((0, 0.5), (0.5, 1)):
            a, b = int(lo * n), int(hi * n)
            f = 300 + 2600 * (t[a:b].mean())
            out[a:b] = sosfilt(butter(2, [max(50, f * 0.6) / (SR / 2), min(0.95, f * 1.6 / (SR / 2))], btype="band", output="sos"), noise[a:b])
        out *= np.sin(np.pi * t) ** 2
        i = int(at * SR)
        if i + n < N:
            sfx[i:i + n] += (out / (np.abs(out).max() + 1e-9) * gain).astype(np.float32)

    for it in TL["items"]:
        if it["type"] == "clip":
            for m in it.get("marks", []):
                if m["kind"] == "click":
                    click(it["from"] / FPS + m["t"])
            if it.get("firstOfScene"):
                whoosh(it["from"] / FPS - 0.25, 0.6, 0.035)
        elif it["type"] == "title":
            whoosh(it["from"] / FPS - 0.3, 0.9, 0.05)

    # ---- master
    mpk = float(np.abs(music).max()) + 1e-9
    write_wav(args.music_out, music, "PCM_16", 0.8 / mpk)
    mix = music                                                  # in place from here on
    mix += voice
    mix += sfx
    del voice, sfx
    fade = int(3.0 * SR)
    mix[:, -fade:] *= (np.linspace(1, 0, fade) ** 2).astype(np.float32)
    peak = float(np.abs(mix).max())
    if peak > 0.95:
        mix *= 0.95 / peak
    write_wav(args.out, mix, "PCM_24")
    lap("written")
    print(f"soundtrack: {TOTAL / 60:.1f} min, peak {peak:.2f} -> {min(peak, 0.95):.2f}")

if __name__ == "__main__":
    main()
