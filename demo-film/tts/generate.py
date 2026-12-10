"""
Voice-over for the demo film, generated locally with Chatterbox Turbo (no text leaves this machine).

Each beat is voiced sentence by sentence (natural pauses between sentences), rushed sentences are gently slowed
with WSOLA, the result is loudness-matched, then transcribed back with faster-whisper: a take whose words drift
from the script is regenerated and the best take kept. Writes one WAV per beat and a manifest with durations
to studio/public/voice/.

  python demo-film/tts/generate.py demo-film/.state/beats.json [--only id1,id2] [--force]
"""
import argparse, difflib, json, os, re, time
os.environ.setdefault("HF_HUB_OFFLINE", "1")

import numpy as np
import soundfile as sf
import torch

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "studio", "public", "voice")
os.makedirs(OUT, exist_ok=True)

ap = argparse.ArgumentParser()
ap.add_argument("beats")
ap.add_argument("--only", default="")
ap.add_argument("--force", action="store_true")
ap.add_argument("--takes", type=int, default=2)
args = ap.parse_args()

SR = 24000
SENTENCE_GAP = 0.42      # seconds of silence between sentences
MAX_WPS = 2.75           # words per second above which a sentence is slowed
MIN_RATE = 0.84          # never slow below 84 % speed
PASS = 0.94

beats = json.load(open(args.beats, encoding="utf-8"))
only = set(filter(None, args.only.split(",")))
manifest_path = os.path.join(OUT, "manifest.json")
manifest = json.load(open(manifest_path, encoding="utf-8")) if os.path.exists(manifest_path) else {}


def words(s):
    s = s.lower().replace("’", "'")
    return re.sub(r"[^a-z0-9' ]+", " ", s).split()


def similarity(a, b):
    return difflib.SequenceMatcher(None, words(a), words(b)).ratio()


def sentences(text):
    t = text.replace("’", "'").replace("—", ", ").replace("–", ", ")
    parts = re.split(r"(?<=[.?!])\s+", t.strip())
    return [p for p in parts if p]


def trim(wav, top_db=38, pad=0.05):
    frame = int(SR * 0.01)
    rms = np.sqrt(np.convolve(wav ** 2, np.ones(frame) / frame, mode="same"))
    idx = np.where(rms > rms.max() * (10 ** (-top_db / 20)))[0]
    if len(idx) == 0:
        return wav
    out = wav[max(0, idx[0] - int(pad * SR)): min(len(wav), idx[-1] + int(pad * 2 * SR))].copy()
    fade = int(0.01 * SR)
    out[:fade] *= np.linspace(0, 1, fade)
    out[-fade:] *= np.linspace(1, 0, fade)
    return out


def slow(wav, rate):
    """WSOLA time-stretch (pitch preserved); rate < 1 slows down"""
    from audiotsm import wsola
    from audiotsm.io.array import ArrayReader, ArrayWriter
    reader = ArrayReader(wav.reshape(1, -1).astype(np.float32))
    writer = ArrayWriter(1)
    wsola(1, speed=rate).run(reader, writer)
    return writer.data.reshape(-1)


def normalise(wav, target_rms_db=-19.0, peak=0.89):
    wav = wav * (10 ** (target_rms_db / 20) / (np.sqrt(np.mean(wav ** 2)) + 1e-9))
    m = np.abs(wav).max()
    return wav * (peak / m) if m > peak else wav


def render(tts, text, seed):
    pieces = []
    for i, s in enumerate(sentences(text)):
        torch.manual_seed(seed + i * 13)
        with torch.inference_mode():
            w = tts.generate(s, temperature=0.65, top_p=0.92, repetition_penalty=1.2)
        w = trim(w.squeeze().float().cpu().numpy())
        wps = len(words(s)) / max(len(w) / SR, 0.1)
        if wps > MAX_WPS:
            w = slow(w, max(MIN_RATE, MAX_WPS / wps))
        if pieces:
            pieces.append(np.zeros(int(SENTENCE_GAP * SR), dtype=np.float32))
        pieces.append(w.astype(np.float32))
    return normalise(np.concatenate(pieces))


