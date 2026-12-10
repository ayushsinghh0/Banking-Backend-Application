#!/usr/bin/env node
/**
 * Turns the recorded beats into the film's timeline:
 *  1. encodes each beat's screencast frames (variable timing) into a 30 fps H.264 clip in studio/public/clips/
 *  2. lays scenes, beats, voice lines and chapter cards on one timeline (studio/src/timeline.json), which both
 *     the Remotion composition and the audio mixer (edit/mix.py) read, so picture and sound cannot drift.
 *
 *   node demo-film/edit/build.mjs [--no-encode]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scenes } from '../script/scenes.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const FILM = path.resolve(here, '..');
const FRAMES = path.join(FILM, '.state', 'frames');
const PUBLIC = path.join(FILM, 'studio', 'public');
const CLIPS = path.join(PUBLIC, 'clips');
const FFMPEG = process.env.FFMPEG || 'D:/ayuu/tts-venv/Lib/site-packages/imageio_ffmpeg/binaries/ffmpeg-win-x86_64-v9.0.2.exe';
const FPS = 30;
const encode = !process.argv.includes('--no-encode');
// GPU (NVENC) encoding when available, near-lossless; x264 otherwise
const NVENC = (() => { try { return execFileSync(FFMPEG, ['-hide_banner', '-encoders'], { encoding: 'utf8' }).includes('h264_nvenc'); } catch { return false; } })();
const CODEC = NVENC
  ? ['-c:v', 'h264_nvenc', '-preset', 'p7', '-tune', 'hq', '-rc', 'vbr', '-cq', '16', '-b:v', '0', '-profile:v', 'high', '-bf', '0', '-g', '15', '-color_range', 'tv']
  : ['-c:v', 'libx264', '-preset', 'slow', '-crf', '15', '-tune', 'stillimage'];
fs.mkdirSync(CLIPS, { recursive: true });

if (process.argv.includes('--encode-only')) {
  for (const d of fs.readdirSync(FRAMES)) if (fs.existsSync(path.join(FRAMES, d, 'meta.json'))) { encodeClip(d); process.stdout.write('.'); }
  console.log(' clips encoded');
  process.exit(0);
}
const voice = JSON.parse(fs.readFileSync(path.join(PUBLIC, 'voice', 'manifest.json'), 'utf8'));
const captionsFile = path.join(PUBLIC, 'voice', 'words.json');
const words = fs.existsSync(captionsFile) ? JSON.parse(fs.readFileSync(captionsFile, 'utf8')) : {};

/**
 * The screencast only emits a frame when the screen changes, so a long gap between frames is a frozen screen
 * (the app waiting on the server). Those waits are trimmed to MAX_STILL seconds; frames, marks and the clip's
 * length move with them, so the action itself is untouched.
 */
const MAX_STILL = 0.6;
const MAX_SPEED = 3;
const VOICE_SECONDS = (() => { try { return Object.fromEntries(Object.entries(JSON.parse(fs.readFileSync(path.join(PUBLIC, 'voice', 'manifest.json'), 'utf8'))).map(([k, v]) => [k, v.seconds])); } catch { return {}; } })();
function squeeze(meta) {
  const frames = meta.frames.filter((f) => f.t >= -0.05).map((f) => ({ ...f, t: Math.max(0, f.t) }));
  const src = [...frames.map((f) => f.t), meta.duration];
  const dst = [src[0]];
  for (let i = 1; i < src.length; i++) dst.push(dst[i - 1] + Math.min(MAX_STILL, src[i] - src[i - 1]));
  const map = (t) => {
    let i = 0;
    while (i + 1 < src.length && src[i + 1] <= t) i++;
    return dst[i] + Math.min(MAX_STILL, Math.max(0, t - src[i]));
  };
  // Action that still runs much longer than its narration (a slow take) is sped up to fit, at most MAX_SPEED×
  const say = VOICE_SECONDS[meta.beatId];
  const speed = say ? Math.min(MAX_SPEED, Math.max(1, dst.at(-1) / (say + 1.6))) : 1;
  return { ...meta, speed, frames: frames.map((f, i) => ({ ...f, t: dst[i] / speed })), marks: meta.marks.map((m) => ({ ...m, t: map(m.t) / speed })), duration: dst.at(-1) / speed };
}

