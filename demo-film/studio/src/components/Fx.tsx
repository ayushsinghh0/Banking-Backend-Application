import React from 'react';
import { AbsoluteFill, interpolate, random, useCurrentFrame } from 'remotion';
import { C } from '../theme';

/**
 * Anime-flavoured effects, kept premium: every effect is a pure function of the frame (no CSS animation, no
 * Math.random — `random(seed)` is deterministic), so any still renders the same and the film never drifts.
 */

export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);
export const easeIn = (x: number) => x * x * x;
const c01 = (x: number) => Math.min(1, Math.max(0, x));

/** 0 → 1 → 0 envelope: snaps up over `rise` frames at `at`, then decays (quadratic) over `fall` */
export function flash(frame: number, at: number, rise = 2, fall = 16): number {
  const k = frame - at;
  if (k < 0) return 0;
  if (k < rise) return k / Math.max(1, rise);
  return Math.pow(c01(1 - (k - rise) / fall), 2);
}

/** A very gentle, decaying camera shake that starts at `at` (px offsets) */
export function shake(frame: number, at: number, amp = 5, len = 12, seed = 'shake'): { x: number; y: number } {
  const k = frame - at;
  if (k < 0 || k > len) return { x: 0, y: 0 };
  const d = Math.pow(1 - k / len, 2);
  return { x: (random(`${seed}-x-${k}`) - 0.5) * 2 * amp * d, y: (random(`${seed}-y-${k}`) - 0.5) * 2 * amp * d };
}

/** Red/cyan fringes on the edges of a fast-moving layer (a CSS filter fragment) */
export const chroma = (px: number) =>
  px < 0.3 ? '' : `drop-shadow(${px.toFixed(1)}px 0 0 rgba(255,50,110,0.55)) drop-shadow(${(-px).toFixed(1)}px 0 0 rgba(40,190,255,0.55))`;

/** Bloom: a soft halo around everything inside (a CSS filter fragment) */
export const bloom = (strength: number, color = 'rgba(51,153,255,0.9)', r = 18) =>
  strength < 0.02 ? '' : `drop-shadow(0 0 ${(r * strength).toFixed(1)}px ${color}) drop-shadow(0 0 ${(r * 2.6 * strength).toFixed(1)}px ${color})`;

// ------------------------------------------------------------------------------------------------ speed lines

/** Radial speed lines converging on (cx, cy) — the classic focus burst. `intensity` 0..1 */
export const SpeedLines: React.FC<{ intensity: number; cx?: number; cy?: number; count?: number; inner?: number; seed?: string; color?: string; width?: number; height?: number }> = ({
  intensity,
  cx = 960,
  cy = 540,
  count = 70,
  inner = 300,
  seed = 'sl',
  color = '#ffffff',
  width = 1920,
  height = 1080,
}) => {
  const frame = useCurrentFrame();
  if (intensity < 0.01) return null;
  const far = Math.hypot(width, height);
  const tick = Math.floor(frame / 2); // anime lines re-draw on twos
  return (
    <svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}>
      {Array.from({ length: count }).map((_, i) => {
        if (random(`${seed}-on-${i}-${tick}`) < 0.35) return null;
        const a = random(`${seed}-a-${i}`) * Math.PI * 2 + (random(`${seed}-j-${i}-${tick}`) - 0.5) * 0.02;
        const r0 = inner + random(`${seed}-r-${i}-${tick}`) * 180;
        const w = 1 + random(`${seed}-w-${i}`) * 5;
        const cos = Math.cos(a);
        const sin = Math.sin(a);
        const px = -sin * w;
        const py = cos * w;
        const x0 = cx + cos * r0;
        const y0 = cy + sin * r0;
        const x1 = cx + cos * far;
        const y1 = cy + sin * far;
        return <polygon key={i} points={`${x0},${y0} ${x1 + px},${y1 + py} ${x1 - px},${y1 - py}`} fill={color} opacity={intensity * (0.25 + random(`${seed}-o-${i}`) * 0.45)} />;
      })}
    </svg>
  );
};

