// ODDO's own reel templates, built after the cut patterns that work on Instagram and TikTok
// (fast cuts on the beat, one big hook, labels, a clear call to action). Timing and texts only, no media.
import type { Fx, ReelMedia, ReelSeg, ReelSpec, ReelText, TextStyle } from './types';

export type Audience = 'me' | 'studio' | 'coach';
// A text line shows from the start of slot a to the end of slot b. Its default words come from i18n `reel.<id>.<line>`.
export type TplLine = { id: string; style: TextStyle; a: number; b: number };
export type ReelTemplate = {
  id: string; audience: Audience;
  beats: number[]; fx: Fx[]; flash?: number[];
  lines: TplLine[];
  // 'progress' offers the person's progress photos; 'workout' fills in today's exercises.
  data?: 'progress' | 'workout' | 'numbers';
  min: number;
};

export const TEMPLATES: ReelTemplate[] = [
  { id: 'dayone', audience: 'me', min: 3, beats: [1.3, 0.8, 0.8, 0.8, 0.8, 0.8, 0.9, 1.5], fx: ['punch', 'zoomin', 'punch', 'zoomout'], flash: [1, 3, 5, 7],
    lines: [{ id: 'l1', style: 'counter', a: 0, b: 0 }, { id: 'l2', style: 'hook', a: 1, b: 4 }, { id: 'l3', style: 'big', a: 5, b: 7 }] },
  { id: 'workout', audience: 'me', min: 3, data: 'workout', beats: [1.7, 1.8, 1.8, 1.8, 1.8, 1.6], fx: ['zoomin', 'zoomout'], flash: [1],
    lines: [{ id: 'l1', style: 'hook', a: 0, b: 0 }, { id: 'ex1', style: 'tag', a: 1, b: 1 }, { id: 'ex2', style: 'tag', a: 2, b: 2 }, { id: 'ex3', style: 'tag', a: 3, b: 3 }, { id: 'ex4', style: 'tag', a: 4, b: 4 }, { id: 'l6', style: 'cta', a: 5, b: 5 }] },
  { id: 'pov', audience: 'me', min: 4, beats: [1.6, 0.5, 0.5, 0.5, 0.5, 0.6, 0.6, 0.5, 0.5, 0.5, 0.8, 1.4], fx: ['punch'], flash: [1, 5, 10],
    lines: [{ id: 'l1', style: 'hook', a: 0, b: 6 }, { id: 'l2', style: 'big', a: 10, b: 11 }] },
  { id: 'glowup', audience: 'me', min: 2, data: 'progress', beats: [2.2, 2.8], fx: ['zoomin', 'punch'], flash: [1],
    lines: [{ id: 'l1', style: 'tag', a: 0, b: 0 }, { id: 'l2', style: 'tag', a: 1, b: 1 }, { id: 'l3', style: 'hook', a: 1, b: 1 }] },
  { id: 'numbers', audience: 'me', min: 3, data: 'numbers', beats: [1.8, 1.7, 1.7, 1.7, 1.7], fx: ['zoomin', 'zoomout'], flash: [4],
    lines: [{ id: 'l1', style: 'hook', a: 0, b: 0 }, { id: 'l2', style: 'tag', a: 1, b: 1 }, { id: 'l3', style: 'tag', a: 2, b: 2 }, { id: 'l4', style: 'tag', a: 3, b: 3 }, { id: 'l5', style: 'big', a: 4, b: 4 }] },
  { id: 'tour', audience: 'studio', min: 4, beats: [1.7, 1.2, 1.2, 1.2, 1.2, 1.4, 1.9], fx: ['zoomin', 'zoomout'], flash: [2, 6],
    lines: [{ id: 'l1', style: 'hook', a: 0, b: 1 }, { id: 'l2', style: 'tag', a: 2, b: 3 }, { id: 'l3', style: 'tag', a: 4, b: 5 }, { id: 'l4', style: 'cta', a: 6, b: 6 }] },
  { id: 'offer', audience: 'studio', min: 3, beats: [1.1, 0.6, 0.6, 0.6, 0.7, 0.7, 0.7, 1.8], fx: ['punch'], flash: [1, 4, 7],
    lines: [{ id: 'l1', style: 'big', a: 0, b: 3 }, { id: 'l2', style: 'hook', a: 4, b: 6 }, { id: 'l3', style: 'cta', a: 7, b: 7 }] },
  { id: 'newyear', audience: 'studio', min: 3, beats: [1.5, 0.9, 0.9, 0.9, 0.9, 1.0, 1.8], fx: ['punch', 'zoomin'], flash: [1, 6],
    lines: [{ id: 'l1', style: 'hook', a: 0, b: 2 }, { id: 'l2', style: 'tag', a: 3, b: 5 }, { id: 'l3', style: 'cta', a: 6, b: 6 }] },
  { id: 'tips', audience: 'coach', min: 3, beats: [1.9, 2.3, 2.3, 2.3, 1.7], fx: ['zoomin', 'zoomout'], flash: [1, 4],
    lines: [{ id: 'l1', style: 'hook', a: 0, b: 0 }, { id: 'l2', style: 'tag', a: 1, b: 1 }, { id: 'l3', style: 'tag', a: 2, b: 2 }, { id: 'l4', style: 'tag', a: 3, b: 3 }, { id: 'l5', style: 'cta', a: 4, b: 4 }] },
  { id: 'client', audience: 'coach', min: 2, data: 'progress', beats: [2.1, 1.5, 1.5, 2.2], fx: ['zoomin', 'punch'], flash: [1, 3],
    lines: [{ id: 'l1', style: 'hook', a: 0, b: 1 }, { id: 'l2', style: 'tag', a: 2, b: 2 }, { id: 'l3', style: 'cta', a: 3, b: 3 }] },
  { id: 'spots', audience: 'coach', min: 3, beats: [1.5, 0.7, 0.7, 0.7, 0.8, 0.8, 1.8], fx: ['punch'], flash: [1, 4, 6],
    lines: [{ id: 'l1', style: 'big', a: 0, b: 3 }, { id: 'l2', style: 'tag', a: 4, b: 5 }, { id: 'l3', style: 'cta', a: 6, b: 6 }] },
];

