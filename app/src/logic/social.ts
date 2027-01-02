import { fmt, getLang, l3, LOCALE, t, type Key } from '../i18n';
import { addDays, cardioName, countsAsTraining, dayKey, dayScore, DISTANCE, duration, fromKey, pace } from './day';
import { EX } from './exercises';
import { levelInfo } from './level';
import { score, STD, STD_KEYS } from './strength';
import type { AppState, Cardio } from './types';

// ---------- what the app keeps for the community ----------
export type Trophy = { id: string; at: string };
export type Social = {
  // Workouts and runs go to friends by themselves (default on). Meals and body data never do.
  auto?: boolean;
  // Seen the note that explains automatic sharing.
  autoInfo?: boolean;
  // Keys of what was already posted by itself ("2027-01-02:t", "2027-01-02:c:<at>").
  posted?: string[];
  // Not shown in leaderboards.
  boardsOff?: boolean;
  // Private profile: only friends (follow each other or share a group) see workouts; followers don't.
  private?: boolean;
  // Monthly challenges the person joined ("2027-01:train12").
  joined?: string[];
  trophies?: Trophy[];
  // Newest alert the person has seen (ms).
  alertsSeen?: number;
  // Opened the year review of that year.
  yearSeen?: number;
  // Pro: weekly goal (workouts and km per week).
  weekGoal?: { train: number; km: number };
  // Profile photo (public URL), kept here to show it without a round trip.
  avatar?: string | null;
};

