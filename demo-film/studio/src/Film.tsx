import { AbsoluteFill, Audio, getStaticFiles, Sequence, staticFile, useCurrentFrame } from 'remotion';
import timeline from './timeline.json';
import type { ClipItem, Item, Timeline } from './types';
import { Backdrop } from './components/Backdrop';
import { PhoneRun, ScreenRun } from './components/Screen';
import { EndCard, MotionBeat, TitleCard } from './components/Motion';
import { transitionStyle, TransitionFx, type TransitionKind } from './components/Fx';
import './theme';

const TL = timeline as unknown as Timeline;

type Group = Item | ClipItem[];

/** Consecutive clips of one persona in adjacent scenes share a window and a camera */
function group(items: Item[]): Group[] {
  const out: Group[] = [];
  for (const it of items) {
    const last = out[out.length - 1];
    if (it.type === 'clip' && Array.isArray(last) && last[0].persona === it.persona) last.push(it);
    else out.push(it.type === 'clip' ? [it] : it);
  }
  return out;
}

const span = (g: Group) => (Array.isArray(g) ? { from: g[0].from, dur: g[g.length - 1].from + g[g.length - 1].dur - g[0].from } : { from: g.from, dur: g.dur });
const kindOf = (g: Group) => (Array.isArray(g) ? 'run' : g.type);

/** How the film moves from one group to the next: whips into chapter cards, zooms out of them, light between graphics */
function between(a: Group | undefined, b: Group | undefined): TransitionKind {
  if (!a || !b) return 'fade';
  const ka = kindOf(a);
  const kb = kindOf(b);
  if (kb === 'end') return 'fade';
  if (kb === 'title') return 'whip';
  if (ka === 'title') return 'zoom';
  if (ka === 'motion' && kb === 'motion') {
    const ia = (a as Item).id;
    const ib = (b as Item).id;
    if (ib === 'open-4') return 'zoom'; // fly through "impossible to fool" into the logo
    if (ia.startsWith('dev-') && ib.startsWith('dev-') && ib !== 'dev-9') return 'whip';
    return 'light';
  }
  if (ka === 'run' && kb === 'run') return 'slide';
  if (kb === 'motion') return 'light';
  return 'zoom';
}

const EDGE = 10; // frames each side of a cut that a transition uses — always inside the groups' own spans

/** Applies the leaving/arriving transition to a group, inside its own frames (audio timing is untouched) */
const Transit: React.FC<{ inK: TransitionKind; outK: TransitionKind; dur: number; children: React.ReactNode }> = ({ inK, outK, dur, children }) => {
  const frame = useCurrentFrame();
  const kIn = Math.max(0, 1 - frame / EDGE);
  const kOut = Math.max(0, (frame - (dur - EDGE)) / EDGE);
  const style = kOut > 0 ? transitionStyle(outK, Math.min(1, kOut), true) : transitionStyle(inK, kIn, false);
  return <AbsoluteFill style={{ ...style, transformOrigin: '50% 50%' }}>{children}</AbsoluteFill>;
};

const CutFx: React.FC<{ kind: TransitionKind }> = ({ kind }) => {
  const frame = useCurrentFrame();
  return <TransitionFx kind={kind} q={(frame - EDGE) / EDGE} />;
};

export const Film: React.FC = () => {
  const groups = group(TL.items);
  const hasSoundtrack = getStaticFiles().some((f) => f.name === 'soundtrack.wav');
  return (
    <AbsoluteFill>
      <Backdrop />
      {groups.map((g, i) => {
        const { from, dur } = span(g);
        const inK = between(groups[i - 1], g);
        const outK = between(g, groups[i + 1]);
        let body: React.ReactNode;
        let name: string;
        if (Array.isArray(g)) {
          body = g[0].mobile ? <PhoneRun run={g} /> : <ScreenRun run={g} />;
          name = `${g[0].persona}: ${g.map((x) => x.id).join(', ')}`;
        } else if (g.type === 'title') {
          body = <TitleCard item={g} />;
          name = `Chapter ${g.number}`;
        } else if (g.type === 'motion') {
          body = <MotionBeat item={g} />;
          name = g.id;
        } else {
          body = <EndCard dur={g.dur} />;
          name = 'End';
        }
        return (
          <Sequence key={Array.isArray(g) ? g[0].id : g.id} from={from} durationInFrames={dur} premountFor={45} name={name}>
            <Transit inK={inK} outK={outK} dur={dur}>
              {body}
            </Transit>
          </Sequence>
        );
      })}
      {/* overlays that straddle each cut */}
      {groups.slice(1).map((g, i) => {
        const kind = between(groups[i], g);
        if (kind === 'fade') return null;
        return (
          <Sequence key={`cut-${i}`} from={span(g).from - EDGE} durationInFrames={EDGE * 2} name={`cut: ${kind}`} layout="none">
            <CutFx kind={kind} />
          </Sequence>
        );
      })}
      {hasSoundtrack && <Audio src={staticFile('soundtrack.wav')} />}
    </AbsoluteFill>
  );
};
