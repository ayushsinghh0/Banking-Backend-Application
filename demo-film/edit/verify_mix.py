"""
Objective checks for the soundtrack (we cannot listen in CI): NaNs, clipping, loudness arc per section,
spectral centroid, click detection, and the violin model's vibrato and note edges.

  python demo-film/edit/verify_mix.py <music.wav> [--timeline studio/src/timeline.json] [--mix soundtrack.wav]
"""
import argparse, json, math, os, sys
import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt, hilbert, welch

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import mix  # noqa: E402  (instrument models; main() is not run on import)

SR = mix.SR

def db(x):
    return 20 * math.log10(max(x, 1e-12))

def sections(tl):
    cues = tl["cues"]
    cue = lambda k, d: next((c["at"] for c in cues if c["kind"] == k), d)
    total = tl["seconds"] + 1.0
    logo, dev, close = cue("logo", 20), cue("dev", total * 0.8), cue("close", total - 30)
    first = next((c["at"] for c in cues if c["kind"] == "chapter" and c["at"] > logo + 2), logo + 8)
    end = next((it["from"] / tl["fps"] for it in tl["items"] if it["type"] == "end"), total - 5.5)
    return [("intro", 0, logo), ("logo", logo, first), ("walkthrough", first, dev), ("dev", dev, close),
            ("close", close, end), ("end card", end, total)]

def voice_mask(tl, n):
    m = np.zeros(n, bool)
    for it in tl["items"]:
        if it["type"] in ("clip", "motion"):
            a = int(it["voiceAt"] / tl["fps"] * SR)
            m[a:a + int(it.get("voiceDur", 0) / tl["fps"] * SR)] = True
    return m