/** Horizontal (or vertical) motion streaks, for whips and dashes. `intensity` 0..1, `dir` ±1 */
export const Streaks: React.FC<{ intensity: number; dir?: number; vertical?: boolean; count?: number; seed?: string; color?: string }> = ({
  intensity,
  dir = -1,
  vertical = false,
  count = 46,
  seed = 'st',
  color = '#ffffff',
}) => {
  const frame = useCurrentFrame();
  if (intensity < 0.01) return null;
  const L = vertical ? 1080 : 1920;
  const S = vertical ? 1920 : 1080;
  return (
    <svg width={1920} height={1080} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}>
      <defs>
        <linearGradient id={`${seed}-g`} x1={vertical ? 0 : 1} y1={0} x2={0} y2={vertical ? 1 : 0}>
          <stop offset="0" stopColor={color} stopOpacity={0} />
          <stop offset="0.5" stopColor={color} stopOpacity={1} />
          <stop offset="1" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      {Array.from({ length: count }).map((_, i) => {
        const across = random(`${seed}-y-${i}`) * S;
        const len = 200 + random(`${seed}-l-${i}`) * 700;
        const th = 1 + random(`${seed}-t-${i}`) * (random(`${seed}-big-${i}`) > 0.85 ? 10 : 3);
        const speed = 90 + random(`${seed}-v-${i}`) * 140;
        const along = ((random(`${seed}-x-${i}`) * (L + len) + dir * frame * speed) % (L + len) + (L + len)) % (L + len) - len;
        const o = intensity * (0.15 + random(`${seed}-o-${i}`) * 0.55);
        return vertical ? (
          <rect key={i} x={across} y={along} width={th} height={len} fill={`url(#${seed}-g)`} opacity={o} />
        ) : (
          <rect key={i} x={along} y={across} width={len} height={th} fill={`url(#${seed}-g)`} opacity={o} />
        );
      })}
    </svg>
  );
};

// ------------------------------------------------------------------------------------------------ light

/** A diagonal band of light that crosses its parent as `p` goes 0 → 1 */
export const LightSweep: React.FC<{ p: number; angle?: number; band?: number; opacity?: number; color?: string; blend?: React.CSSProperties['mixBlendMode'] }> = ({
  p,
  angle = 105,
  band = 14,
  opacity = 0.5,
  color = '255,255,255',
  blend = 'screen',
}) => {
  if (p <= 0 || p >= 1) return null;
  const pos = -band * 2 + p * (100 + band * 4);
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        mixBlendMode: blend,
        background: `linear-gradient(${angle}deg, transparent ${pos - band}%, rgba(${color},${opacity * 0.35}) ${pos - band * 0.35}%, rgba(${color},${opacity}) ${pos}%, rgba(${color},${opacity * 0.35}) ${pos + band * 0.35}%, transparent ${pos + band}%)`,
      }}
    />
  );
};

