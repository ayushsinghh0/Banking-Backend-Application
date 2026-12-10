import { AbsoluteFill, Freeze, interpolate, OffthreadVideo, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { cameraAt, cameraKeys } from '../camera';
import { C, FONT, PERSONAS } from '../theme';
import type { ClipItem } from '../types';
import { Captions } from './Captions';
import { ClickRipple, easeOut, LightSweep } from './Fx';

const W = 1440;
const H = 900;
const CHROME = 40;
const TOP = 36;
const LEFT = (1920 - W) / 2;

/** A run = consecutive clips of one persona: one window on screen, one continuous camera */
export const ScreenRun: React.FC<{ run: ClipItem[] }> = ({ run }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const start = run[0].from;
  const total = run[run.length - 1].from + run[run.length - 1].dur - start;
  const keys = cameraKeys(run);
  const cam = cameraAt(keys, start + frame);
  const enter = spring({ frame, fps, config: { damping: 200, mass: 0.9 }, durationInFrames: 24 });
  const exit = interpolate(frame, [total - 4, total], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const sweep = interpolate(frame, [8, 46], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: easeOut });
  const persona = PERSONAS[run[0].persona] ?? { name: run[0].persona, role: '' };
  const staff = !['ananya', 'aarav', 'inbox', 'phone'].includes(run[0].persona);

  return (
    <AbsoluteFill style={{ opacity: Math.min(enter, exit) }}>
      <div
        style={{
          position: 'absolute',
          left: LEFT,
          top: TOP,
          width: W,
          height: H + CHROME,
          borderRadius: 14,
          overflow: 'hidden',
          background: '#fff',
          boxShadow: '0 40px 120px rgba(0,0,0,0.55), 0 0 0 1px rgba(255,255,255,0.10)',
          transform: `translateY(${(1 - enter) * 28}px) scale(${0.975 + enter * 0.025})`,
        }}
      >
        {/* window chrome */}
        <div style={{ height: CHROME, background: '#ececef', borderBottom: '1px solid #d9d9de', display: 'flex', alignItems: 'center', padding: '0 16px', gap: 8, fontFamily: FONT }}>
          {['#ff5f57', '#febc2e', '#28c840'].map((c) => (
            <div key={c} style={{ width: 12, height: 12, borderRadius: 6, background: c }} />
          ))}
          <div style={{ flex: 1, display: 'flex', justifyContent: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, background: '#fff', borderRadius: 8, padding: '4px 14px', fontSize: 13.5, color: '#3a3a3c', minWidth: 300, justifyContent: 'center' }}>
              <svg width="11" height="12" viewBox="0 0 11 12"><rect x="1" y="5" width="9" height="7" rx="1.5" fill="#6e6e73" /><path d="M3 5V3.5a2.5 2.5 0 0 1 5 0V5" stroke="#6e6e73" strokeWidth="1.4" fill="none" /></svg>
              {run[0].persona === 'inbox' ? 'Mail' : staff ? 'BankSphere · Staff' : 'BankSphere'}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#3a3a3c' }}>
            <div style={{ width: 22, height: 22, borderRadius: 11, background: staff ? '#1d1d1f' : '#0066cc', color: '#fff', fontSize: 10, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {persona.name.split(' ').map((p) => p[0]).slice(0, 2).join('')}
            </div>
            <span style={{ fontWeight: 600 }}>{persona.name}</span>
            <span style={{ color: '#86868b' }}>{persona.role}</span>
          </div>
        </div>
        {/* page, under the camera */}
        <div style={{ position: 'relative', width: W, height: H, overflow: 'hidden', background: '#f5f5f7' }}>
          <div style={{ position: 'absolute', width: W, height: H, transformOrigin: '0 0', transform: `translate(${W / 2 - cam.cx * cam.z}px, ${H / 2 - cam.cy * cam.z}px) scale(${cam.z})` }}>
            {run.map((it) => (
              <Sequence key={it.id} from={it.from - start} durationInFrames={it.dur} layout="none">
                <Clip it={it} />
                <Ripples it={it} />
              </Sequence>
            ))}
          </div>
          {/* a soft pass of light across the glass as the window arrives */}
          <LightSweep p={sweep} band={16} opacity={0.22} angle={110} />
          {run.map((it) => (
            <Sequence key={`tag-${it.id}`} from={it.from - start} durationInFrames={it.dur} layout="none">
              <Tag text={it.tag} dur={it.dur} />
            </Sequence>
          ))}
        </div>
      </div>
      {run.map((it) => (
        <Sequence key={`cap-${it.id}`} from={it.from - start} durationInFrames={it.dur} layout="none">
          <Captions words={it.words} offset={it.voiceAt - it.from} bottom={26} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};

/** A soft glow ripple on the page wherever a click lands (page coordinates, so it rides the camera) */
const Ripples: React.FC<{ it: ClipItem }> = ({ it }) => {
  const frame = useCurrentFrame();
  return (
    <>
      {it.marks
        .filter((m) => m.kind === 'click' && m.f < it.clipDur)
        .map((m, i) => (
          <ClickRipple key={i} x={m.x + m.w / 2} y={m.y + m.h / 2} k={frame - m.f} />
        ))}
    </>
  );
};

const Clip: React.FC<{ it: ClipItem }> = ({ it }) => {
  const src = staticFile(`clips/${it.id}.mp4`);
  const style: React.CSSProperties = { position: 'absolute', left: 0, top: 0, width: it.mobile ? 390 : W, height: it.mobile ? 844 : H };
  return (
    <>
      <Sequence durationInFrames={it.clipDur} layout="none">
        <OffthreadVideo src={src} style={style} muted />
      </Sequence>
      {it.dur > it.clipDur && (
        <Sequence from={it.clipDur} layout="none">
          <Freeze frame={Math.max(0, it.clipDur - 1)}>
            <OffthreadVideo src={src} style={style} muted />
          </Freeze>
        </Sequence>
      )}
    </>
  );
};

/** The beat's key idea, as a glass pill top-left of the page */
const Tag: React.FC<{ text: string | null; dur: number }> = ({ text, dur }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (!text) return null;
  const s = spring({ frame: frame - 6, fps, config: { damping: 18, stiffness: 140 } });
  const out = interpolate(frame, [dur - 8, dur], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <div style={{ position: 'absolute', left: 26, top: 84, opacity: Math.min(1, s) * out, transform: `translateX(${(1 - s) * -24}px)` }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          fontFamily: FONT,
          fontSize: 21,
          fontWeight: 600,
          letterSpacing: '-0.012em',
          color: '#fff',
          background: 'rgba(16,17,20,0.82)',
          backdropFilter: 'blur(12px)',
          padding: '10px 18px 10px 14px',
          borderRadius: 999,
          boxShadow: '0 12px 30px rgba(0,0,0,0.25)',
        }}
      >
        <div style={{ width: 9, height: 9, borderRadius: 5, background: C.blue, boxShadow: `0 0 12px ${C.blue}` }} />
        {text}
      </div>
    </div>
  );
};

/** The phone scene: the clip in a device frame, beside its caption */
export const PhoneRun: React.FC<{ run: ClipItem[] }> = ({ run }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const start = run[0].from;
  const total = run[run.length - 1].from + run[run.length - 1].dur - start;
  const enter = spring({ frame, fps, config: { damping: 200 }, durationInFrames: 30 });
  const exit = interpolate(frame, [total - 4, total], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const sweep = interpolate(frame, [10, 50], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: easeOut });
  const PW = 390 * 1.08;
  const PH = 844 * 1.08;
  const current = run.findLast((it) => it.from - start <= frame) ?? run[0];
  return (
    <AbsoluteFill style={{ opacity: Math.min(enter, exit) }}>
      <div style={{ position: 'absolute', left: 1920 * 0.56, top: (1080 - PH) / 2 - 10, transform: `translateY(${(1 - enter) * 60}px) rotate(${(1 - enter) * 4}deg)` }}>
        <div style={{ width: PW + 26, height: PH + 26, borderRadius: 66, background: '#1c1c1e', padding: 13, boxShadow: '0 50px 120px rgba(0,0,0,0.6), inset 0 0 0 2px #3a3a3c' }}>
          <div style={{ position: 'relative', width: PW, height: PH, borderRadius: 54, overflow: 'hidden', background: '#000' }}>
            {run.map((it) => (
              <Sequence key={it.id} from={it.from - start} durationInFrames={it.dur} layout="none">
                <div style={{ position: 'absolute', inset: 0, transform: `scale(${PW / 390})`, transformOrigin: '0 0', width: 390, height: 844 }}>
                  <Clip it={{ ...it }} />
                </div>
              </Sequence>
            ))}
            <LightSweep p={sweep} band={22} opacity={0.25} angle={115} />
          </div>
        </div>
      </div>
      <div style={{ position: 'absolute', left: 180, top: 420, width: 760, fontFamily: FONT }}>
        <div style={{ color: C.blue, fontSize: 26, fontWeight: 600, marginBottom: 18 }}>{current.tag}</div>
        <div style={{ color: C.ink, fontSize: 64, fontWeight: 650, letterSpacing: '-0.03em', lineHeight: 1.08 }}>{current.say.replace(/[,.]$/, '.').replace(/^and /, 'And ')}</div>
      </div>
    </AbsoluteFill>
  );
};
