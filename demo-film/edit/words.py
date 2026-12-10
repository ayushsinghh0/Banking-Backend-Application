"""
Word timings for the captions: transcribes each final narration WAV with word timestamps (faster-whisper) and
aligns them to the SCRIPT's words, so captions show the exact script text with each word lit as it is spoken.

  python demo-film/edit/words.py
"""
import difflib, json, os, re
os.environ.setdefault("HF_HUB_OFFLINE", "1")
from faster_whisper import WhisperModel
import torch

HERE = os.path.dirname(os.path.abspath(__file__))
VOICE = os.path.join(HERE, "..", "studio", "public", "voice")
manifest = json.load(open(os.path.join(VOICE, "manifest.json"), encoding="utf-8"))
out_path = os.path.join(VOICE, "words.json")
cuda = torch.cuda.is_available()
asr = WhisperModel("medium", device="cuda" if cuda else "cpu", compute_type="float16" if cuda else "int8")

norm = lambda w: re.sub(r"[^a-z0-9]", "", w.lower().replace("’", "'"))
result = {}
for beat_id, entry in manifest.items():
    script = entry["say"].replace("’", "'").split()
    segs, _ = asr.transcribe(os.path.join(VOICE, f"{beat_id}.wav"), language="en", word_timestamps=True, beam_size=5)
    heard = [w for s in segs for w in (s.words or [])]
    a = [norm(w) for w in script]
    b = [norm(w.word) for w in heard]
    times = [None] * len(script)
    for tag, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if tag in ("equal", "replace"):
            for k in range(i2 - i1):
                j = j1 + min(k, j2 - j1 - 1) if j2 > j1 else None
                if j is not None:
                    times[i1 + k] = (heard[j].start, heard[j].end)
    # fill gaps by interpolating between known neighbours
    known = [i for i, t in enumerate(times) if t]
    dur = entry["seconds"]
    for i, t in enumerate(times):
        if t:
            continue
        prev = max([k for k in known if k < i], default=None)
        nxt = min([k for k in known if k > i], default=None)
        s = times[prev][1] if prev is not None else 0.0
        e = times[nxt][0] if nxt is not None else dur
        span = (nxt if nxt is not None else len(script)) - (prev if prev is not None else -1)
        pos = i - (prev if prev is not None else -1)
        st = s + (e - s) * (pos - 1) / span
        times[i] = (st, s + (e - s) * pos / span)
    result[beat_id] = [{"w": w, "s": round(t[0], 3), "e": round(t[1], 3)} for w, t in zip(script, times)]
    print(beat_id, len(script), "words")
json.dump(result, open(out_path, "w", encoding="utf-8"), ensure_ascii=False)
print("wrote", out_path)
