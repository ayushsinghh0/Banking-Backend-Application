export type Word = { w: string; s: number; e: number };
export type Mark = { t: number; f: number; kind: 'click' | 'type' | 'focus'; x: number; y: number; w: number; h: number };

export type ClipItem = {
  type: 'clip';
  id: string;
  scene: string;
  persona: string;
  mobile: boolean;
  tag: string | null;
  from: number;
  dur: number;
  clipDur: number;
  voiceAt: number;
  voiceDur: number;
  viewport: { width: number; height: number };
  marks: Mark[];
  swap: boolean;
  firstOfScene: boolean;
  words: Word[] | null;
  say: string;
};
export type MotionItem = { type: 'motion'; id: string; scene: string; from: number; dur: number; voiceAt: number; voiceDur: number; words: Word[] | null; say: string };
export type TitleItem = { type: 'title'; id: string; from: number; dur: number; number: number; title: string; subtitle: string };
export type EndItem = { type: 'end'; id: string; from: number; dur: number };
export type Item = ClipItem | MotionItem | TitleItem | EndItem;
export type Timeline = { fps: number; width: number; height: number; total: number; seconds: number; items: Item[] };
