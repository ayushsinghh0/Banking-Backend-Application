import React from 'react';
import { AbsoluteFill, Freeze, getStaticFiles, interpolate, OffthreadVideo, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { C, FONT, MONO } from '../theme';
import type { MotionItem, TitleItem, Word } from '../types';
import { LogoReveal, BrandMark } from './Brand';
import { Captions } from './Captions';
import { bloom, DepthField, EnergyLine, Flare, flash, ImpactFrame, LightSweep, OrbitTrail, ParticleBurst, shake, SpeedLines, Streaks } from './Fx';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const easeOut3 = (x: number) => 1 - Math.pow(1 - x, 3);

/** Seconds into the voice when the first word matching `re` is spoken (fallback: `dflt`) */
function at(words: Word[] | null, re: RegExp, dflt = 0, nth = 0): number {
  const hits = (words ?? []).filter((w) => re.test(w.w.toLowerCase().replace(/[^a-z0-9]/g, '')));
  return hits[nth]?.s ?? dflt;
}

function useT(item: MotionItem) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const voice = item.voiceAt - item.from;
  /** frame (in this sequence) at which the voice reaches `s` seconds */
  const fAt = (s: number) => Math.round(voice + s * fps);
  return { frame, fps, t: (frame - voice) / fps, fAt };
}

/** A short safety fade: the film's own transitions (Film.tsx) carry each beat out */
const fadeOut = (frame: number, dur: number) => interpolate(frame, [dur - 4, dur], [1, 0], clamp);

/** Glow envelope in voice seconds: snaps on at `s`, decays over ~0.9 s */
const lit = (t: number, s: number) => flash(t * 30, s * 30, 2, 28);

/** Text with a light sheen crossing it as `p` goes 0 → 1 */
const Sheen: React.FC<{ p: number; style: React.CSSProperties; children: React.ReactNode; color?: string }> = ({ p, style, children, color = 'rgba(190,225,255,0.95)' }) => (
  <div style={{ position: 'relative', ...style }}>
    {children}
    {p > 0 && p < 1 && (
      <div
        aria-hidden
        style={{
          position: 'absolute',
          inset: 0,
          color: 'transparent',
          backgroundImage: `linear-gradient(100deg, transparent ${p * 150 - 40}%, ${color} ${p * 150 - 22}%, transparent ${p * 150 - 4}%)`,
          WebkitBackgroundClip: 'text',
          backgroundClip: 'text',
        }}
      >
        {children}
      </div>
    )}
  </div>
);