/** Lens flare at (x, y): bloom core, anamorphic streak, four-point glint and two ghosts. `p` 0..1 is its strength */
export const Flare: React.FC<{ x: number; y: number; p: number; size?: number; color?: string; rotate?: number; ghosts?: boolean }> = ({
  x,
  y,
  p,
  size = 1,
  color = '120,190,255',
  rotate = 0,
  ghosts = true,
}) => {
  if (p < 0.01) return null;
  const s = size;
  return (
    <div style={{ position: 'absolute', left: x, top: y, width: 0, height: 0, pointerEvents: 'none', mixBlendMode: 'screen' }}>
      {/* bloom core */}
      <div style={{ position: 'absolute', left: -110 * s, top: -110 * s, width: 220 * s, height: 220 * s, borderRadius: '50%', opacity: p, background: `radial-gradient(circle, rgba(255,255,255,0.95) 0%, rgba(${color},0.55) 18%, rgba(${color},0.12) 45%, transparent 70%)` }} />
      {/* anamorphic streak */}
      <div style={{ position: 'absolute', left: -700 * s, top: -2 * s, width: 1400 * s, height: 4 * s, opacity: p, background: `linear-gradient(90deg, transparent, rgba(${color},0.7) 30%, #fff 50%, rgba(${color},0.7) 70%, transparent)`, transform: `rotate(${rotate}deg)` }} />
      <div style={{ position: 'absolute', left: -520 * s, top: -14 * s, width: 1040 * s, height: 28 * s, opacity: p * 0.35, filter: `blur(${8 * s}px)`, background: `linear-gradient(90deg, transparent, rgba(${color},0.9) 50%, transparent)`, transform: `rotate(${rotate}deg)` }} />
      {/* four-point glint */}
      {[45, -45, 90].map((r, i) => (
        <div key={r} style={{ position: 'absolute', left: -(i === 2 ? 70 : 46) * s, top: -1.5 * s, width: (i === 2 ? 140 : 92) * s, height: 3 * s, opacity: p * (i === 2 ? 0.8 : 0.55), background: 'linear-gradient(90deg, transparent, #fff 50%, transparent)', transform: `rotate(${r}deg)` }} />
      ))}
      {ghosts &&
        [
          [-260, 46, 0.18],
          [-420, 18, 0.28],
        ].map(([dx, r, o], i) => (
          <div key={i} style={{ position: 'absolute', left: dx * s - r * s, top: -r * s + dx * 0.08 * s, width: r * 2 * s, height: r * 2 * s, borderRadius: '50%', opacity: p * o, border: `1px solid rgba(${color},0.8)`, background: `radial-gradient(circle, rgba(${color},0.25), transparent 70%)` }} />
        ))}
    </div>
  );
};

// ------------------------------------------------------------------------------------------------ particles

const SPARKLE = 'M0,-1 C0.12,-0.12 0.12,-0.12 1,0 C0.12,0.12 0.12,0.12 0,1 C-0.12,0.12 -0.12,0.12 -1,0 C-0.12,-0.12 -0.12,-0.12 0,-1 Z';

/** A seeded burst of sparkles and embers from (x, y), starting at frame `at` (in the current sequence) */
export const ParticleBurst: React.FC<{ x: number; y: number; at: number; count?: number; seed?: string; spread?: number; life?: number; size?: number; colors?: string[]; gravity?: number; ring?: boolean }> = ({
  x,
  y,
  at,
  count = 34,
  seed = 'pb',
  spread = 280,
  life = 40,
  size = 7,
  colors = ['#ffffff', C.blue, '#9fd0ff'],
  gravity = 40,
  ring = true,
}) => {
  const frame = useCurrentFrame();
  const k = frame - at;
  if (k < 0 || k > life * 1.4) return null;
  return (
    <svg width={2} height={2} style={{ position: 'absolute', left: x - 1, top: y - 1, overflow: 'visible', pointerEvents: 'none' }}>
      {ring && (
        <circle cx={1} cy={1} r={20 + easeOut(c01(k / 16)) * spread * 0.55} fill="none" stroke={colors[1] ?? '#fff'} strokeWidth={3 * (1 - c01(k / 16))} opacity={0.8 * (1 - c01(k / 16))} />
      )}
      {Array.from({ length: count }).map((_, i) => {
        const myLife = life * (0.6 + random(`${seed}-life-${i}`) * 0.6);
        const q = k / myLife;
        if (q > 1) return null;
        const a = random(`${seed}-a-${i}`) * Math.PI * 2;
        const d = spread * (0.35 + random(`${seed}-d-${i}`) * 0.75) * easeOut(c01(q));
        const px = 1 + Math.cos(a) * d;
        const py = 1 + Math.sin(a) * d + gravity * q * q;
        const star = random(`${seed}-s-${i}`) > 0.45;
        const sz = size * (0.4 + random(`${seed}-z-${i}`) * 0.9) * (1 - q * 0.6);
        const tw = 0.6 + 0.4 * Math.sin(k * 0.9 + i * 1.7);
        const o = (1 - q * q) * tw;
        const col = colors[Math.floor(random(`${seed}-c-${i}`) * colors.length)];
        return star ? (
          <path key={i} d={SPARKLE} transform={`translate(${px} ${py}) scale(${sz * 1.6}) rotate(${k * 6 + i * 20})`} fill={col} opacity={o} />
        ) : (
          <circle key={i} cx={px} cy={py} r={sz * 0.4} fill={col} opacity={o} />
        );
      })}
    </svg>
  );
};

