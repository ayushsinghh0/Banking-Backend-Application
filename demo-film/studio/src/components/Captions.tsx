import { interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import type { Word } from '../types';
import { C, FONT } from '../theme';

/** Splits the line into short caption chunks (sentence ends and ~8 words), keeping word timings */
function chunks(words: Word[]): Word[][] {
  const out: Word[][] = [];
  let cur: Word[] = [];
  for (const w of words) {
    cur.push(w);
    const end = /[.?!]$/.test(w.w);
    const pause = /[,;:]$/.test(w.w) && cur.length >= 5;
    if (end || pause || cur.length >= 8) {
      out.push(cur);
      cur = [];
    }
  }
  if (cur.length) out.push(cur);
  return out;
}

/** Karaoke captions: the current phrase, each word lit as it is spoken. `offset` = frames from sequence start to the voice */
export const Captions: React.FC<{ words: Word[] | null; offset: number; bottom?: number }> = ({ words, offset, bottom = 34 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (!words?.length) return null;
  const t = (frame - offset) / fps;
  const groups = chunks(words);
  const idx = groups.findIndex((g, i) => t < (groups[i + 1]?.[0].s ?? Infinity) - 0.05);
  const group = groups[Math.max(0, idx)];
  if (!group || t < group[0].s - 0.25 || t > words[words.length - 1].e + 0.5) return null;
  const enter = interpolate(t, [group[0].s - 0.25, group[0].s], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, bottom, display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}>
      <div
        style={{
          fontFamily: FONT,
          fontSize: 33,
          fontWeight: 520,
          letterSpacing: '-0.01em',
          lineHeight: 1.25,
          padding: '10px 22px',
          borderRadius: 16,
          background: 'rgba(8,9,12,0.55)',
          backdropFilter: 'blur(14px)',
          border: `1px solid ${C.hairline}`,
          opacity: enter,
          translate: `0 ${(1 - enter) * 8}px`,
          maxWidth: 1500,
          textAlign: 'center',
        }}
      >
        {group.map((w, i) => {
          const lit = t >= w.s - 0.04;
          return (
            <span key={i} style={{ color: lit ? C.ink : 'rgba(245,245,247,0.42)', transition: 'none' }}>
              {w.w}
              {i < group.length - 1 ? ' ' : ''}
            </span>
          );
        })}
      </div>
    </div>
  );
};
