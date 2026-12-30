// ODDO's own reel templates, built after the cut patterns that work on Instagram and TikTok: shots on the beat,
// one big hook, transitions on the drops, slow motion for the hero moment, a clear call to action.
// A template is a row of places ("slots"). Each slot is a number of beats of its music, what kind of shot fits
// there, how it comes in and how it moves. People only fill in their clips; ODDO picks the best part of each.
import { trackById } from './music';
import type { ClipInfo, Fx, Look, ReelEnd, ReelMedia, ReelSeg, ReelSpec, ReelText, TextStyle, Trans } from './types';

export type Audience = 'me' | 'studio' | 'coach';
// action: lots of movement; calm: steady, good under text; hero: the strongest shot of all.
export type Need = 'action' | 'calm' | 'hero' | 'any';
export type Slot = { b: number; need: Need; trans: Trans; fx: Fx; speed?: number; bw?: boolean };
// A text line shows from the start of slot a to the end of slot b. Its default words come from i18n `reel.<id>.<line>`.
export type TplLine = { id: string; style: TextStyle; a: number; b: number };
export type ReelTemplate = {
  id: string; audience: Audience; track: string; look: Look; pro?: boolean;
  slots: Slot[]; lines: TplLine[];
  // 'progress' offers the person's progress photos; 'workout' fills in today's exercises.
  data?: 'progress' | 'workout' | 'numbers';
  min: number;
};

const TRANS = new Set(['cut', 'flash', 'zoom', 'whip', 'spin', 'glitch', 'slide', 'fade', 'shake', 'blur']);
const FX = new Set(['zoomin', 'zoomout', 'punch', 'pulse', 'shake', 'none']);
// "2 a whip punch slow" = 2 beats, action shot, whip pan in, punch zoom, slow motion.
function S(spec: string): Slot[] {
  return spec.split(',').map(part => {
    const w = part.trim().split(/\s+/);
    const slot: Slot = { b: Number(w[0]) || 1, need: 'any', trans: 'cut', fx: 'none' };
    for (const x of w.slice(1)) {
      if (x === 'a') slot.need = 'action'; else if (x === 'c') slot.need = 'calm'; else if (x === 'h') slot.need = 'hero';
      else if (x === 'slow') slot.speed = 0.5; else if (x === 'fast') slot.speed = 1.5; else if (x === 'bw') slot.bw = true;
      else if (TRANS.has(x)) slot.trans = x as Trans; else if (FX.has(x)) slot.fx = x as Fx;
    }
    return slot;
  });
}
const L = (id: string, style: TextStyle, a: number, b = a): TplLine => ({ id, style, a, b });