/** Impact frame: a hard, short flash with a focus burst. Two frames of high contrast, then a fast decay */
export const ImpactFrame: React.FC<{ at: number; cx?: number; cy?: number; color?: string; strength?: number; lines?: boolean; seed?: string }> = ({
  at,
  cx = 960,
  cy = 540,
  color = '51,153,255',
  strength = 1,
  lines = true,
  seed = 'impact',
}) => {
  const frame = useCurrentFrame();
  const k = frame - at;
  if (k < 0 || k > 18) return null;
  const f = flash(frame, at, 0, 12) * strength;
  const hard = k < 2; // the impact frame itself
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <AbsoluteFill style={{ mixBlendMode: 'screen', opacity: f, background: `radial-gradient(42% 52% at ${(cx / 19.2).toFixed(1)}% ${(cy / 10.8).toFixed(1)}%, rgba(255,255,255,${hard ? 0.55 : 0.3}), rgba(${color},0.25) 45%, transparent 75%)` }} />
      {hard && <AbsoluteFill style={{ background: `rgba(${color},0.12)`, mixBlendMode: 'screen' }} />}
      {lines && <SpeedLines intensity={Math.min(0.75, f * 1.2)} cx={cx} cy={cy} inner={hard ? 160 : 260} seed={seed} count={80} />}
    </AbsoluteFill>
  );
};

// ------------------------------------------------------------------------------------------------ depth

/** Parallax bokeh in three depth layers; `push` dollies the camera (nearer layers move more) */
export const DepthField: React.FC<{ seed?: string; count?: number; opacity?: number; push?: number; color?: string; drift?: number }> = ({
  seed = 'df',
  count = 36,
  opacity = 1,
  push = 0,
  color = '120,180,255',
  drift = 1,
}) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', opacity }}>
      {[0, 1, 2].map((layer) => {
        const depth = [0.35, 0.7, 1.25][layer];
        return Array.from({ length: Math.round(count / 3) }).map((_, i) => {
          const id = `${seed}-${layer}-${i}`;
          const r = [3, 7, 16][layer] * (0.6 + random(`${id}-r`) * 0.8);
          const bx = random(`${id}-x`) * 2120 - 100;
          const by = random(`${id}-y`) * 1280 - 100;
          const x = (((bx + frame * 0.35 * depth * drift - 960) * (1 + push * depth) + 960) % 2120 + 2120) % 2120 - 100;
          const y = (by - frame * 0.12 * depth * drift - 540) * (1 + push * depth) + 540;
          const tw = 0.55 + 0.45 * Math.sin(frame * 0.05 * (1 + random(`${id}-t`)) + i);
          const o = [0.35, 0.22, 0.12][layer] * tw;
          return (
            <div
              key={id}
              style={{
                position: 'absolute',
                left: x - r,
                top: y - r,
                width: r * 2,
                height: r * 2,
                borderRadius: '50%',
                opacity: o,
                background: `radial-gradient(circle, rgba(${color},0.9), rgba(${color},0) 70%)`,
                filter: layer === 2 ? 'blur(3px)' : undefined,
              }}
            />
          );
        });
      })}
    </AbsoluteFill>
  );
};

// ------------------------------------------------------------------------------------------------ orbit, energy, ripple