export const monthKey = (d: Date = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
export const monthName = (m: string, long = true) => new Date(`${m}-15T12:00:00`).toLocaleDateString(LOCALE[getLang()], { month: long ? 'long' : 'short', year: 'numeric' });
const daysOf = (S: AppState, pre: string) => Object.keys(S.log).filter(k => k.startsWith(pre));

const isTrainingDay = (S: AppState, k: string) => { const l = S.log[k]; return !!l && (l.trained || l.cardio.some(countsAsTraining)); };
const kmOf = (S: AppState, k: string) => (S.log[k]?.cardio || []).filter(c => DISTANCE.includes(c.type)).reduce((a, c) => a + (c.km || 0), 0);

// ---------- monthly challenges ----------
// Three every month, the same for everyone, so friends and gyms can race each other. One tap to join.
export type GoalId = 'train12' | 'km50' | 'perfect15';
export const GOALS: { id: GoalId; target: number; unit: 'x' | 'km' | 'd' }[] = [
  { id: 'train12', target: 12, unit: 'x' },
  { id: 'km50', target: 50, unit: 'km' },
  { id: 'perfect15', target: 15, unit: 'd' },
];
export function goalValue(S: AppState, id: GoalId, month = monthKey()) {
  const days = daysOf(S, month);
  if (id === 'train12') return days.filter(k => isTrainingDay(S, k)).length;
  if (id === 'km50') return Math.round(days.reduce((a, k) => a + kmOf(S, k), 0) * 10) / 10;
  return days.filter(k => dayScore(S, k).perfect).length;
}
export const goalKey = (id: GoalId, month = monthKey()) => `${month}:${id}`;
export const goalTitle = (id: GoalId) => t(`mon.${id}` as Key);
export function daysLeft(d: Date = new Date()) { return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() - d.getDate(); }

// Challenges reached now that have no trophy yet (this month and last month, in case the app was closed at month end).
export function newTrophies(S: AppState): Trophy[] {
  const have = new Set((S.social?.trophies || []).map(x => x.id));
  const out: Trophy[] = [];
  const months = [monthKey(), monthKey(addDays(new Date(new Date().getFullYear(), new Date().getMonth(), 1), -1))];
  for (const m of months) for (const g of GOALS) {
    const id = goalKey(g.id, m);
    if ((S.social?.joined || []).includes(id) && !have.has(`m:${id}`) && goalValue(S, g.id, m) >= g.target) out.push({ id: `m:${id}`, at: dayKey() });
  }
  return out;
}
// "m:2027-01:train12" -> month + goal
export function trophyInfo(id: string) {
  const [kind, m, g] = id.split(':');
  if (kind === 'm') return { kind, month: m, goal: g as GoalId, title: goalTitle(g as GoalId), sub: monthName(m) };
  if (kind === 'y') return { kind, month: m, goal: null, title: t('year.trophy', { y: m }), sub: '' };
  return { kind, month: m, goal: null, title: id, sub: '' };
}

// ---------- leaderboards ----------
export type Metric = `lift:${string}` | 'km' | 'train' | 'streak';
export const LIFTS = STD_KEYS;
export const liftTitle = (k: string) => l3(STD[k].t);
export const isReps = (k: string) => !!STD[k]?.reps;

// This month's best per lift (estimated 1RM, or most reps), km, workouts and the current streak, as the board rows.
export function boardRows(S: AppState, streakNow: number) {
  const m = monthKey();
  const rows: { metric: string; period: string; value: number; detail: Record<string, unknown> }[] = [];
  const best: Record<string, { v: number; kg: number; reps: number }> = {};
  for (const k of daysOf(S, m)) for (const x of Object.values(S.log[k].sets || {})) {
    if (!x?.done) continue;
    const key = LIFTS.find(s => STD[s].ids.includes(x.ex));
    if (!key) continue;
    const v = score(key, x.kg, x.reps);
    // Plausible values only: a typo like 1000 kg should not take a gym's first place.
    if (v > 0 && v < (isReps(key) ? 150 : 450) && (!best[key] || v > best[key].v)) best[key] = { v, kg: x.kg || 0, reps: x.reps || 0 };
  }
  for (const x of S.strength) if (x.date.startsWith(m)) {
    const v = score(x.key, x.kg, x.reps);
    if (v > 0 && v < (isReps(x.key) ? 150 : 450) && (!best[x.key] || v > best[x.key].v)) best[x.key] = { v, kg: x.kg, reps: x.reps };
  }
  for (const [k, b] of Object.entries(best)) rows.push({ metric: `lift:${k}`, period: m, value: Math.round(b.v * 10) / 10, detail: { kg: b.kg, reps: b.reps } });
  const km = Math.round(daysOf(S, m).reduce((a, k) => a + kmOf(S, k), 0) * 10) / 10;
  if (km > 0 && km < 5000) rows.push({ metric: 'km', period: m, value: km, detail: {} });
  const tr = daysOf(S, m).filter(k => isTrainingDay(S, k)).length;
  if (tr) rows.push({ metric: 'train', period: m, value: tr, detail: {} });
  if (streakNow) rows.push({ metric: 'streak', period: 'now', value: streakNow, detail: {} });
  for (const g of GOALS) if ((S.social?.joined || []).includes(goalKey(g.id, m))) rows.push({ metric: `ch:${g.id}`, period: m, value: goalValue(S, g.id, m), detail: {} });
  return rows;
}

// ---------- feed cards ----------
export type FeedCard = {
  day?: string; kicker?: string; title?: string; lines?: string[]; rank?: string | null; footer?: string;
  // A route (privacy trimmed), the big numbers under it, a trophy.
  route?: [number, number][]; stats?: [string, string][]; trophy?: string; type?: string;
};

export const exLabel = (ex: string) => (EX[ex] ? l3(EX[ex].name) : ex);

const R = 6371e3;
function dist(a: [number, number], b: [number, number]) {
  const r = Math.PI / 180, dLat = (b[0] - a[0]) * r, dLon = (b[1] - a[1]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
// The first and last 200 m of a route are left out, so nobody sees where a run starts and ends (usually home).
// At most 80 points, rounded to about a metre.
export function shareRoute(route?: [number, number][], hide = 200): [number, number][] | undefined {
  if (!route || route.length < 4) return undefined;
  let a = 0, s = 0;
  while (a < route.length - 1 && s < hide) { s += dist(route[a], route[a + 1]); a++; }
  let b = route.length - 1; s = 0;
  while (b > a && s < hide) { s += dist(route[b], route[b - 1]); b--; }
  const mid = route.slice(a, b + 1);
  if (mid.length < 3) return undefined;
  const step = Math.max(1, Math.ceil(mid.length / 80));
  return mid.filter((_, i) => i % step === 0 || i === mid.length - 1).map(([x, y]) => [Math.round(x * 1e5) / 1e5, Math.round(y * 1e5) / 1e5]);
}

const clock = (min: number) => (min >= 60 ? `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, '0')} h` : `${Math.round(min)} min`);
const when = (d: Date) => d.toLocaleDateString(LOCALE[getLang()], { weekday: 'short', day: 'numeric', month: 'short' }).toLocaleUpperCase(LOCALE[getLang()]);

// The id a run gets once it is in the feed, so it is never posted twice (auto share and the share button).
export const runPostId = (key: string, c: Cardio, i: number) => `${key}:c:${c.at || i}`;

export function runCard(c: Cardio, key: string): FeedCard {
  const p = pace(c);
  const stats: [string, string][] = [];
  if (c.km) stats.push([t('feed.dist'), `${fmt(c.km, 2)} km`]);
  stats.push([t('act.time'), duration(c)]);
  if (p) stats.push([p.unit === 'km/h' ? t('cardio.speed') : t('cardio.pace'), `${p.value} ${p.unit}`]);
  else stats.push(['kcal', fmt(c.kcal)]);
  return { type: c.type, day: when(c.at ? new Date(c.at) : fromKey(key)), kicker: cardioName(c), title: c.km ? `${fmt(c.km, 2)} km` : duration(c), stats, route: shareRoute(c.route), lines: [] };
}

// Strength workout: volume, sets and the three heaviest exercises; a best of the month is called out.
export function workoutCard(S: AppState, key: string, title: string): FeedCard {
  const l = S.log[key];
  const per: Record<string, { sets: number; kg: number; reps: number }> = {};
  let sets = 0, vol = 0, rank: string | null = null;
  for (const x of Object.values(l?.sets || {})) {
    if (!x?.done) continue;
    sets++; vol += (x.kg || 0) * (x.reps || 0);
    const e = (per[x.ex] ||= { sets: 0, kg: 0, reps: 0 });
    e.sets++; if ((x.kg || 0) >= e.kg) { e.kg = x.kg || 0; e.reps = x.reps || 0; }
  }
  const top = Object.entries(per).sort((a, b) => b[1].kg - a[1].kg || b[1].sets - a[1].sets).slice(0, 3);
  const lines = top.map(([ex, e]) => `${exLabel(ex)} · ${e.sets}× ${e.kg ? `${fmt(e.kg)} kg × ${e.reps}` : `${e.reps}`}`);
  // A best of the month (the board value) is worth saying.
  const rows = boardRows(S, 0).filter(r => r.metric.startsWith('lift:'));
  for (const r of rows) {
    const k = r.metric.slice(5);
    const today = Object.values(l?.sets || {}).some(x => x?.done && STD[k].ids.includes(x.ex) && Math.round(score(k, x.kg, x.reps) * 10) / 10 === r.value);
    if (today) { rank = t('feed.monthBest', { ex: liftTitle(k) }); break; }
  }
  const stats: [string, string][] = [[t('feed.sets'), String(sets)]];
  if (vol) stats.push([t('feed.volume'), `${fmt(Math.round(vol))} kg`]);
  return { type: 'gym', day: when(fromKey(key)), kicker: t('feed.workout'), title, lines, stats, rank };
}

export function trophyCard(id: string): FeedCard {
  const i = trophyInfo(id);
  return { trophy: i.goal || 'year', kicker: t('feed.trophyK'), title: i.title, lines: [i.sub].filter(Boolean), day: '' };
}

// ---------- year review ----------
export function yearStats(S: AppState, y: number) {
  const keys = Object.keys(S.log).filter(k => k.startsWith(`${y}-`)).sort();
  let trainings = 0, km = 0, runs = 0, meals = 0, perfect = 0, kcal = 0, active = 0, best = 0, cur = 0, prev = '';
  const months: Record<string, number> = {}, exCount: Record<string, number> = {};
  for (const k of keys) {
    const l = S.log[k];
    const tr = isTrainingDay(S, k), dist = kmOf(S, k);
    if (tr) trainings++;
    km += dist; runs += l.cardio.filter(c => DISTANCE.includes(c.type)).length;
    kcal += l.cardio.reduce((a, c) => a + (c.kcal || 0), 0);
    meals += l.meals.length;
    const on = tr || l.cardio.length > 0 || l.meals.length > 0;
    if (on) { active++; months[k.slice(0, 7)] = (months[k.slice(0, 7)] || 0) + 1; }
    for (const x of Object.values(l.sets || {})) if (x?.done) exCount[x.ex] = (exCount[x.ex] || 0) + 1;
    if (dayScore(S, k).perfect) {
      cur = prev && dayKey(addDays(fromKey(prev), 1)) === k ? cur + 1 : 1;
      perfect++; best = Math.max(best, cur); prev = k;
    }
  }
  const topEx = Object.entries(exCount).sort((a, b) => b[1] - a[1])[0];
  const topMonth = Object.entries(months).sort((a, b) => b[1] - a[1])[0];
  let lift: { key: string; kg: number; reps: number } | null = null;
  let liftPct = -1;
  for (const key of LIFTS) {
    let b: { v: number; kg: number; reps: number } | null = null;
    for (const k of keys) for (const x of Object.values(S.log[k].sets || {})) if (x?.done && STD[key].ids.includes(x.ex)) {
      const v = score(key, x.kg, x.reps); if (v > 0 && (!b || v > b.v)) b = { v, kg: x.kg || 0, reps: x.reps || 0 };
    }
    // The lift furthest up the reference scale is the one to show off.
    if (b) { const th = STD[key].m; const pct = b.v / th[2]; if (pct > liftPct) { liftPct = pct; lift = { key, kg: b.kg, reps: b.reps }; } }
  }
  return {
    year: y, active, trainings, km: Math.round(km * 10) / 10, runs, meals, perfect, bestStreak: best, kcal: Math.round(kcal),
    topEx: topEx ? { ex: topEx[0], sets: topEx[1] } : null, topMonth: topMonth ? topMonth[0] : null, lift,
    level: levelInfo(S).n, firstDay: keys[0] || null,
  };
}
export type YearStats = ReturnType<typeof yearStats>;
// The year to look back on: the past year in January, else the running one.
export const reviewYear = (d: Date = new Date()) => (d.getMonth() === 0 ? d.getFullYear() - 1 : d.getFullYear());
