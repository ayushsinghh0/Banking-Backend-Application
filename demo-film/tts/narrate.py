"""
Narration for the demo film, second generation. Everything runs locally.

What changed from generate.py, and why:
  * the full Chatterbox model instead of Turbo: cleaner pronunciation of names ("Sphere", "BankSphere");
  * ONE reference recording conditions every sentence, so the narrator keeps the same voice, pitch and energy;
  * selection is per SENTENCE, not per beat: each sentence gets several takes and the best one is kept, judged by
      - an unbiased transcription (no vocabulary hint, so a mis-said name cannot hide),
      - pitch close to the narrator's own median, and a natural pace;
  * no time-stretching at all (the slow-down added warble).

  python demo-film/tts/narrate.py demo-film/.state/beats.json [--only id1,id2] [--takes 2] [--rounds 3]
"""
import argparse, difflib, hashlib, json, os, re
os.environ.setdefault("HF_HUB_OFFLINE", "1")
import numpy as np
import soundfile as sf
import torch

HERE = os.path.dirname(os.path.abspath(__file__))
FILM = os.path.join(HERE, "..")
OUT = os.path.join(FILM, "studio", "public", "voice")
WORK = os.path.join(FILM, ".state", "sentences")
REF = os.path.join(FILM, ".state", "vtest", "reference.wav")
os.makedirs(WORK, exist_ok=True)

ap = argparse.ArgumentParser()
ap.add_argument("beats")
ap.add_argument("--only", default="")
ap.add_argument("--takes", type=int, default=2)
ap.add_argument("--rounds", type=int, default=3)
ap.add_argument("--cfg", type=float, default=0.4)      # lower = slower, calmer pacing
ap.add_argument("--exag", type=float, default=0.5)
ap.add_argument("--force", default="")                  # only retake sentences containing one of these (| separated)
args = ap.parse_args()

SENTENCE_GAP = 0.40
PASS = 0.999
PITCH = 218.0            # the narrator's median pitch with this reference, Hz
PACE = (2.1, 3.3)        # words per second considered natural for a sentence of 5+ words