/** A comet circling an ellipse centred on (0,0) of its parent: head at angle `head` (rad), tail `len` rad long */
export const OrbitTrail: React.FC<{ rx: number; ry: number; rot?: number; head: number; len?: number; opacity?: number; color?: string; width?: number }> = ({
  rx,
  ry,
  rot = -22,
  head,
  len = 2.4,
  opacity = 1,
  color = '#9fd0ff',
  width = 5,
}) => {
  if (opacity < 0.01) return null;
  const N = 60;
  const R = (rot * Math.PI) / 180;
  const pt = (a: number) => {
    const ex = Math.cos(a) * rx;
    const ey = Math.sin(a) * ry;
    return { x: ex * Math.cos(R) - ey * Math.sin(R), y: ex * Math.sin(R) + ey * Math.cos(R) };
  };
  const h = pt(head);
  return (
    <svg width={2} height={2} style={{ position: 'absolute', left: -1, top: -1, overflow: 'visible', pointerEvents: 'none', opacity }}>
      {Array.from({ length: N }).map((_, j) => {
        const q = j / N;
        const p = pt(head - len * q);
        return <circle key={j} cx={p.x + 1} cy={p.y + 1} r={width * (1 - q) * 0.7 + 0.4} fill={color} opacity={Math.pow(1 - q, 1.6) * 0.85} />;
      })}
      <circle cx={h.x + 1} cy={h.y + 1} r={width * 3.2} fill={color} opacity={0.25} />
      <circle cx={h.x + 1} cy={h.y + 1} r={width * 1.1} fill="#fff" />
    </svg>
  );
};

/** An SVG `<g>`: a connection that draws on (`draw` 0..1) and carries a travelling pulse of light (`pulse` 0..1, or null) */
export const EnergyLine: React.FC<{ x1: number; y1: number; x2: number; y2: number; draw?: number; pulse?: number | null; color?: string; width?: number; base?: number; seg?: number }> = ({
  x1,
  y1,
  x2,
  y2,
  draw = 1,
  pulse = null,
  color = C.blue,
  width = 2,
  base = 0.35,
  seg = 90,
}) => {
  const L = Math.hypot(x2 - x1, y2 - y1);
  const off = (q: number) => seg - q * (L + seg);
  return (
    <g>
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeOpacity={base} strokeWidth={width} strokeDasharray={`${L * draw} ${L}`} />
      {pulse !== null && pulse > 0 && pulse < 1 && draw > 0.99 && (
        <>
          <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeOpacity={0.35} strokeWidth={width * 6} strokeLinecap="round" strokeDasharray={`${seg} ${L + seg}`} strokeDashoffset={off(pulse)} />
          <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#e8f4ff" strokeWidth={width * 1.6} strokeLinecap="round" strokeDasharray={`${seg * 0.55} ${L + seg}`} strokeDashoffset={off(pulse) - seg * 0.45} />
        </>
      )}
    </g>
  );
};

