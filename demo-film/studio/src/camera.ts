import { Easing } from 'remotion';
import type { ClipItem, Mark } from './types';

/** Camera over the 1440×900 CSS-pixel page: zoom `z` around centre (cx, cy) */
export type Cam = { z: number; cx: number; cy: number };
type Key = { f: number; cam: Cam };

const VW = 1440;
const VH = 900;
const WIDE: Cam = { z: 1, cx: VW / 2, cy: VH / 2 };
const MOVE = 22; // frames for a camera move

function clampCam(c: Cam): Cam {
  const hw = VW / 2 / c.z;
  const hh = VH / 2 / c.z;
  return { z: c.z, cx: Math.min(VW - hw, Math.max(hw, c.cx)), cy: Math.min(VH - hh, Math.max(hh, c.cy)) };
}

function camFor(m: Mark): Cam {
  const base = m.kind === 'type' ? 1.42 : m.kind === 'click' ? 1.24 : 1.3;
  // Big things (cards, dialogs) get less zoom so they stay whole
  const fit = Math.min(VW / (m.w + 260), VH / (m.h + 220));
  const z = Math.max(1, Math.min(base, fit));
  return clampCam({ z, cx: m.x + m.w / 2, cy: m.y + m.h / 2 });
}

/**
 * Camera keys for a run of consecutive clips of the same persona in one scene, in absolute frames: it moves to
 * each click/typing/pointing mark, relaxes to the wide shot after a quiet spell, and opens out before the run ends.
 */
export function cameraKeys(run: ClipItem[]): Key[] {
  const keys: Key[] = [{ f: run[0].from, cam: WIDE }];
  const marks = run.flatMap((it) => it.marks.filter((m) => m.f < it.clipDur).map((m) => ({ ...m, abs: it.from + m.f })));
  marks.sort((a, b) => a.abs - b.abs);
  let last = keys[0];
  for (const m of marks) {
    const cam = camFor(m);
    const at = Math.max(last.f + 6, m.abs - 10);
    // Ignore tiny re-centres: they read as jitter
    if (Math.abs(cam.z - last.cam.z) < 0.04 && Math.hypot(cam.cx - last.cam.cx, cam.cy - last.cam.cy) < 60) continue;
    if (at - last.f > 110 && last.cam.z > 1.01) keys.push({ f: last.f + 70, cam: WIDE });
    last = { f: at, cam };
    keys.push(last);
  }
  const end = run[run.length - 1].from + run[run.length - 1].dur;
  if (last.cam.z > 1.01) keys.push({ f: Math.max(last.f + 20, end - 26), cam: WIDE });
  return keys;
}

const ease = Easing.bezier(0.45, 0, 0.2, 1);

export function cameraAt(keys: Key[], absFrame: number): Cam {
  let i = 0;
  while (i + 1 < keys.length && keys[i + 1].f <= absFrame) i++;
  const k = keys[i];
  const prev = i > 0 ? keys[i - 1].cam : k.cam;
  const p = ease(Math.min(1, Math.max(0, (absFrame - k.f) / MOVE)));
  // Interpolate zoom in log space so it feels even
  const z = Math.exp(Math.log(prev.z) + (Math.log(k.cam.z) - Math.log(prev.z)) * p);
  return clampCam({ z, cx: prev.cx + (k.cam.cx - prev.cx) * p, cy: prev.cy + (k.cam.cy - prev.cy) * p });
}