def check_file(path, tl, full_scale=1.0):
    x, sr = sf.read(path, dtype="float32")
    assert sr == SR, sr
    print(f"\n{os.path.basename(path)}: {x.shape[0] / SR:.1f} s, {x.shape[1]} ch, {sf.info(path).subtype}")
    print(f"  NaN/inf: {int((~np.isfinite(x)).sum())}   peak {np.abs(x).max():.3f}   "
          f"samples at full scale: {int((np.abs(x) >= 0.999 * full_scale).sum())}")
    mono = x.mean(axis=1)
    del x
    vm = voice_mask(tl, len(mono))
    print(f"  {'section':<12}{'RMS dB':>8}{'(no voice)':>11}{'centroid Hz':>13}{'>4 kHz %':>10}")
    for name, a, b in sections(tl):
        s = mono[int(a * SR):int(b * SR)]
        if len(s) < SR:
            continue
        free = s[~vm[int(a * SR):int(a * SR) + len(s)]]
        f, p = welch(s, SR, nperseg=8192)
        cen = float((f * p).sum() / p.sum())
        hi = float(p[f > 4000].sum() / p.sum() * 100)
        print(f"  {name:<12}{db(np.sqrt(np.mean(s ** 2))):8.1f}{(db(np.sqrt(np.mean(free ** 2))) if len(free) > SR else float('nan')):11.1f}"
              f"{cen:13.0f}{hi:10.2f}")
    # clicks: broadband bursts above 7 kHz (2 ms frames) far above their local median
    hp = sosfilt(butter(4, 7000 / (SR / 2), btype="high", output="sos"), mono).astype(np.float32)
    fr = int(0.002 * SR)
    e = np.sqrt(np.mean(hp[: len(hp) // fr * fr].reshape(-1, fr) ** 2, axis=1)) + 1e-9
    k = 250                                                    # +-0.5 s of frames
    med = np.array([np.median(e[max(0, i - k):i + k]) for i in range(0, len(e), 50)]).repeat(50)[: len(e)]
    ratio = 20 * np.log10(e / (med + 1e-9))
    lvl = 20 * np.log10(e / (np.sqrt(np.mean(mono ** 2)) + 1e-12))
    flagged = np.where((ratio > 20) & (lvl > -40))[0]
    d = np.abs(np.diff(mono))
    print(f"  HF bursts >20 dB over local median (and > -40 dB re RMS): {len(flagged)}"
          + (f" at {[round(i * fr / SR, 2) for i in flagged[:8]]}" if len(flagged) else ""))
    print(f"  max |x[n+1]-x[n]| {d.max():.4f} (99.99th pct {np.percentile(d, 99.99):.4f}, RMS {np.sqrt(np.mean(mono ** 2)):.4f})")

def check_models():
    print("\ninstrument models")
    mix.BUS = mix.Bus(int(8 * SR))
    mix.string_note(0.5, 4.0, 69, 0.6, mix.VIOLIN, attack=0.35, release=0.7, send=0.0)   # A4, solo violin
    y = mix.BUS.dry[0] + mix.BUS.dry[1]
    # pitch track: isolate the fundamental, instantaneous frequency of the analytic signal
    f0 = sosfilt(butter(4, [380 / (SR / 2), 510 / (SR / 2)], btype="band", output="sos"), y)
    ph = np.unwrap(np.angle(hilbert(f0)))
    inst = np.diff(ph) * SR / (2 * np.pi)
    w = int(0.012 * SR)
    inst = np.convolve(inst, np.ones(w) / w, mode="same")
    cents = 1200 * np.log2(np.clip(inst, 1, None) / 440.0)
    def seg(a, b):
        return cents[int((0.5 + a) * SR):int((0.5 + b) * SR)]
    late = seg(1.2, 4.0) - np.median(seg(1.2, 4.0))
    spec = np.abs(np.fft.rfft(late * np.hanning(len(late)), 8 * len(late)))
    fr = np.fft.rfftfreq(8 * len(late), 1 / SR)
    band = (fr > 2) & (fr < 12)
    rate = fr[band][np.argmax(spec[band])]
    depth_late = (np.percentile(late, 95) - np.percentile(late, 5)) / 2
    early = seg(0.05, 0.25) - np.median(seg(0.05, 0.25))
    depth_early = (np.percentile(early, 95) - np.percentile(early, 5)) / 2
    print(f"  violin vibrato: rate {rate:.2f} Hz, depth +-{depth_late:.1f} cents after 1.2 s, "
          f"+-{depth_early:.1f} cents in the first 0.25 s (fades in)")
    f, p = welch(y[int(1 * SR):int(4 * SR)], SR, nperseg=8192)
    print(f"  violin A4 spectral centroid {float((f * p).sum() / p.sum()):.0f} Hz, "
          f"energy above 6 kHz {float(p[f > 6000].sum() / p.sum() * 100):.2f} %")
    # note edges: start and end of piano / string notes must be silent and smooth
    mix.BUS = mix.Bus(int(12 * SR))
    mix.play(0.5, 38, 0.6, length=1.0)                      # damped piano bass note
    mix.play(3.0, 26, 0.7)                                  # undamped: rings to NOTE_LEN
    mix.short_note(1.0, 45, 0.6, mix.CELLO, dur=0.3)
    mix.string_note(1.5, 2.0, 66, 0.4, mix.VIOLINS, voices=3)
    y = mix.BUS.dry[0]
    nz = np.nonzero(y)[0]
    d = np.abs(np.diff(y))
    print(f"  edge test: first/last non-zero |x| {abs(y[nz[0]]):.2e} / {abs(y[nz[-1]]):.2e}, "
          f"max step {d.max():.4f} vs peak {np.abs(y).max():.3f}")
    mix.cache.clear()

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("music")
    ap.add_argument("--timeline", default=os.path.join(mix.FILM, "studio", "src", "timeline.json"))
    ap.add_argument("--mix")
    a = ap.parse_args()
    tl = json.load(open(a.timeline, encoding="utf-8"))
    check_file(a.music, tl)
    if a.mix:
        check_file(a.mix, tl)
    check_models()