/** Soft glow ripple where a click lands: `k` = frames since the click */
export const ClickRipple: React.FC<{ x: number; y: number; k: number; color?: string; life?: number }> = ({ x, y, k, color = '51,153,255', life = 28 }) => {
  if (k < 0 || k > life) return null;
  const q = k / life;
  return (
    <div style={{ position: 'absolute', left: x, top: y, width: 0, height: 0, pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', left: -46, top: -46, width: 92, height: 92, borderRadius: '50%', opacity: 0.5 * (1 - q), background: `radial-gradient(circle, rgba(${color},0.45), rgba(${color},0) 70%)` }} />
      {[0, 7].map((delay) => {
        const qq = c01((k - delay) / (life - delay));
        if (qq <= 0 || qq >= 1) return null;
        const r = 10 + easeOut(qq) * 52;
        return <div key={delay} style={{ position: 'absolute', left: -r, top: -r, width: r * 2, height: r * 2, borderRadius: '50%', border: `2px solid rgba(${color},${0.75 * (1 - qq)})`, boxShadow: `0 0 14px rgba(${color},${0.45 * (1 - qq)})` }} />;
      })}
    </div>
  );
};

// ------------------------------------------------------------------------------------------------ transitions

export type TransitionKind = 'fade' | 'whip' | 'zoom' | 'light' | 'slide';

/**
 * Style for a layer leaving (`k` 0 → 1 over its last frames) or arriving (`k` 1 → 0 over its first frames).
 * Whips smear sideways with motion blur and a chromatic edge; zooms fly through the camera; light wipes bloom out.
 */
export function transitionStyle(kind: TransitionKind, k: number, leaving: boolean): React.CSSProperties {
  if (k <= 0) return {};
  const side = leaving ? -1 : 1;
  switch (kind) {
    case 'whip': {
      const e = leaving ? easeIn(k) : 1 - easeOut(1 - k);
      return {
        transform: `translateX(${side * e * 820}px) skewX(${-side * e * 8}deg)`,
        filter: `blur(${(e * 22).toFixed(1)}px) ${chroma(e * 14)}`,
        opacity: 1 - Math.pow(k, 3),
      };
    }
    case 'zoom': {
      const e = leaving ? easeIn(k) : k;
      return {
        transform: leaving ? `scale(${1 + e * 2.2})` : `scale(${1 - e * 0.22})`,
        filter: `blur(${(e * (leaving ? 18 : 10)).toFixed(1)}px) ${chroma(e * 8)}`,
        opacity: leaving ? 1 - Math.pow(k, 2) : 1 - k,
      };
    }
    case 'light':
      return {
        transform: `scale(${1 + (leaving ? 0.05 : -0.04) * k})`,
        filter: `brightness(${(1 + k * 1.6).toFixed(2)}) blur(${(k * 6).toFixed(1)}px)`,
        opacity: 1 - k,
      };
    case 'slide':
      return { transform: `translateX(${side * easeIn(k) * 90}px)`, filter: `blur(${(k * 6).toFixed(1)}px)`, opacity: 1 - k };
    default:
      return { opacity: 1 - k };
  }
}

/** The overlay that sells a cut: streaks for whips, a focus burst for zooms, a light band for wipes. `q` -1 → 1 around the cut */
export const TransitionFx: React.FC<{ kind: TransitionKind; q: number }> = ({ kind, q }) => {
  const env = Math.max(0, 1 - Math.abs(q));
  if (env <= 0) return null;
  if (kind === 'whip')
    return (
      <AbsoluteFill style={{ pointerEvents: 'none' }}>
        <Streaks intensity={env * 0.9} dir={-1} seed="whip" />
        <AbsoluteFill style={{ mixBlendMode: 'screen', opacity: env * 0.35, background: 'linear-gradient(90deg, transparent, rgba(120,190,255,0.6) 50%, transparent)' }} />
      </AbsoluteFill>
    );
  if (kind === 'zoom')
    return (
      <AbsoluteFill style={{ pointerEvents: 'none' }}>
        <SpeedLines intensity={env * 0.75} inner={220 + (q + 1) * 160} seed="zoomthru" />
        <AbsoluteFill style={{ mixBlendMode: 'screen', opacity: Math.pow(env, 3) * 0.55, background: 'radial-gradient(40% 40% at 50% 50%, rgba(255,255,255,0.7), rgba(51,153,255,0.25) 50%, transparent 75%)' }} />
      </AbsoluteFill>
    );
  if (kind === 'light')
    return (
      <AbsoluteFill style={{ pointerEvents: 'none' }}>
        <LightSweep p={(q + 1) / 2} band={18} opacity={0.42 * env + 0.1} color="170,210,255" />
        <Flare x={interpolate(q, [-1, 1], [200, 1720])} y={interpolate(q, [-1, 1], [760, 320])} p={env * 0.8} size={0.9} ghosts={false} />
      </AbsoluteFill>
    );
  if (kind === 'slide') return <AbsoluteFill style={{ pointerEvents: 'none' }}><LightSweep p={(q + 1) / 2} band={20} opacity={0.12 * env} /></AbsoluteFill>;
  return null;
};