export const TEMPLATES: ReelTemplate[] = [
  // ---- for me
  { id: 'dayone', audience: 'me', track: 'phonk', look: 'punchy', min: 3,
    slots: S('4 h zoomin, 2 a flash punch, 2 a whip pulse, 2 a glitch shake, 2 a zoom pulse, 2 a spin punch, 4 c fade zoomin, 4 h flash slow zoomin'),
    lines: [L('l1', 'counter', 0), L('l2', 'hook', 1, 4), L('l3', 'big', 6, 7)] },
  { id: 'workout', audience: 'me', track: 'house', look: 'clean', min: 3, data: 'workout',
    slots: S('4 c zoomin, 4 a slide pulse, 4 a whip zoomout, 4 a slide pulse, 4 a whip zoomin, 4 h zoom slow'),
    lines: [L('l1', 'hook', 0), L('ex1', 'tag', 1), L('ex2', 'tag', 2), L('ex3', 'tag', 3), L('ex4', 'tag', 4), L('l6', 'cta', 5)] },
  { id: 'pov', audience: 'me', track: 'trap', look: 'cold', min: 4,
    slots: S('4 c zoomin, 1 a flash punch, 1 a whip, 1 a glitch, 1 a whip, 1 a shake punch, 1 a zoom, 1 a glitch, 1 a whip, 2 a spin pulse, 2 a zoom shake, 4 h flash slow'),
    lines: [L('l1', 'hook', 0, 8), L('l2', 'big', 9, 11)] },
  { id: 'glowup', audience: 'me', track: 'funk', look: 'warm', min: 2, data: 'progress',
    slots: S('4 c zoomin bw, 1 a flash punch, 1 a whip, 2 h zoom pulse, 6 h flash zoomin'),
    lines: [L('l1', 'tag', 0), L('l2', 'tag', 3, 4), L('l3', 'hook', 4)] },
  { id: 'numbers', audience: 'me', track: 'epic', look: 'punchy', min: 3, data: 'numbers',
    slots: S('4 c zoomin, 4 a whip pulse, 4 a slide zoomout, 4 a whip pulse, 4 h flash slow'),
    lines: [L('l1', 'hook', 0), L('l2', 'tag', 1), L('l3', 'tag', 2), L('l4', 'tag', 3), L('l5', 'big', 4)] },
  { id: 'beast', audience: 'me', track: 'dnb', look: 'bw', pro: true, min: 4,
    slots: S('2 c zoomin, 1 a flash shake, 1 a glitch, 1 a whip shake, 1 a zoom, 1 a glitch shake, 1 a whip, 1 a flash shake, 1 a spin, 2 a zoom pulse, 2 a glitch shake, 4 h flash slow punch'),
    lines: [L('l1', 'hook', 0, 4), L('l2', 'big', 9, 11)] },
  { id: 'cinema', audience: 'me', track: 'epic', look: 'cold', pro: true, min: 3,
    slots: S('4 c fade zoomin slow, 4 a fade slow zoomout, 2 a blur pulse, 2 a blur pulse, 4 h zoom slow zoomin, 4 c fade slow zoomout'),
    lines: [L('l1', 'hook', 0, 1), L('l2', 'big', 4, 5)] },
  { id: 'pr', audience: 'me', track: 'trap', look: 'punchy', pro: true, min: 2,
    slots: S('2 c zoomin, 2 c slide zoomin, 2 a whip pulse, 2 a shake punch, 8 h flash slow zoomin'),
    lines: [L('l1', 'hook', 0, 3), L('l2', 'counter', 4)] },
  // ---- my studio
  { id: 'tour', audience: 'studio', track: 'house', look: 'warm', min: 4,
    slots: S('4 c zoomin, 2 a whip pulse, 2 a whip, 2 a slide pulse, 2 a whip, 2 a zoom pulse, 2 a whip, 4 h flash zoomin'),
    lines: [L('l1', 'hook', 0, 1), L('l2', 'tag', 2, 3), L('l3', 'tag', 4, 6), L('l4', 'cta', 7)] },
  { id: 'offer', audience: 'studio', track: 'edm', look: 'punchy', min: 3,
    slots: S('2 a zoomin, 1 a flash punch, 1 a whip, 1 a glitch, 1 a zoom punch, 2 a whip pulse, 2 a spin pulse, 4 h flash zoomin'),
    lines: [L('l1', 'big', 0, 3), L('l2', 'hook', 4, 6), L('l3', 'cta', 7)] },
  { id: 'newyear', audience: 'studio', track: 'epic', look: 'punchy', min: 3,
    slots: S('4 c zoomin, 2 a flash punch, 2 a whip pulse, 2 a zoom pulse, 2 a glitch, 2 a whip pulse, 4 h flash slow'),
    lines: [L('l1', 'hook', 0, 2), L('l2', 'tag', 3, 5), L('l3', 'cta', 6)] },
  { id: 'classes', audience: 'studio', track: 'edm', look: 'punchy', pro: true, min: 4,
    slots: S('4 c zoomin, 2 a slide pulse, 2 a slide pulse, 2 a slide pulse, 2 a slide pulse, 2 a zoom shake, 4 h flash zoomin'),
    lines: [L('l1', 'hook', 0), L('l2', 'tag', 1), L('l3', 'tag', 2), L('l4', 'tag', 3), L('l5', 'tag', 4), L('l6', 'cta', 6)] },
  // ---- as a coach
  { id: 'tips', audience: 'coach', track: 'boombap', look: 'clean', min: 3,
    slots: S('3 c zoomin, 3 a slide zoomin, 3 a slide zoomout, 3 a slide zoomin, 2 h flash zoomin'),
    lines: [L('l1', 'hook', 0), L('l2', 'tag', 1), L('l3', 'tag', 2), L('l4', 'tag', 3), L('l5', 'cta', 4)] },
  { id: 'client', audience: 'coach', track: 'funk', look: 'warm', min: 2, data: 'progress',
    slots: S('4 c zoomin bw, 1 a flash punch, 1 a whip, 2 a zoom pulse, 6 h flash zoomin'),
    lines: [L('l1', 'hook', 0, 1), L('l2', 'tag', 3), L('l3', 'cta', 4)] },
  { id: 'spots', audience: 'coach', track: 'trap', look: 'punchy', min: 3,
    slots: S('4 c zoomin, 1 a flash punch, 1 a whip, 1 a glitch, 1 a zoom, 2 a whip pulse, 2 a slide pulse, 4 h flash zoomin'),
    lines: [L('l1', 'big', 0, 4), L('l2', 'tag', 5, 6), L('l3', 'cta', 7)] },
  { id: 'method', audience: 'coach', track: 'boombap', look: 'cold', pro: true, min: 3,
    slots: S('2 c zoomin, 2 a whip pulse, 2 a whip pulse, 2 a whip pulse, 2 a zoom slow, 2 h flash zoomin'),
    lines: [L('l1', 'hook', 0), L('l2', 'tag', 1), L('l3', 'tag', 2), L('l4', 'tag', 3), L('l5', 'big', 4), L('l6', 'cta', 5)] },
];