function encodeClip(beatId) {
  const dir = path.join(FRAMES, beatId);
  const meta = squeeze(JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')));
  const out = path.join(CLIPS, `${beatId}.mp4`);
  const fresh = fs.existsSync(out) && fs.statSync(out).mtimeMs > fs.statSync(path.join(dir, 'meta.json')).mtimeMs;
  if (encode && !fresh) {
    // concat demuxer: each frame shown until the next one arrived; the last one until the beat ended
    const frames = meta.frames.filter((f) => f.t >= -0.05);
    const lines = ['ffconcat version 1.0'];
    frames.forEach((f, i) => {
      const next = i + 1 < frames.length ? frames[i + 1].t : meta.duration;
      const d = Math.max(1 / FPS / 4, next - Math.max(0, f.t));
      lines.push(`file '${f.file}'`, `duration ${d.toFixed(4)}`);
    });
    lines.push(`file '${frames.at(-1).file}'`);
    fs.writeFileSync(path.join(dir, 'list.ffconcat'), lines.join('\n'));
    const even = meta.mobile ? 'scale=trunc(iw/2)*2:trunc(ih/2)*2,' : '';
    execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', 'list.ffconcat',
      '-vf', `${even}fps=${FPS},scale=in_range=full:out_range=tv,format=yuv420p`, ...CODEC,
      '-movflags', '+faststart', '-t', meta.duration.toFixed(3), out], { cwd: dir, stdio: 'inherit' });
  }
  return meta;
}

const sec = (s) => Math.round(s * FPS);
const items = [];
let t = 0;
const cues = [];
const TITLE = 3.4;
const LEAD = 0.25;

for (const scene of scenes) {
  if (scene.kind === 'title') {
    items.push({ type: 'title', id: scene.id, from: sec(t), dur: sec(TITLE), number: scene.number, title: scene.title, subtitle: scene.subtitle });
    cues.push({ kind: 'chapter', at: t });
    t += TITLE;
    continue;
  }
  let prevPersona = null;
  for (const [i, b] of scene.beats.entries()) {
    const v = voice[b.id];
    if (!v) throw new Error(`no voice for ${b.id}: run tts/generate.py`);
    if (scene.kind === 'screen') {
      const meta = encodeClip(b.id);
      const dur = Math.max(meta.duration, v.seconds + LEAD + 0.5);
      items.push({
        type: 'clip', id: b.id, scene: scene.id, persona: meta.persona, mobile: meta.mobile, tag: b.tag ?? null,
        from: sec(t), dur: sec(dur), clipDur: sec(meta.duration), voiceAt: sec(t + LEAD), voiceDur: sec(v.seconds),
        viewport: meta.viewport, marks: meta.marks.map((m) => ({ ...m, f: sec(m.t) })),
        swap: i === 0 || meta.persona !== prevPersona, firstOfScene: i === 0,
        words: words[b.id] ?? null, say: b.say,
      });
      prevPersona = meta.persona;
      t += dur;
    } else {
      // Motion graphics: the picture holds a little after each line so the idea can land
      const hold = scene.id === 'open' && b.id === 'open-4' ? 2.6 : scene.id === 'close' ? 2.2 : 0.9;
      const dur = LEAD + v.seconds + hold;
      items.push({ type: 'motion', id: b.id, scene: scene.id, from: sec(t), dur: sec(dur), voiceAt: sec(t + LEAD), voiceDur: sec(v.seconds), words: words[b.id] ?? null, say: b.say });
      if (b.id === 'open-4') cues.push({ kind: 'logo', at: t + LEAD });
      if (b.id === 'dev-1') cues.push({ kind: 'dev', at: t });
      if (b.id === 'close-1') cues.push({ kind: 'close', at: t });
      t += dur;
    }
  }
}
const END_CARD = 4.5;
items.push({ type: 'end', id: 'end', from: sec(t), dur: sec(END_CARD) });
t += END_CARD;

const timeline = { fps: FPS, width: 1920, height: 1080, total: sec(t), seconds: t, items, cues };
fs.writeFileSync(path.join(FILM, 'studio', 'src', 'timeline.json'), JSON.stringify(timeline));
console.log(`timeline: ${items.length} items, ${(t / 60).toFixed(1)} minutes`);