# ---------------------------------------------------------------------------------------------- text helpers
UNITS = {w: i for i, w in enumerate("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split())}
TENS = {w: 10 * (i + 2) for i, w in enumerate("twenty thirty forty fifty sixty seventy eighty ninety".split())}
SCALES = {"hundred": 100, "thousand": 1000, "lakh": 100000, "million": 1000000}
# Spellings the recogniser uses for the same sound
SAME = {
    "arav": "aarav", "aurov": "aarav", "aarov": "aarav", "arov": "aarav", "aaruv": "aarav", "aurav": "aarav", "aarub": "aarav",
    "anania": "ananya", "kavia": "kavya", "kaavya": "kavya", "mira": "meera", "mera": "meera", "pria": "priya",
    "centre": "center", "okay": "ok", "cache": "cash", "upi": "u p i", "kyc": "k y c", "autoscaling": "auto scaling",
    "banksphere": "bank sphere", "into": "in to", "cheque": "check", "organisation": "organization",
}


def words(s):
    s = s.lower().replace("’", "'").replace("-", " ")
    s = re.sub(r"(\d),(\d)", r"\1\2", s)
    toks = re.sub(r"[^a-z0-9' ]+", " ", s).split()
    out, num, cur, have = [], 0, 0, False
    def flush():
        nonlocal num, cur, have
        if have:
            out.append(str(num + cur))
        num, cur, have = 0, 0, False
    for t in toks:
        t = t[:-2] if t.endswith("'s") else t
        if t in UNITS:
            cur += UNITS[t]; have = True
        elif t in TENS:
            cur += TENS[t]; have = True
        elif t in SCALES and have:
            if t == "hundred":
                cur *= 100
            else:
                num += cur * SCALES[t]; cur = 0
        elif t == "and" and have:
            continue
        else:
            flush()
            out.extend(SAME.get(t, t).split())
    flush()
    return out


def similarity(a, b):
    return difflib.SequenceMatcher(None, words(a), words(b), autojunk=False).ratio()


def sentences(text):
    t = text.replace("’", "'").replace("—", ", ").replace("–", ", ")
    return [p for p in re.split(r"(?<=[.?!])\s+", t.strip()) if p]


def trim(wav, sr, top_db=40, pad=0.04):
    frame = int(sr * 0.01)
    rms = np.sqrt(np.convolve(wav ** 2, np.ones(frame) / frame, mode="same"))
    idx = np.where(rms > rms.max() * (10 ** (-top_db / 20)))[0]
    if len(idx) == 0:
        return wav
    out = wav[max(0, idx[0] - int(pad * sr)): min(len(wav), idx[-1] + int(pad * 2.5 * sr))].copy()
    fade = int(0.012 * sr)
    out[:fade] *= np.linspace(0, 1, fade)
    out[-fade:] *= np.linspace(1, 0, fade)
    return out


def loud(wav, target_rms_db=-19.0, peak=0.89):
    wav = wav * (10 ** (target_rms_db / 20) / (np.sqrt(np.mean(wav ** 2)) + 1e-9))
    m = np.abs(wav).max()
    return wav * (peak / m) if m > peak else wav


# ---------------------------------------------------------------------------------------------- plan
beats = json.load(open(args.beats, encoding="utf-8"))
only = set(filter(None, args.only.split(",")))
beats = [b for b in beats if not only or b["id"] in only]
key = lambda s: hashlib.sha1(s.encode("utf-8")).hexdigest()[:12]
plan = {}                                   # sentence key -> text (identical sentences are voiced once)
for b in beats:
    for s in sentences(b["say"]):
        plan[key(s)] = s
state_path = os.path.join(WORK, "state.json")
state = json.load(open(state_path, encoding="utf-8")) if os.path.exists(state_path) else {}   # key -> [{file, heard, sim, f0, wps, sec}]
save = lambda: json.dump(state, open(state_path, "w", encoding="utf-8"), ensure_ascii=False)
print(f"{len(beats)} beats, {len(plan)} sentences", flush=True)


def best(k):
    """Best take so far: exact words first, then the most even pitch and pace"""
    takes = [t for t in state.get(k, []) if "sim" in t]
    if not takes:
        return None
    n = len(words(plan[k]))
    def cost(t):
        pace = 0 if n < 5 or PACE[0] <= t["wps"] <= PACE[1] else min(abs(t["wps"] - PACE[0]), abs(t["wps"] - PACE[1]))
        return (-(t["sim"] >= PASS), -round(t["sim"], 3), abs(t["f0"] - PITCH) / 25 + pace * 1.5)
    return min(takes, key=cost)


def good(k):
    t = best(k)
    if not t or t["sim"] < PASS:
        return False
    n = len(words(plan[k]))
    return abs(t["f0"] - PITCH) <= 22 and (n < 5 or PACE[0] - 0.15 <= t["wps"] <= (3.5 if n >= 8 else 3.9))


SR = 24000
for rnd in range(args.rounds):
    force = [f for f in args.force.split('|') if f]
    todo = [k for k in plan if not good(k) and (not force or any(f in plan[k] for f in force))]
    if not todo:
        break
    print(f"round {rnd + 1}: {len(todo)} sentences to voice", flush=True)
    # ---- voice
    from chatterbox.tts import ChatterboxTTS
    tts = ChatterboxTTS.from_pretrained(device="cuda" if torch.cuda.is_available() else "cpu")
    SR = tts.sr
    tts.prepare_conditionals(REF, exaggeration=args.exag)
    for n, k in enumerate(todo):
        have = len(state.get(k, []))
        for j in range(args.takes):
            torch.manual_seed(1000 + (have + j) * 977 + int(k[:6], 16) % 1000)
            # later rounds: a little steadier (lower temperature), same voice
            with torch.inference_mode():
                w = tts.generate(re.sub(r',$', '.', plan[k]), exaggeration=args.exag, cfg_weight=args.cfg, temperature=0.7 if rnd == 0 else 0.6)
            w = trim(w.squeeze().float().cpu().numpy(), SR)
            f = f"{k}.{have + j}.wav"
            sf.write(os.path.join(WORK, f), w, SR)
            state.setdefault(k, []).append({"file": f, "sec": len(w) / SR})
        save()
        if n % 20 == 0:
            print(f"  voiced {n + 1}/{len(todo)}", flush=True)
    del tts
    import gc; gc.collect(); torch.cuda.empty_cache()
    # ---- judge (no vocabulary hint: a mis-said name must show)
    import librosa
    from faster_whisper import WhisperModel
    cuda = torch.cuda.is_available()
    asr = WhisperModel("medium", device="cuda" if cuda else "cpu", compute_type="float16" if cuda else "int8")
    for k in todo:
        for t in state[k]:
            if "sim" in t:
                continue
            p = os.path.join(WORK, t["file"])
            segs, _ = asr.transcribe(p, language="en", beam_size=5)
            t["heard"] = " ".join(s.text for s in segs).strip()
            t["sim"] = similarity(plan[k], t["heard"])
            w, sr = sf.read(p, dtype="float32")
            f0, _, _ = librosa.pyin(w, fmin=120, fmax=400, sr=sr)
            f0 = f0[~np.isnan(f0)]
            t["f0"] = float(np.median(f0)) if len(f0) else 0.0
            t["wps"] = len(words(plan[k])) / max(t["sec"], 0.1)
        save()
    del asr
    gc.collect(); torch.cuda.empty_cache()
    print(f"  after round {rnd + 1}: {sum(good(k) for k in plan)}/{len(plan)} sentences clean", flush=True)

# ---------------------------------------------------------------------------------------------- assemble beats
manifest_path = os.path.join(OUT, "manifest.json")
manifest = json.load(open(manifest_path, encoding="utf-8")) if os.path.exists(manifest_path) else {}
for b in beats:
    pieces, heard, sims, f0s = [], [], [], []
    for s in sentences(b["say"]):
        t = best(key(s))
        w, sr = sf.read(os.path.join(WORK, t["file"]), dtype="float32")
        if pieces:
            pieces.append(np.zeros(int(SENTENCE_GAP * sr), dtype=np.float32))
        pieces.append(loud(w))
        heard.append(t["heard"]); sims.append(t["sim"]); f0s.append(t["f0"])
    wav = loud(np.concatenate(pieces))
    sf.write(os.path.join(OUT, f"{b['id']}.wav"), wav, sr)
    manifest[b["id"]] = {"say": b["say"], "seconds": round(len(wav) / sr, 3), "match": round(min(sims), 3), "heard": " ".join(heard), "f0": round(float(np.mean(f0s)))}
json.dump(manifest, open(manifest_path, "w", encoding="utf-8"), indent=2, ensure_ascii=False)

bad = {k: plan[k] for k in plan if not good(k)}
print(f"done. {len(beats)} beats, {sum(manifest[b['id']]['seconds'] for b in beats):.1f}s of voice")
print(f"sentences not fully clean: {len(bad)}")
for k, s in bad.items():
    t = best(k)
    print(f"  sim {t['sim']:.2f} f0 {t['f0']:.0f} wps {t['wps']:.2f} | {s} || {t['heard']}")