/** Big words that snap in exactly as they are spoken; accent words land with an impact */
const Kinetic: React.FC<{ item: MotionItem; size?: number; accent?: RegExp; maxWidth?: number }> = ({ item, size = 92, accent, maxWidth = 1500 }) => {
  const { frame, fps, fAt } = useT(item);
  const words = item.words ?? item.say.split(' ').map((w, i) => ({ w, s: i * 0.3, e: i * 0.3 + 0.3 }));
  const hot = words.map((w) => !!accent?.test(w.w.toLowerCase().replace(/[^a-z]/g, '')));
  // the strongest recent accent drives the frame-wide energy
  let energy = 0;
  let sx = 0;
  let sy = 0;
  words.forEach((w, i) => {
    if (!hot[i]) return;
    const land = fAt(w.s) + 2;
    energy = Math.max(energy, flash(frame, land, 1, 14));
    const s = shake(frame, land, 4, 10, `${item.id}-${i}`);
    sx += s.x;
    sy += s.y;
  });
  return (
    <AbsoluteFill style={{ opacity: fadeOut(frame, item.dur) }}>
      <DepthField seed={`k-${item.id}`} push={frame / 900} opacity={0.8} />
      <SpeedLines intensity={energy * 0.32} inner={420} seed={`k-sl-${item.id}`} color="#bfe0ff" />
      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', transform: `translate(${sx}px, ${sy}px)` }}>
        <div style={{ maxWidth, textAlign: 'center', fontFamily: FONT, fontSize: size, fontWeight: 660, letterSpacing: '-0.035em', lineHeight: 1.1, color: C.ink }}>
          {words.map((w, i) => {
            const s = spring({ frame: frame - (fAt(w.s) - 3), fps, config: hot[i] ? { damping: 11, stiffness: 260, mass: 0.7 } : { damping: 16, stiffness: 220, mass: 0.6 } });
            const o = Math.min(1, s * 2.2);
            const scale = hot[i] ? 1.55 - 0.55 * s : 1.18 - 0.18 * s;
            const g = hot[i] ? flash(frame, fAt(w.s) + 2, 1, 22) : 0;
            return (
              <span
                key={i}
                style={{
                  position: 'relative',
                  display: 'inline-block',
                  opacity: o,
                  transform: `translateY(${(1 - Math.min(1, s)) * 22}px) scale(${scale})`,
                  filter: `blur(${(Math.max(0, 1 - s) * 10).toFixed(1)}px) ${bloom(hot[i] ? 0.25 + g * 0.9 : 0, 'rgba(51,153,255,0.8)', 14)}`,
                  color: hot[i] ? C.blue : C.ink,
                  marginRight: '0.25em',
                }}
              >
                {w.w}
                {hot[i] && (
                  <span style={{ position: 'absolute', left: '50%', top: '50%', width: 0, height: 0 }}>
                    <ParticleBurst x={0} y={0} at={fAt(w.s) + 2} seed={`kw-${item.id}-${i}`} count={18} spread={size * 2.2} life={30} size={6} ring={false} />
                  </span>
                )}
              </span>
            );
          })}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ------------------------------------------------------------------------------------------------ opening

const ROLES = [
  { k: 'customers', label: 'Customers', sub: 'Open accounts, pay, save', icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0' },
  { k: 'branch', label: 'Branch staff', sub: 'Cash, checks, approvals', icon: 'M3 10h18M5 10v8m4-8v8m6-8v8m4-8v8M3 20h18M12 3l9 5H3l9-5Z' },
  { k: 'safe', label: 'The security team', sub: 'Fraud, audit, control', icon: 'M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6l8-3Zm-3 9 2 2 4-4' },
];

const Roles: React.FC<{ item: MotionItem }> = ({ item }) => {
  const { frame, fps, t, fAt } = useT(item);
  const starts = [at(item.words, /customers/, 1.6), at(item.words, /branch/, 2.4), at(item.words, /team|keeps/, 3.4)];
  return (
    <AbsoluteFill style={{ opacity: fadeOut(frame, item.dur) }}>
      <DepthField seed="roles" push={frame / 1200} opacity={0.7} />
      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center' }}>
        <div style={{ fontFamily: FONT, color: C.muted, fontSize: 34, fontWeight: 500, marginBottom: 56, opacity: interpolate(t, [0, 0.6], [0, 1], clamp) }}>A complete digital bank, for</div>
        <div style={{ display: 'flex', gap: 40 }}>
          {ROLES.map((r, i) => {
            const s = spring({ frame: frame - fAt(starts[i] - 0.15), fps, config: { damping: 16, stiffness: 120 } });
            const g = flash(frame, fAt(starts[i]) + 3, 2, 26);
            const sweep = interpolate(frame, [fAt(starts[i]), fAt(starts[i]) + 22], [0, 1], clamp);
            return (
              <div
                key={r.k}
                style={{
                  position: 'relative',
                  overflow: 'hidden',
                  width: 400,
                  padding: '44px 36px',
                  borderRadius: 28,
                  background: C.card,
                  border: `1px solid ${g > 0.05 ? `rgba(51,153,255,${0.25 + g * 0.6})` : C.hairline}`,
                  boxShadow: `0 0 ${50 * g}px rgba(51,153,255,${0.35 * g})`,
                  fontFamily: FONT,
                  opacity: Math.min(1, s),
                  transform: `translateY(${(1 - s) * 50}px) scale(${0.92 + 0.08 * s})`,
                }}
              >
                <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke={C.blue} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" style={{ filter: bloom(0.2 + g, 'rgba(51,153,255,0.8)', 8) || undefined }}>
                  <path d={r.icon} />
                </svg>
                <div style={{ color: C.ink, fontSize: 40, fontWeight: 650, letterSpacing: '-0.02em', marginTop: 26 }}>{r.label}</div>
                <div style={{ color: C.muted, fontSize: 24, marginTop: 10 }}>{r.sub}</div>
                <LightSweep p={sweep} band={22} opacity={0.18} />
              </div>
            );
          })}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const WALL = ['aarav-2', 'transfer-3', 'kyc-2', 'sphere-4', 'overview-1', 'withdraw-1', 'addmoney-3', 'twofactor-2', 'fraud-1'];
const WALL_SPARE = ['deposit-2', 'payees-1', 'profile-2', 'accounts-3', 'balance-1', 'cashcode-2', 'signin-1', 'float-2', 'register-2'];

/** A slow drifting wall of real screens from the film (any clip not recorded yet is swapped for one that is) */
const Wall: React.FC<{ item: MotionItem }> = ({ item }) => {
  const { frame } = useT(item);
  const have = new Set(getStaticFiles().map((f) => f.name));
  const ok = (id: string) => have.size === 0 || have.has(`clips/wall/${id}.mp4`);
  const spare = WALL_SPARE.filter((id) => ok(id) && !WALL.includes(id));
  const ids = WALL.map((id) => (ok(id) ? id : (spare.shift() ?? 'aarav-2')));
  const drift = frame * 0.6;
  return (
    <AbsoluteFill style={{ opacity: Math.min(interpolate(frame, [0, 16], [0, 1], clamp), fadeOut(frame, item.dur)) }}>
      <div style={{ position: 'absolute', left: -260, top: -180, width: 2600, transform: `perspective(2200px) rotateX(18deg) rotateZ(-8deg) translateX(${-drift}px)`, display: 'grid', gridTemplateColumns: 'repeat(3, 760px)', gap: 36 }}>
        {ids.map((id, i) => (
          <div key={`${id}-${i}`} style={{ width: 760, height: 475, borderRadius: 18, overflow: 'hidden', boxShadow: '0 30px 80px rgba(0,0,0,0.5)', border: `1px solid ${C.hairline}` }}>
            {/* small 20 s proxies (last frame held), so nine videos stay light to decode */}
            <Freeze frame={Math.max(0, Math.min(frame, 590))}>
              <OffthreadVideo src={staticFile(`clips/wall/${id}.mp4`)} muted style={{ width: 760, height: 475 }} />
            </Freeze>
          </div>
        ))}
      </div>
      <AbsoluteFill style={{ background: 'radial-gradient(60% 60% at 50% 50%, rgba(6,7,10,0.35), rgba(6,7,10,0.85))' }} />
      {/* a near layer of light drifting faster than the wall: parallax depth */}
      <DepthField seed="wall-near" count={24} drift={-2.4} opacity={0.9} />
      <Captions words={item.words} offset={item.voiceAt - item.from} bottom={70} />
    </AbsoluteFill>
  );
};

const Logo: React.FC<{ item: MotionItem }> = ({ item }) => {
  const { frame } = useT(item);
  const delay = Math.round(item.voiceAt - item.from) - 4;
  const glow = interpolate(frame, [0, 40, item.dur], [0, 1, 0.6], clamp);
  const hit = delay + 22;
  const s = shake(frame, hit, 4, 12, 'logo');
  return (
    <AbsoluteFill style={{ opacity: fadeOut(frame, item.dur) }}>
      <DepthField seed="logo" push={frame / 500} opacity={0.9} />
      <AbsoluteFill style={{ background: `radial-gradient(30% 30% at 50% 50%, rgba(51,153,255,${0.25 * glow}), transparent 70%)` }} />
      <ImpactFrame at={hit} strength={0.7} seed="logo-impact" />
      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', transform: `translate(${s.x}px, ${s.y}px)` }}>
        <LogoReveal delay={delay} fx />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ------------------------------------------------------------------------------------------------ chapter card

export const TitleCard: React.FC<{ item: TitleItem }> = ({ item }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const HIT = 9; // the frame the number lands
  const s = spring({ frame: frame - 8, fps, config: { damping: 200 }, durationInFrames: 20 });
  const s2 = spring({ frame: frame - 16, fps, config: { damping: 200 }, durationInFrames: 24 });
  const line = interpolate(frame, [12, 44], [0, 1], { ...clamp, easing: easeOut3 });
  const sh = shake(frame, HIT, 6, 12, `ch${item.number}`);
  // the number slams in from the camera, leaving a smear of after-images
  const numScale = (f: number) => (f < 3 ? 2.8 : f < HIT ? interpolate(f, [3, HIT], [2.8, 1], { ...clamp, easing: (x) => x * x }) : 1 + 0.035 * flash(f, HIT, 0, 8) + (f - HIT) * 0.0006);
  // on hard at the impact, then it settles back to a quiet outline so a long title always reads over it
  const numOn = interpolate(frame, [2, 5, HIT + 8, HIT + 34], [0, 1, 1, 0.5], clamp);
  const streak = interpolate(frame, [0, 8, 30], [0.85, 0.7, 0.06], clamp);
  const label = `${item.number}`;
  const NUM: React.CSSProperties = { position: 'absolute', right: 200, top: '50%', marginTop: -270, fontFamily: FONT, fontSize: 480, fontWeight: 800, letterSpacing: '-0.06em', lineHeight: 1.1 };
  return (
    <AbsoluteFill style={{ opacity: fadeOut(frame, item.dur), fontFamily: FONT }}>
      <DepthField seed={`ch-${item.number}`} push={frame / 600} opacity={0.8} />
      <Streaks intensity={streak} dir={-1} seed={`ch-st-${item.number}`} color="#a8d4ff" />
      <ImpactFrame at={HIT} cx={1500} cy={540} strength={0.75} seed={`ch-imp-${item.number}`} />
      <AbsoluteFill style={{ transform: `translate(${sh.x}px, ${sh.y}px)` }}>
        {/* kinetic chapter number */}
        {[3, 2, 1].map((lag) =>
          frame - lag >= 3 && frame < HIT + 3 ? (
            <div key={lag} style={{ ...NUM, color: 'transparent', WebkitTextStroke: '2px rgba(51,153,255,0.5)', opacity: (0.35 / lag) * numOn, transform: `scale(${numScale(frame - lag)})`, transformOrigin: '60% 50%' }}>
              {label}
            </div>
          ) : null,
        )}
        <div
          style={{
            ...NUM,
            color: 'rgba(255,255,255,0.05)',
            WebkitTextStroke: '2px rgba(90,170,255,0.55)',
            opacity: numOn,
            transform: `scale(${numScale(frame)})`,
            transformOrigin: '60% 50%',
            filter: bloom(0.12 + 0.6 * flash(frame, HIT, 0, 16), 'rgba(51,153,255,0.7)', 18) || undefined,
          }}
        >
          {label}
        </div>
        <AbsoluteFill style={{ justifyContent: 'center', paddingLeft: 260 }}>
          <div style={{ color: C.blue, fontSize: 30, fontWeight: 600, letterSpacing: '0.12em', opacity: s, transform: `translateX(${(1 - s) * 120}px)` }}>CHAPTER {String(item.number).padStart(2, '0')}</div>
          <div style={{ position: 'relative', width: 640 * line, height: 2, background: `linear-gradient(90deg, ${C.blue}, rgba(51,153,255,0.2))`, margin: '26px 0 30px' }}>
            <Flare x={640 * line} y={1} p={Math.sin(Math.PI * line) * 0.7} size={0.45} ghosts={false} />
          </div>
          <Sheen
            p={interpolate(frame, [34, 66], [0, 1], clamp)}
            style={{
              color: C.ink,
              fontSize: 132,
              fontWeight: 680,
              letterSpacing: '-0.045em',
              lineHeight: 1,
              opacity: Math.min(1, s * 1.5),
              transform: `translateX(${(1 - s) * 220}px) skewX(${(1 - s) * -14}deg)`,
              filter: `blur(${((1 - s) * 12).toFixed(1)}px)`,
              alignSelf: 'flex-start',
            }}
          >
            {item.title}
          </Sheen>
          <div style={{ color: C.muted, fontSize: 40, fontWeight: 450, marginTop: 28, opacity: s2, transform: `translateY(${(1 - s2) * 20}px)` }}>{item.subtitle}</div>
        </AbsoluteFill>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ------------------------------------------------------------------------------------------------ under the hood

const Panel: React.FC<{ item: MotionItem; eyebrow: string; title: string; children: React.ReactNode }> = ({ item, eyebrow, title, children }) => {
  const { frame, fps } = useT(item);
  const s = spring({ frame, fps, config: { damping: 200 }, durationInFrames: 22 });
  return (
    <AbsoluteFill style={{ opacity: Math.min(s, fadeOut(frame, item.dur)), fontFamily: FONT }}>
      <DepthField seed={`p-${item.id}`} count={24} opacity={0.55} push={frame / 1500} />
      <div style={{ position: 'absolute', left: 140, top: 96 }}>
        <div style={{ color: C.blue, fontSize: 24, fontWeight: 600, letterSpacing: '0.14em' }}>{eyebrow}</div>
        <Sheen p={interpolate(frame, [10, 40], [0, 1], clamp)} style={{ color: C.ink, fontSize: 64, fontWeight: 680, letterSpacing: '-0.035em', marginTop: 12, transform: `translateY(${(1 - s) * 16}px)` }}>
          {title}
        </Sheen>
      </div>
      <div style={{ position: 'absolute', left: 140, right: 140, top: 270, bottom: 150 }}>{children}</div>
      <Captions words={item.words} offset={item.voiceAt - item.from} bottom={44} />
    </AbsoluteFill>
  );
};

const pop = (t: number, start: number) => interpolate(t, [start - 0.1, start + 0.3], [0, 1], { ...clamp, easing: easeOut3 });
/** A card's glow: on when it lights up, settling to a faint steady halo */
const glowCss = (g: number, rgb = '51,153,255') => (g > 0.02 ? `0 0 ${(46 * g).toFixed(0)}px rgba(${rgb},${(0.5 * g).toFixed(2)}), inset 0 0 ${(24 * g).toFixed(0)}px rgba(${rgb},${(0.18 * g).toFixed(2)})` : 'none');

const SERVICES = [
  ['identity', 'Identity', /identity/],
  ['customers', 'Customers', /customers/],
  ['accounts', 'Accounts', /accounts/],
  ['ledger', 'Ledger', /ledger/],
  ['payments', 'Payments', /payments/],
  ['assistant', 'Assistant', /assistant/],
  ['realtime', 'Live updates', /live|updates/],
  ['notify', 'Notifications', /notifications/],
  ['fraud', 'Fraud', /fraud/],
] as const;

const Architecture: React.FC<{ item: MotionItem }> = ({ item }) => {
  const { t, fAt } = useT(item);
  const gwAt = at(item.words, /gateway/, 7);
  const gw = pop(t, gwAt);
  const gwG = lit(t, gwAt);
  return (
    <Panel item={item} eyebrow="ARCHITECTURE" title="Ten independent services">
      <div style={{ position: 'absolute', left: 0, right: 0, top: 0, display: 'flex', justifyContent: 'center' }}>
        <div style={{ padding: '20px 60px', borderRadius: 18, border: `2px solid ${C.blue}`, background: 'rgba(51,153,255,0.12)', color: C.ink, fontSize: 32, fontWeight: 650, opacity: gw, transform: `scale(${0.9 + 0.1 * gw + 0.04 * gwG})`, boxShadow: `0 0 ${40 * gw + 60 * gwG}px rgba(51,153,255,${0.35 + 0.3 * gwG})` }}>
          API gateway <span style={{ color: C.muted, fontWeight: 450, fontSize: 24 }}>· TLS · rate limits · auto-ban</span>
        </div>
      </div>
      <ParticleBurst x={820} y={40} at={fAt(gwAt) + 3} seed="gw" count={30} spread={300} />
      <svg style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', overflow: 'visible' }}>
        {SERVICES.map((s, i) => {
          const cx = (i % 5) * 330 + (i >= 5 ? 165 : 0) + 145;
          const y = i < 5 ? 210 : 390;
          const on = at(item.words, s[2], 1 + i * 0.5);
          // after the gateway appears, light keeps flowing down to every service
          const q = t - gwAt - 0.2;
          const pulse = q > 0 && t > on ? (((q * 0.7 + i * 0.137) % 1) + 1) % 1 : null;
          return <EnergyLine key={i} x1={820} y1={80} x2={cx} y2={y} draw={gw} pulse={pulse} width={1.6} base={0.3} seg={70} />;
        })}
      </svg>
      {SERVICES.map(([k, label, re], i) => {
        const s = at(item.words, re, 1 + i * 0.5);
        const p = pop(t, s);
        const g = Math.max(lit(t, s), 0.15 * p + 0.35 * gwG);
        const x = (i % 5) * 330 + (i >= 5 ? 165 : 0);
        const y = i < 5 ? 210 : 390;
        return (
          <div
            key={k}
            style={{
              position: 'absolute',
              left: x,
              top: y,
              width: 290,
              padding: '22px 0',
              textAlign: 'center',
              borderRadius: 18,
              // opaque, so the energy lines to the second row pass behind the first
              background: `linear-gradient(${C.card}, ${C.card}), #0b0e14`,
              border: `1px solid ${p > 0.9 ? `rgba(51,153,255,${0.4 + 0.5 * g})` : C.hairline}`,
              boxShadow: glowCss(g),
              color: C.ink,
              fontSize: 28,
              fontWeight: 600,
              opacity: p,
              transform: `translateY(${(1 - p) * 24}px) scale(${1 + 0.04 * lit(t, s)})`,
            }}
          >
            {label}
          </div>
        );
      })}
    </Panel>
  );
};

const Ledger: React.FC<{ item: MotionItem }> = ({ item }) => {
  const { t, fAt } = useT(item);
  const leave = at(item.words, /leaves/, 2.5);
  const arrive = at(item.words, /another/, 4);
  const inout = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
  const mv = (tt: number) => interpolate(tt, [leave, arrive], [0, 1], { ...clamp, easing: inout });
  const move = mv(t);
  const speed = Math.abs(mv(t) - mv(t - 0.1)) * 10; // track widths per second
  const okAt = at(item.words, /reconciled/, 6);
  const ok = pop(t, okAt);
  const edit = pop(t, at(item.words, /never/, 8));
  const landed = lit(t, arrive);
  const box = (title: string, delta: string, color: string, g: number) => (
    <div style={{ width: 460, padding: 34, borderRadius: 24, background: C.card, border: `1px solid ${g > 0.05 ? `rgba(48,209,88,${0.3 + 0.5 * g})` : C.hairline}`, boxShadow: glowCss(g, '48,209,88') }}>
      <div style={{ color: C.muted, fontSize: 24 }}>{title}</div>
      <div style={{ color, fontSize: 54, fontWeight: 680, marginTop: 10, fontFamily: MONO, opacity: move > 0.98 ? 1 : 0.25 }}>{delta}</div>
    </div>
  );
  return (
    <Panel item={item} eyebrow="THE LEDGER" title="Double-entry, like a real bank">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 40 }}>
        {box('Aarav · Savings', '− ₹2,000', C.ink, 0)}
        <div style={{ flex: 1, position: 'relative', height: 10, margin: '0 30px', background: 'rgba(255,255,255,0.08)', borderRadius: 5 }}>
          {/* the lit path behind the coin */}
          <div style={{ position: 'absolute', left: 0, top: 3, height: 4, width: `${move * 100}%`, borderRadius: 2, background: `linear-gradient(90deg, rgba(51,153,255,0.05), ${C.blue})`, boxShadow: `0 0 16px rgba(51,153,255,0.6)` }} />
          {/* after-images while it is moving fast */}
          {[0.1, 0.06, 0.03].map((d, j) =>
            speed > 0.3 ? (
              <div key={j} style={{ position: 'absolute', left: `${Math.max(0, move - d * speed) * 100}%`, top: -27, marginLeft: -32, width: 64, height: 64, borderRadius: 32, background: C.blue, opacity: 0.12 * (3 - j) * Math.min(1, speed) }} />
            ) : null,
          )}
          <div style={{ position: 'absolute', left: `${move * 100}%`, top: -27, marginLeft: -32, width: 64, height: 64, borderRadius: 32, background: C.blue, color: '#fff', fontSize: 34, fontWeight: 700, fontFamily: MONO, zIndex: 2, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: `0 0 ${40 + 30 * speed}px rgba(51,153,255,0.7)` }}>₹</div>
          <div style={{ position: 'absolute', left: '100%', top: 5, zIndex: 1 }}>
            <ParticleBurst x={0} y={0} at={fAt(arrive) + 2} seed="ledger-land" count={26} spread={200} colors={['#ffffff', C.green, '#a6f0b8']} />
          </div>
        </div>
        {box('Ananya · Savings', '+ ₹2,000', C.green, landed)}
      </div>
      <div style={{ display: 'flex', gap: 40, marginTop: 80, justifyContent: 'center' }}>
        <div style={{ opacity: ok, transform: `scale(${0.9 + 0.1 * ok})`, padding: '18px 34px', borderRadius: 999, background: 'rgba(48,209,88,0.12)', border: '1px solid rgba(48,209,88,0.4)', color: C.green, fontSize: 30, fontWeight: 600, fontFamily: MONO, boxShadow: glowCss(lit(t, okAt), '48,209,88') }}>Σ debits = Σ credits ✓</div>
        <div style={{ opacity: edit, transform: `scale(${0.9 + 0.1 * edit})`, padding: '18px 34px', borderRadius: 999, background: 'rgba(255,69,58,0.10)', border: '1px solid rgba(255,69,58,0.35)', color: '#ff8a80', fontSize: 30, fontWeight: 600 }}>UPDATE balance = … &nbsp;✕ not possible</div>
      </div>
    </Panel>
  );
};

const Idempotency: React.FC<{ item: MotionItem }> = ({ item }) => {
  const { t, frame, fAt } = useT(item);
  const fire = at(item.words, /fired/, 6);
  const result = at(item.words, /exactly/, 9);
  const g = lit(t, result);
  const sh = shake(frame, fAt(result) + 2, 4, 10, 'idem');
  return (
    <Panel item={item} eyebrow="IDEMPOTENCY" title="A double tap never pays twice">
      <div style={{ display: 'flex', alignItems: 'center', gap: 80, marginTop: 20 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {Array.from({ length: 10 }).map((_, i) => {
            const p = pop(t, fire + i * 0.06);
            const done = t > result;
            const win = i === 3;
            const head = Math.min(1, Math.max(0, (t - fire - i * 0.06) * 2.2));
            return (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 16, opacity: p, fontFamily: MONO, fontSize: 22, color: C.muted }}>
                <span>POST /transfers · Idempotency-Key: 7f3a…</span>
                <span style={{ position: 'relative', width: 300 * p, height: 2, background: done ? (win ? C.green : 'rgba(255,255,255,0.15)') : C.blue, boxShadow: done && win ? `0 0 ${10 + 20 * g}px ${C.green}` : 'none' }}>
                  {!done && head > 0 && head < 1 && <span style={{ position: 'absolute', left: `${head * 100}%`, top: -3, width: 26, height: 8, marginLeft: -26, borderRadius: 4, background: 'linear-gradient(90deg, transparent, #e8f4ff)', boxShadow: `0 0 12px ${C.blue}` }} />}
                </span>
                <span style={{ opacity: done ? 1 : 0, color: win ? C.green : C.faint, fontWeight: 600, filter: win ? bloom(g * 0.8, 'rgba(48,209,88,0.8)', 10) || undefined : undefined }}>{win ? '201 transfer made' : 'same result, replayed'}</span>
              </div>
            );
          })}
        </div>
      </div>
      <div style={{ position: 'absolute', right: 0, top: 120, textAlign: 'right', opacity: pop(t, result), transform: `translate(${sh.x}px, ${sh.y}px) scale(${1 + 0.06 * g})`, transformOrigin: '100% 50%' }}>
        <div style={{ fontSize: 150, fontWeight: 750, color: C.ink, letterSpacing: '-0.05em', lineHeight: 1, filter: bloom(0.2 + g, 'rgba(51,153,255,0.75)', 16) || undefined }}>10 → 1</div>
        <div style={{ fontSize: 30, color: C.muted, marginTop: 14 }}>identical requests → one transfer</div>
      </div>
      <ParticleBurst x={1610} y={195} at={fAt(result) + 2} seed="idem" count={34} spread={260} ring={false} />
    </Panel>
  );
};

const Kafka: React.FC<{ item: MotionItem }> = ({ item }) => {
  const { t, frame, fAt } = useT(item);
  const off = at(item.words, /switched/, 4);
  const back = at(item.words, /arrived|came/, 9);
  const down = t > off && t < back;
  const queued = down ? Math.min(6, Math.floor((t - off) * 2.2)) : t >= back ? Math.max(0, 6 - Math.floor((t - back) * 6)) : 0;
  const cut = lit(t, off);
  const up = lit(t, back);
  const flow = (frame % 24) / 24;
  return (
    <Panel item={item} eyebrow="EVENTS" title="Kafka, with a transactional outbox">
      <div style={{ display: 'flex', alignItems: 'center', gap: 50, marginTop: 50 }}>
        <div style={{ width: 330, padding: 30, borderRadius: 22, background: C.card, border: `1px solid ${C.hairline}`, color: C.ink, fontSize: 30, fontWeight: 600 }}>
          Transfer
          <div style={{ fontSize: 22, color: C.green, marginTop: 10, fontWeight: 500 }}>✓ committed</div>
        </div>
        <div style={{ width: 360, padding: 30, borderRadius: 22, background: C.card, border: `1px solid ${C.hairline}`, color: C.ink, fontSize: 30, fontWeight: 600 }}>
          Outbox table
          <div style={{ display: 'flex', gap: 8, marginTop: 16, height: 30 }}>
            {Array.from({ length: queued }).map((_, i) => (
              <div key={i} style={{ width: 30, height: 30, borderRadius: 8, background: C.amber, boxShadow: `0 0 ${8 + 8 * Math.sin(frame * 0.25 + i)}px rgba(255,179,64,0.55)` }} />
            ))}
          </div>
        </div>
        <svg width="140" height="40" style={{ overflow: 'visible' }}>
          {down ? (
            <line x1="0" y1="20" x2="140" y2="20" stroke={C.red} strokeWidth="3" strokeDasharray="10 8" opacity={0.5 + 0.5 * (Math.floor(frame / 3) % 2)} />
          ) : (
            <>
              <EnergyLine x1={0} y1={20} x2={140} y2={20} pulse={t > 0.3 ? flow : null} width={3} base={0.55} seg={50} />
              <EnergyLine x1={0} y1={20} x2={140} y2={20} pulse={t > 0.3 ? (flow + 0.5) % 1 : null} width={3} base={0} seg={50} />
            </>
          )}
        </svg>
        <div style={{ position: 'relative', width: 330, padding: 30, borderRadius: 22, border: `2px solid ${down ? C.red : C.blue}`, background: down ? 'rgba(255,69,58,0.10)' : 'rgba(51,153,255,0.10)', color: C.ink, fontSize: 30, fontWeight: 600, boxShadow: down ? glowCss(cut, '255,69,58') : glowCss(Math.max(0.2, up)) }}>
          Kafka
          <div style={{ fontSize: 22, marginTop: 10, fontWeight: 500, color: down ? C.red : C.green }}>{down ? '● offline' : '● online'}</div>
          <div style={{ position: 'absolute', left: '50%', top: '50%' }}>
            <ParticleBurst x={0} y={0} at={fAt(back) + 1} seed="kafka-up" count={26} spread={220} colors={['#ffffff', C.green, C.blue]} />
          </div>
        </div>
      </div>
      <div style={{ marginTop: 60, display: 'flex', gap: 30, opacity: pop(t, at(item.words, /kept/, 6)) }}>
        <div style={{ padding: '16px 28px', borderRadius: 999, background: 'rgba(48,209,88,0.12)', color: C.green, fontSize: 28, fontWeight: 600, boxShadow: glowCss(lit(t, at(item.words, /kept/, 6)), '48,209,88') }}>Transfers kept working</div>
        <div style={{ padding: '16px 28px', borderRadius: 999, background: 'rgba(51,153,255,0.12)', color: C.blue, fontSize: 28, fontWeight: 600, opacity: pop(t, back), boxShadow: glowCss(up) }}>Every email delivered, once</div>
      </div>
    </Panel>
  );
};

const LAYERS: [string, RegExp][] = [
  ['Two-factor & step-up codes', /two|step/],
  ['Four-eyes approvals', /four/],
  ['Blind cash counts', /blind/],
  ['Payee cooling-off', /cooling|payee/],
  ['Rate limits & auto-bans at the edge', /rate|bans/],
  ['Hash-chained audit trail', /audit|hash/],
];

const Security: React.FC<{ item: MotionItem }> = ({ item }) => {
  const { t } = useT(item);
  return (
    <Panel item={item} eyebrow="SECURITY" title="Layer upon layer">
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, marginTop: 20 }}>
        {LAYERS.map(([label, re], i) => {
          const s = at(item.words, re, 1 + i);
          const p = pop(t, s);
          const g = lit(t, s);
          const ring = Math.min(1, Math.max(0, (t - s) / 0.7));
          return (
            <div
              key={label}
              style={{
                position: 'relative',
                overflow: 'hidden',
                display: 'flex',
                alignItems: 'center',
                gap: 22,
                padding: '28px 32px',
                borderRadius: 22,
                background: C.card,
                border: `1px solid ${g > 0.05 ? `rgba(51,153,255,${0.3 + 0.5 * g})` : C.hairline}`,
                boxShadow: glowCss(g),
                opacity: p,
                transform: `translateX(${(1 - p) * (i % 2 ? 40 : -40)}px)`,
              }}
            >
              <div style={{ position: 'relative', width: 44, height: 44, borderRadius: 22, background: `rgba(51,153,255,${0.16 + 0.3 * g})`, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24, fontWeight: 700 }}>
                {i + 1}
                {ring > 0 && ring < 1 && <div style={{ position: 'absolute', inset: -ring * 22, borderRadius: '50%', border: `2px solid rgba(51,153,255,${0.8 * (1 - ring)})` }} />}
              </div>
              <div style={{ color: C.ink, fontSize: 32, fontWeight: 600 }}>{label}</div>
              <LightSweep p={interpolate(t, [s, s + 0.7], [0, 1], clamp)} band={20} opacity={0.14} />
            </div>
          );
        })}
      </div>
    </Panel>
  );
};

const Count: React.FC<{ to: number; p: number; suffix?: string }> = ({ to, p, suffix = '' }) => (
  <span>
    {Math.round(to * p).toLocaleString('en-IN')}
    {suffix}
  </span>
);

const Tests: React.FC<{ item: MotionItem }> = ({ item }) => {
  const { t, fAt } = useT(item);
  const grow = (start: number) => interpolate(t, [start, start + 1.4], [0, 1], { ...clamp, easing: easeOut3 });
  const stats = [
    { n: 2000, suffix: '+', label: 'automated checks', s: at(item.words, /thousand/, 3) },
    { n: 47, label: 'attack scenarios', s: at(item.words, /attack|seven/, 7) },
    { n: 1, label: 'outage drill', s: at(item.words, /outage/, 9) },
    { n: 100, suffix: '%', label: 'passing', s: at(item.words, /passing|every/, 10) },
  ];
  return (
    <Panel item={item} eyebrow="QUALITY" title="Tested like a bank should be">
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 30, marginTop: 60 }}>
        {stats.map((st) => {
          const p = grow(st.s - 0.2);
          const pass = st.label === 'passing';
          const done = st.s - 0.2 + 1.2; // the count has (visually) arrived
          const g = lit(t, done) * (pass ? 1.2 : 0.7);
          const rgb = pass ? '48,209,88' : '51,153,255';
          return (
            <div key={st.label} style={{ position: 'relative', opacity: Math.min(1, p * 3), padding: '40px 30px', borderRadius: 26, background: C.card, border: `1px solid ${pass && p > 0.99 ? 'rgba(48,209,88,0.5)' : C.hairline}`, boxShadow: glowCss(Math.min(1, g), rgb) }}>
              <div style={{ fontSize: 96, fontWeight: 750, letterSpacing: '-0.05em', color: pass ? C.green : C.ink, lineHeight: 1, filter: bloom(pass ? 0.15 + g * 0.7 : g * 0.4, `rgba(${rgb},0.8)`, 14) || undefined }}>
                <Count to={st.n} p={p} suffix={st.suffix} />
              </div>
              <div style={{ fontSize: 28, color: C.muted, marginTop: 16 }}>{st.label}</div>
              {pass && (
                <div style={{ position: 'absolute', left: '50%', top: 90 }}>
                  <ParticleBurst x={0} y={0} at={fAt(done)} seed="tests-pass" count={44} spread={300} life={46} colors={['#ffffff', C.green, '#a6f0b8', C.blue]} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Panel>
  );
};

const Deploy: React.FC<{ item: MotionItem }> = ({ item }) => {
  const { t } = useT(item);
  const k8s = at(item.words, /kubernetes/, 3);
  const podAt = (i: number) => (i < 2 ? k8s : k8s + 0.8 + (i - 1) * 0.5);
  const pods = Math.min(6, 2 + Math.max(0, Math.floor((t - k8s - 0.8) * 2)));
  const obs = at(item.words, /metrics/, 7);
  return (
    <Panel item={item} eyebrow="OPERATIONS" title="One server, or a whole cluster">
      <div style={{ display: 'flex', gap: 50, marginTop: 30 }}>
        <div style={{ width: 520, padding: 36, borderRadius: 24, background: C.card, border: `1px solid ${C.hairline}`, opacity: pop(t, 1) }}>
          <div style={{ color: C.ink, fontSize: 34, fontWeight: 650 }}>Docker Compose</div>
          <div style={{ color: C.muted, fontSize: 24, marginTop: 8 }}>Everything on one machine</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 8, marginTop: 28 }}>
            {Array.from({ length: 18 }).map((_, i) => {
              const w = 0.35 + 0.25 * Math.max(0, Math.sin(t * 3 - i * 0.45));
              return <div key={i} style={{ height: 30, borderRadius: 7, background: `rgba(51,153,255,${w.toFixed(2)})` }} />;
            })}
          </div>
        </div>
        <div style={{ flex: 1, padding: 36, borderRadius: 24, background: C.card, border: `1px solid ${C.hairline}`, opacity: pop(t, k8s) }}>
          <div style={{ color: C.ink, fontSize: 34, fontWeight: 650 }}>Kubernetes</div>
          <div style={{ color: C.muted, fontSize: 24, marginTop: 8 }}>Autoscaling · disruption budgets · network policies</div>
          <div style={{ display: 'flex', gap: 14, marginTop: 28 }}>
            {Array.from({ length: 6 }).map((_, i) => {
              const on = i < pods;
              const g = on ? lit(t, podAt(i)) : 0;
              return (
                <div key={i} style={{ width: 92, height: 92, borderRadius: 18, border: `2px solid ${on ? C.blue : 'rgba(255,255,255,0.1)'}`, background: on ? `rgba(51,153,255,${0.14 + 0.25 * g})` : 'transparent', boxShadow: glowCss(g), transform: `scale(${1 + 0.08 * g})`, color: C.ink, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20 }}>
                  {on ? 'pod' : ''}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 20, marginTop: 50 }}>
        {['Metrics', 'Dashboards', 'Alerts', 'Tracing'].map((x, i) => (
          <div key={x} style={{ opacity: pop(t, obs + i * 0.35), padding: '14px 30px', borderRadius: 999, background: 'rgba(51,153,255,0.12)', color: C.blue, fontSize: 28, fontWeight: 600, boxShadow: glowCss(lit(t, obs + i * 0.35) * 0.8) }}>
            {x}
          </div>
        ))}
      </div>
    </Panel>
  );
};

// ------------------------------------------------------------------------------------------------ close

/** Slow light rays behind the mark */
const Rays: React.FC<{ o: number; frame: number }> = ({ o, frame }) => (
  <AbsoluteFill
    style={{
      opacity: o,
      mixBlendMode: 'screen',
      background: `repeating-conic-gradient(from ${frame * 0.15}deg at 50% 42%, rgba(90,170,255,0.10) 0deg 4deg, transparent 4deg 15deg)`,
      WebkitMaskImage: 'radial-gradient(45% 55% at 50% 42%, black, transparent 75%)',
      maskImage: 'radial-gradient(45% 55% at 50% 42%, black, transparent 75%)',
    }}
  />
);

const Close: React.FC<{ item: MotionItem }> = ({ item }) => {
  const { frame, t, fAt } = useT(item);
  if (item.id === 'close-2') return <Finale item={item} />;
  const simple = at(item.words, /simple/, 1.2);
  const serious = at(item.words, /serious/, 2.6);
  const hit = fAt(serious) + 2;
  const sh = shake(frame, hit, 6, 14, 'close');
  const g = flash(frame, hit, 1, 26);
  const delay = Math.round(item.voiceAt - item.from) - 6;
  return (
    <AbsoluteFill style={{ fontFamily: FONT, opacity: fadeOut(frame, item.dur) }}>
      <DepthField seed="close1" push={frame / 400} />
      <Rays o={0.4 + 0.6 * g} frame={frame} />
      <ImpactFrame at={hit} cy={600} strength={0.85} seed="close-impact" />
      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', transform: `translate(${sh.x}px, ${sh.y}px)` }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <LogoReveal delay={delay} fx />
          </div>
          <div style={{ marginTop: 44, display: 'flex', gap: 30, justifyContent: 'center', fontSize: 52, fontWeight: 600, letterSpacing: '-0.03em' }}>
            <span style={{ color: C.ink, opacity: pop(t, simple), transform: `translateY(${(1 - pop(t, simple)) * 16}px)`, display: 'inline-block' }}>Simple on the surface.</span>
            <span
              style={{
                position: 'relative',
                display: 'inline-block',
                color: C.blue,
                opacity: pop(t, serious),
                transform: `scale(${1.35 - 0.35 * pop(t, serious) + 0.05 * g})`,
                filter: bloom(0.25 + g, 'rgba(51,153,255,0.85)', 14) || undefined,
              }}
            >
              Serious underneath.
              <span style={{ position: 'absolute', left: '50%', top: '50%' }}>
                <ParticleBurst x={0} y={0} at={hit} seed="serious" count={44} spread={380} life={44} size={9} ring={false} />
              </span>
            </span>
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/** The last image: the mark with its comet orbit, light rays, rising sparkles and the promise */
const Finale: React.FC<{ item: MotionItem }> = ({ item }) => {
  const { frame, fps, t } = useT(item);
  const markS = spring({ frame, fps, config: { damping: 14, stiffness: 120 } });
  const rays = interpolate(frame, [0, 30], [0.3, 1], clamp);
  const LINE = 'Banking, without the worry.';
  const sweep = interpolate(frame, [Math.round(item.voiceAt - item.from) + 40, Math.round(item.voiceAt - item.from) + 80], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ fontFamily: FONT }}>
      <DepthField seed="finale" push={frame / 300} count={48} />
      <Rays o={rays} frame={frame} />
      <AbsoluteFill style={{ background: `radial-gradient(26% 30% at 50% 40%, rgba(51,153,255,${0.22 + 0.06 * Math.sin(frame * 0.08)}), transparent 70%)` }} />
      <ParticleBurst x={960} y={440} at={2} seed="finale-burst" count={56} spread={520} life={60} size={8} gravity={-30} />
      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ position: 'relative', display: 'flex', justifyContent: 'center', transform: `scale(${0.6 + 0.4 * markS})`, filter: bloom(0.45 + 0.15 * Math.sin(frame * 0.1), 'rgba(90,170,255,0.8)', 16) || undefined }}>
            <BrandMark size={140} id="close2" />
            <div style={{ position: 'absolute', left: '50%', top: 70, width: 0, height: 0 }}>
              <OrbitTrail rx={150} ry={50} head={frame * 0.11 + Math.PI} len={2.6} width={4} opacity={interpolate(frame, [0, 10], [0, 1], clamp)} />
            </div>
          </div>
          <div style={{ marginTop: 44, color: C.ink, fontSize: 96, fontWeight: 680, letterSpacing: '-0.04em', position: 'relative' }}>
            {LINE.split('').map((ch, i) => {
              const p = interpolate(t, [i * 0.025 - 0.1, i * 0.025 + 0.25], [0, 1], { ...clamp, easing: easeOut3 });
              return (
                <span key={i} style={{ display: 'inline-block', whiteSpace: 'pre', opacity: p, transform: `translateY(${(1 - p) * 30}px)`, filter: `blur(${((1 - p) * 8).toFixed(1)}px)` }}>
                  {ch}
                </span>
              );
            })}
            <div style={{ position: 'absolute', left: `${-10 + sweep * 120}%`, top: '55%' }}>
              <Flare x={0} y={0} p={Math.sin(Math.PI * sweep) * 0.8} size={0.8} />
            </div>
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export const EndCard: React.FC<{ dur: number }> = ({ dur }) => {
  const frame = useCurrentFrame();
  const o = Math.min(interpolate(frame, [0, 20], [0, 1], clamp), interpolate(frame, [dur - 30, dur], [1, 0], clamp));
  return (
    <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', fontFamily: FONT, opacity: o }}>
      <DepthField seed="end" count={18} opacity={0.5} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
        <BrandMark size={64} id="end" />
        <span style={{ color: C.ink, fontSize: 56, fontWeight: 650, letterSpacing: '-0.03em' }}>BankSphere</span>
      </div>
      <div style={{ color: C.faint, fontSize: 22, marginTop: 40, textAlign: 'center', lineHeight: 1.6 }}>
        Every screen filmed live on a running BankSphere deployment.
        <br />
        People, names and balances are demo data.
      </div>
    </AbsoluteFill>
  );
};

// ------------------------------------------------------------------------------------------------ router

export const MotionBeat: React.FC<{ item: MotionItem }> = ({ item }) => {
  switch (item.id) {
    case 'open-1':
      return <Kinetic item={item} size={104} accent={/salary|rent|savings|plans/} />;
    case 'open-2':
      return <Kinetic item={item} size={84} accent={/two/} />;
    case 'open-3':
      return <Kinetic item={item} size={100} accent={/anyone|impossible/} />;
    case 'open-4':
      return <Logo item={item} />;
    case 'open-5':
      return <Roles item={item} />;
    case 'open-6':
      return <Wall item={item} />;
    case 'dev-1':
      return <Kinetic item={item} size={84} accent={/engineers|differently/} />;
    case 'dev-2':
      return <Architecture item={item} />;
    case 'dev-3':
      return <Ledger item={item} />;
    case 'dev-4':
      return <Idempotency item={item} />;
    case 'dev-5':
      return <Kafka item={item} />;
    case 'dev-6':
      return <Security item={item} />;
    case 'dev-7':
      return <Tests item={item} />;
    case 'dev-8':
      return <Deploy item={item} />;
    case 'dev-9':
      return <Kinetic item={item} size={74} maxWidth={1600} accent={/ledger|controls|proof/} />;
    case 'close-1':
    case 'close-2':
      return <Close item={item} />;
    default:
      return <Kinetic item={item} />;
  }
};
