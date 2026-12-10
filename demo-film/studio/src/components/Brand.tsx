import { interpolate, useCurrentFrame } from 'remotion';
import { C, FONT } from '../theme';
import { bloom, Flare, flash, OrbitTrail, ParticleBurst } from './Fx';

const FRONT_ARC = 'M3 16 A13 4.6 0 0 0 29 16';
const BACK_ARC = 'M3 16 A13 4.6 0 0 1 29 16';

/** The BankSphere mark (sphere in an orbit). `draw` 0→1 draws the orbit and grows the sphere. */
export const BrandMark: React.FC<{ size: number; color?: string; draw?: number; id?: string }> = ({ size, color = C.ink, draw = 1, id = 'm' }) => {
  const len = 44;
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} fill="none" style={{ overflow: 'visible' }}>
      <defs>
        <mask id={`mask-${id}`} maskUnits="userSpaceOnUse">
          <rect width="32" height="32" fill="white" />
          <path d={FRONT_ARC} transform="rotate(-22 16 16)" stroke="black" strokeWidth="5" strokeLinecap="round" strokeDasharray={len} strokeDashoffset={len * (1 - draw)} />
        </mask>
      </defs>
      <path d={BACK_ARC} transform="rotate(-22 16 16)" stroke={color} strokeOpacity="0.4" strokeWidth="1.8" strokeLinecap="round" strokeDasharray={len} strokeDashoffset={len * (1 - draw)} />
      <circle cx="16" cy="16" r={8.25 * Math.min(1, draw * 1.4)} fill={color} mask={`url(#mask-${id})`} />
      <path d={FRONT_ARC} transform="rotate(-22 16 16)" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeDasharray={len} strokeDashoffset={len * (1 - draw)} />
    </svg>
  );
};

/** Mark + wordmark, revealed from frame 0 of the enclosing sequence. `fx` adds the comet orbit, sparkle burst, flare and sheen */
export const LogoReveal: React.FC<{ scale?: number; delay?: number; fx?: boolean }> = ({ scale = 1, delay = 0, fx = false }) => {
  const f = useCurrentFrame() - delay;
  const draw = interpolate(f, [0, 34], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: (t) => 1 - Math.pow(1 - t, 3) });
  const word = interpolate(f, [16, 40], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  // comet: one and a quarter turns around a wide orbit, then it settles into the mark
  const orbitP = interpolate(f, [-8, 30], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: (t) => 1 - Math.pow(1 - t, 2) });
  const orbitO = interpolate(f, [-8, -2, 26, 40], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const orbitR = interpolate(f, [-8, 34], [2.8, 1.05], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const glow = fx ? 0.18 + 0.8 * flash(f, 22, 4, 34) : 0;
  const sheen = interpolate(f, [46, 78], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const edge = Math.sin(Math.PI * word);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 26 * scale, transform: `scale(${scale})` }}>
      <div style={{ position: 'relative', width: 120, height: 120 }}>
        <div style={{ filter: bloom(glow, 'rgba(90,170,255,0.75)', 16) || undefined }}>
          <BrandMark size={120} draw={draw} id={`logo${delay}`} />
        </div>
        {fx && (
          <div style={{ position: 'absolute', left: 60, top: 60, width: 0, height: 0 }}>
            <OrbitTrail rx={49 * orbitR} ry={17.5 * orbitR} head={Math.PI * 0.9 + orbitP * Math.PI * 2.5} len={2.6} opacity={orbitO} width={5.5} />
            <ParticleBurst x={0} y={0} at={22 + delay} seed={`logo-burst-${delay}`} count={40} spread={260} life={44} size={10} />
          </div>
        )}
      </div>
      <div style={{ position: 'relative' }}>
        <div
          style={{
            fontFamily: FONT,
            fontSize: 104,
            fontWeight: 640,
            letterSpacing: '-0.035em',
            color: C.ink,
            opacity: word,
            clipPath: `inset(0 ${(1 - word) * 100}% 0 0)`,
            filter: `blur(${(1 - word) * 6}px)`,
          }}
        >
          BankSphere
        </div>
        {fx && sheen > 0 && sheen < 1 && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              fontFamily: FONT,
              fontSize: 104,
              fontWeight: 640,
              letterSpacing: '-0.035em',
              color: 'transparent',
              backgroundImage: `linear-gradient(100deg, transparent ${sheen * 140 - 30}%, rgba(170,215,255,0.95) ${sheen * 140 - 15}%, transparent ${sheen * 140}%)`,
              WebkitBackgroundClip: 'text',
              backgroundClip: 'text',
            }}
          >
            BankSphere
          </div>
        )}
        {/* the flare rides the reveal edge */}
        {fx && <div style={{ position: 'absolute', left: `${word * 100}%`, top: '52%' }}><Flare x={0} y={0} p={edge * 0.95} size={0.75} /></div>}
      </div>
    </div>
  );
};