export const templateById = (id: string) => TEMPLATES.find(x => x.id === id) ?? TEMPLATES[0];
export const seconds = (tpl: ReelTemplate) => Math.round(tpl.beats.reduce((a, b) => a + b, 0));

// Spread the template's cuts over the chosen clips. More clips than cuts add cuts in the template's rhythm.
// A clip used more than once shows a different part each time; clips start a moment in, past the shaky start.
export function buildSpec(tpl: ReelTemplate, media: ReelMedia[], lines: Record<string, string>, end: ReelSpec['end'], mark: boolean, size: { w: number; h: number } = { w: 720, h: 1280 }): ReelSpec {
  const beats = [...tpl.beats];
  // Keep the last (longer) beat last: extra cuts go in before it, repeating the middle rhythm.
  const middle = tpl.beats.slice(1, -1).length ? tpl.beats.slice(1, -1) : tpl.beats;
  let k = 0;
  while (beats.length < Math.min(media.length, 20)) beats.splice(beats.length - 1, 0, middle[k++ % middle.length]);
  const uses = media.map(() => 0), total = media.map((_, i) => beats.filter((_, j) => j % media.length === i).length);
  const segs: ReelSeg[] = beats.map((dur, i) => {
    const m = i % media.length;
    const item = media[m];
    const len = item.kind === 'video' ? item.seconds || 0 : 0;
    const u = uses[m]++;
    const skip = len > dur + 1 ? Math.min(0.4, len - dur) : 0;
    const room = Math.max(0, len - skip - dur - 0.05);
    const start = item.kind === 'video' ? skip + (total[m] > 1 ? (room * u) / (total[m] - 1) : room * 0.35) : 0;
    return { media: m, start: Math.max(0, start), dur, fx: tpl.fx[i % tpl.fx.length], flash: (tpl.flash ?? []).includes(i) };
  });
  // Slot positions in seconds; lines tied to the last slot follow it when cuts were added.
  const at: number[] = [];
  segs.reduce((t, s) => { at.push(t); return t + s.dur; }, 0);
  const end0 = segs.reduce((a, s) => a + s.dur, 0);
  const map = (slot: number) => (slot >= tpl.beats.length - 1 ? segs.length - 1 : slot);
  const texts: ReelText[] = tpl.lines
    .map(l => ({ text: (lines[l.id] ?? '').trim(), style: l.style, from: at[map(l.a)] ?? 0, to: (at[map(l.b) + 1] ?? end0) }))
    .filter(x => x.text);
  return { ...size, fps: 30, segs, texts, end, mark };
}
