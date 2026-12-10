import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { C } from '../theme';

/** Near-black stage with slow drifting light, a vignette and fine grain: the film's constant background */
export const Backdrop: React.FC<{ intensity?: number }> = ({ intensity = 1 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const a = { x: 30 + Math.sin(t * 0.07) * 14, y: 25 + Math.cos(t * 0.05) * 10 };
  const b = { x: 72 + Math.cos(t * 0.06) * 12, y: 78 + Math.sin(t * 0.045) * 8 };
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <AbsoluteFill
        style={{
          opacity: 0.9 * intensity,
          background: `radial-gradient(55% 60% at ${a.x}% ${a.y}%, rgba(0,102,204,0.30), transparent 70%),
                       radial-gradient(45% 50% at ${b.x}% ${b.y}%, rgba(88,86,214,0.22), transparent 70%),
                       radial-gradient(80% 80% at 50% 120%, rgba(51,153,255,0.10), transparent 70%)`,
        }}
      />
      <AbsoluteFill style={{ background: 'radial-gradient(120% 90% at 50% 45%, transparent 55%, rgba(0,0,0,0.65) 100%)' }} />
      <AbsoluteFill style={{ opacity: 0.07, mixBlendMode: 'overlay' }}>
        <svg width="100%" height="100%">
          <filter id="grain">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed={Math.floor(frame / 2) % 50} stitchTiles="stitch" />
          </filter>
          <rect width="100%" height="100%" filter="url(#grain)" />
        </svg>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/** Gentle fade for any layer: in over `inF` frames, out over the last `outF` frames */
export const useFade = (dur: number, inF = 10, outF = 10) => {
  const frame = useCurrentFrame();
  return interpolate(frame, [0, inF, dur - outF, dur], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
};