todo = [b for b in beats if (not only or b["id"] in only) and (args.force or b["id"] not in manifest or b["say"] != manifest[b["id"]].get("say"))]
print(f"{len(todo)} beats to voice", flush=True)


def load_tts():
    from chatterbox.tts_turbo import ChatterboxTurboTTS
    return ChatterboxTurboTTS.from_pretrained(device="cuda" if torch.cuda.is_available() else "cpu")


def load_asr():
    from faster_whisper import WhisperModel
    cuda = torch.cuda.is_available()
    return WhisperModel("medium", device="cuda" if cuda else "cpu", compute_type="float16" if cuda else "int8")


def free():
    import gc
    gc.collect()
    if torch.cuda.is_available():
        torch.cuda.empty_cache()


# Transcripts survive an interrupted run; the prompt teaches the recogniser the film's names
cache_path = os.path.join(OUT, "..", "..", "..", ".state", "asr-cache.json")
score_cache = json.load(open(cache_path, encoding="utf-8")) if os.path.exists(cache_path) else {}
VOCAB = "BankSphere, Sphere, Aarav, Ananya, Priya, Kavya, Meera, Vikram, Rohan, rupees, lakh, KYC, Kafka, Kubernetes."
takes = {b["id"]: [] for b in todo}
best = {}
round_no = 0
pending = list(todo)
# Takes already on disk from an interrupted run are reused
for b in todo:
    for f in sorted(os.listdir(OUT)):
        if re.fullmatch(re.escape(b["id"]) + r"\.r\d+t\d+\.wav", f):
            takes[b["id"]].append(os.path.join(OUT, f))
while pending and round_no < 3:
    tts = load_tts() if any(len(takes[b["id"]]) < args.takes * (round_no + 1) for b in pending) else None
    for b in pending:
        for k in range(args.takes):
            if len(takes[b["id"]]) >= args.takes * (round_no + 1):
                break
            seed = 1000 + round_no * 500 + k * 71
            path = os.path.join(OUT, f"{b['id']}.r{round_no}t{k}.wav")
            sf.write(path, render(tts, b["say"], seed), SR)
            takes[b["id"]].append(path)
        print(f"  voiced {b['id']}", flush=True)
    tts = None
    free()
    asr = load_asr()
    for b in pending:
        scored = []
        for p in takes[b["id"]]:
            key = f"{os.path.basename(p)}:{os.path.getmtime(p):.0f}"
            if key in score_cache:
                heard = score_cache[key]
            else:
                segs, _ = asr.transcribe(p, language="en", beam_size=5, initial_prompt=VOCAB)
                heard = " ".join(s.text for s in segs).strip()
                score_cache[key] = heard
                json.dump(score_cache, open(cache_path, "w", encoding="utf-8"), ensure_ascii=False)
            dur = sf.info(p).duration
            scored.append((similarity(b["say"], heard), -dur, heard, dur, p))
        scored.sort(reverse=True)
        best[b["id"]] = scored[0]
        print(f"  {b['id']}: {scored[0][0]:.3f} {scored[0][3]:.1f}s | {scored[0][2][:80]}", flush=True)
    asr = None
    free()
    pending = [b for b in pending if best[b["id"]][0] < PASS]
    round_no += 1
    if pending:
        print(f"round {round_no}: {len(pending)} beats below {PASS}, more takes", flush=True)

for b in todo:
    score, _, heard, dur, path = best[b["id"]]
    os.replace(path, os.path.join(OUT, f"{b['id']}.wav"))
    for p in takes[b["id"]]:
        if os.path.exists(p):
            os.remove(p)
    manifest[b["id"]] = {"say": b["say"], "seconds": round(dur, 3), "match": round(score, 3), "heard": heard}
    json.dump(manifest, open(manifest_path, "w", encoding="utf-8"), indent=2, ensure_ascii=False)

low = [k for k, v in manifest.items() if v["match"] < PASS]
print(f"done. {len(manifest)} beats, {sum(v['seconds'] for v in manifest.values()):.1f}s of voice; below {PASS}: {low}")