export const templateById = (id: string) => TEMPLATES.find(x => x.id === id) ?? TEMPLATES[0];

// Where the reel starts in the track: a beat a moment in, past any soft intro.
function beatGrid(trackId: string) {
  const tr = trackById(trackId);
  const b = tr.beats;
  return { tr, b, start: b[0] };
}

// Slot lengths in seconds on the chosen track: each slot ends exactly on a beat.
export function slotTimes(tpl: ReelTemplate, trackId = tpl.track) {
  const { b } = beatGrid(trackId);
  const period = b.length > 1 ? (b[b.length - 1] - b[0]) / (b.length - 1) : 0.5;
  const beatAt = (k: number) => (k < b.length ? b[k] : b[b.length - 1] + (k - b.length + 1) * period);
  let k = 0;
  const out: { from: number; dur: number }[] = [];
  for (const s of tpl.slots) {
    const from = beatAt(k) - b[0], to = beatAt(k + s.b) - b[0];
    out.push({ from, dur: to - from });
    k += s.b;
  }
  // The reel's own beat times, for beat effects.
  const beats: number[] = [];
  for (let i = 0; i <= k + 8; i++) beats.push(beatAt(i) - b[0]);
  return { slots: out, beats, start: b[0], seconds: out.reduce((a, s) => a + s.dur, 0) };
}

export const seconds = (tpl: ReelTemplate) => Math.round(slotTimes(tpl).seconds);

// ---------- smart fill ----------

// How well a moment of a clip fits a slot: action wants movement, calm wants a steady sharp picture, hero both.
function fit(need: Need, s: { motion: number; light: number; sharp: number }) {
  const m = Math.min(1, s.motion * 12), sh = Math.min(1, s.sharp * 8), li = 1 - Math.abs(s.light - 0.5) * 1.4;
  if (need === 'action') return m * 0.65 + sh * 0.2 + li * 0.15;
  if (need === 'calm') return (1 - m) * 0.45 + sh * 0.35 + li * 0.2;
  if (need === 'hero') return m * 0.4 + sh * 0.35 + li * 0.25;
  return m * 0.3 + sh * 0.4 + li * 0.3;
}

// Best window of length `len` in a clip for a slot, away from windows already used.
function bestWindow(info: ClipInfo, len: number, need: Need, used: [number, number][]) {
  if (!info.video || info.seconds <= len + 0.05) return { start: 0, score: fit(need, info.samples[0] ?? { motion: 0, light: 0.5, sharp: 0.1 }) };
  let best = { start: 0, score: -1 };
  const steps = 24;
  const room = info.seconds - len - 0.05;
  for (let i = 0; i <= steps; i++) {
    const start = Math.min(room, 0.15 + (room - 0.15) * (i / steps));
    const end = start + len;
    const inside = info.samples.filter(s => s.t >= start - 0.15 && s.t <= end + 0.15);
    const pts = inside.length ? inside : [info.samples.reduce((a, s) => (Math.abs(s.t - (start + end) / 2) < Math.abs(a.t - (start + end) / 2) ? s : a))];
    let score = pts.reduce((a, s) => a + fit(need, s), 0) / pts.length;
    if (used.some(([a, b]) => start < b && end > a)) score -= 0.35;
    if (score > best.score) best = { start, score };
  }
  return best;
}

export type Fill = { media: number; start: number }[];

// Put the clips into the slots: the strongest moments go where the template needs them, every clip is used,
// the same clip never runs twice in a row, and a clip used twice shows a different moment. seed varies the result.
export function autoFill(tpl: ReelTemplate, infos: ClipInfo[], trackId = tpl.track, seed = 0): Fill {
  const { slots } = slotTimes(tpl, trackId);
  const n = infos.length;
  if (!n) return [];
  const rnd = (k: number) => { const x = Math.sin((seed + 1) * 97.3 + k * 13.7) * 10000; return x - Math.floor(x); };
  const order = tpl.slots.map((s, i) => i).sort((a, b) => {
    const rank = (i: number) => (tpl.slots[i].need === 'hero' ? 0 : tpl.slots[i].need === 'calm' ? 1 : 2);
    return rank(a) - rank(b) || a - b;
  });
  const fillAt: (Fill[number] | null)[] = tpl.slots.map(() => null);
  const uses = infos.map(() => 0);
  const used: [number, number][][] = infos.map(() => []);
  for (const i of order) {
    const slot = tpl.slots[i];
    const len = slots[i].dur * (slot.speed ?? 1);
    let best = { media: 0, start: 0, score: -9 };
    for (let m = 0; m < n; m++) {
      const w = bestWindow(infos[m], len, slot.need, used[m]);
      let score = w.score;
      // Spread the clips: unused clips first, then the least used.
      if (uses[m] === 0) score += 0.5;
      score -= uses[m] * 0.25;
      if ((i > 0 && fillAt[i - 1]?.media === m) || (i + 1 < fillAt.length && fillAt[i + 1]?.media === m)) score -= 0.6;
      score += (rnd(i * 31 + m) - 0.5) * 0.25;
      if (score > best.score) best = { media: m, start: w.start, score };
    }
    fillAt[i] = { media: best.media, start: best.start };
    uses[best.media]++;
    used[best.media].push([best.start, best.start + len]);
  }
  return fillAt as Fill;
}

// The finished plan for the renderer.
export function buildSpec(tpl: ReelTemplate, media: ReelMedia[], fill: Fill, lines: Record<string, string>, end: ReelEnd | undefined, mark: boolean,
  opts: { track?: string; music?: boolean; web?: boolean; url?: (id: string) => string; size?: { w: number; h: number } } = {}): ReelSpec {
  const trackId = opts.track ?? tpl.track;
  const times = slotTimes(tpl, trackId);
  const segs: ReelSeg[] = tpl.slots.map((s, i) => {
    const f = fill[i] ?? { media: i % Math.max(1, media.length), start: 0 };
    return { media: f.media, start: media[f.media]?.kind === 'video' ? f.start : 0, dur: times.slots[i].dur, fx: s.fx, trans: i === 0 ? 'cut' : s.trans, speed: media[f.media]?.kind === 'video' ? s.speed : undefined, bw: s.bw };
  });
  const at = times.slots.map(x => x.from);
  const end0 = times.seconds;
  const texts: ReelText[] = tpl.lines
    .map(l => ({ text: (lines[l.id] ?? '').trim(), style: l.style, from: at[l.a] ?? 0, to: at[l.b + 1] ?? end0 }))
    .filter(x => x.text);
  const size = opts.size ?? { w: 720, h: 1280 };
  return {
    ...size, fps: 30, segs, texts, end, mark, look: tpl.look, beats: times.beats,
    audio: opts.music === false || !opts.url ? undefined : { url: opts.url(trackId), start: times.start, volume: 0.9 },
  };
}
