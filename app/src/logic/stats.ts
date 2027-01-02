import { addDays, countsAsTraining, dayKey, dayStatus, DISTANCE } from './day';
import { STD_KEYS, strengthBest } from './strength';
import type { AppState } from './types';

// ---------- running: best efforts and predictions ----------
// Without split times per kilometre, a run's average pace stands in for every distance it covered.
export const EFFORTS = [1, 5, 10, 21.1] as const;
export type Effort = { km: number; min: number; date: string };

function runs(S: AppState) {
  const out: { key: string; km: number; min: number }[] = [];
  for (const [key, l] of Object.entries(S.log)) for (const c of l.cardio || []) if (c.type === 'run' && c.km > 0.5 && c.min > 0 && c.min / c.km > 2.4) out.push({ key, km: c.km, min: c.min });
  return out;
}
export function bestEfforts(S: AppState) {
  const all = runs(S);
  return EFFORTS.map(d => {
    const list = all.filter(r => r.km >= d).map(r => ({ km: d, min: (r.min * d) / r.km, date: r.key })).sort((a, b) => a.min - b.min);
    return { km: d, best: list[0] || null, second: list[1] || null, count: list.length };
  });
}
// Riegel's formula from the best run of the last 90 days that was at least 3 km.
export function predictions(S: AppState) {
  const since = dayKey(addDays(new Date(), -90));
  const base = runs(S).filter(r => r.key >= since && r.km >= 3).sort((a, b) => a.min / a.km - b.min / b.km)[0];
  if (!base) return null;
  return { from: base, list: [5, 10, 21.1, 42.2].map(d => ({ km: d, min: base.min * Math.pow(d / base.km, 1.06) })) };
}
export const clock = (min: number) => {
  const s = Math.round(min * 60), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${m}:${String(ss).padStart(2, '0')}`;
};
export const paceOf = (min: number, km: number) => clock(min / km);

// ---------- strength: all-time bests ----------
export function liftBests(S: AppState) {
  return STD_KEYS.map(k => ({ key: k, best: strengthBest(S, k) })).filter(x => x.best) as { key: string; best: { v: number; kg: number; reps: number; date: string } }[];
}

// ---------- weeks ----------
export function monday(d: Date = new Date()) { const x = new Date(d); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }

// Load of one day: minutes of cardio weighted by type, plus strength sets. A rough, steady measure to compare weeks.
const W: Record<string, number> = { run: 1.2, bike: 0.8, walk: 0.4, swim: 1.1, gym: 0.9, hiit: 1.4, other: 0.7 };
export function dayLoad(S: AppState, key: string) {
  const l = S.log[key];
  if (!l) return 0;
  const cardio = l.cardio.reduce((a, c) => a + (c.min || 0) * (W[c.type] ?? 0.7), 0);
  const sets = Object.values(l.sets || {}).filter(x => x?.done).length;
  return Math.round(cardio + sets * 3 + (l.trained && !sets ? 30 : 0));
}

export type LogDay = { key: string; load: number; km: number; trained: boolean; food: 'in' | 'over' | 'none'; future: boolean };
// The last n weeks, Monday to Sunday: how much moved and whether food stayed within the budget. Nutrition belongs in the log.
export function trainingLog(S: AppState, weeks = 4) {
  const start = addDays(monday(), -7 * (weeks - 1)), today = dayKey();
  const out: { monday: string; days: LogDay[]; km: number; load: number; trainings: number; foodDays: number }[] = [];
  for (let w = 0; w < weeks; w++) {
    const days: LogDay[] = [];
    for (let i = 0; i < 7; i++) {
      const key = dayKey(addDays(start, w * 7 + i)), l = S.log[key];
      const st = l && S.plan ? dayStatus(S, key) : null;
      days.push({
        key, load: dayLoad(S, key), future: key > today,
        km: (l?.cardio || []).filter(c => DISTANCE.includes(c.type)).reduce((a, c) => a + c.km, 0),
        trained: !!l && (l.trained || l.cardio.some(countsAsTraining)),
        food: !st || !st.meals ? 'none' : st.inBudget ? 'in' : 'over',
      });
    }
    out.push({
      monday: days[0].key, days, km: Math.round(days.reduce((a, d) => a + d.km, 0) * 10) / 10, load: days.reduce((a, d) => a + d.load, 0),
      trainings: days.filter(d => d.trained).length, foodDays: days.filter(d => d.food === 'in').length,
    });
  }
  return out;
}

// This week's load against the average of the four weeks before.
export function loadTrend(S: AppState) {
  const weeks = trainingLog(S, 5);
  const now = weeks[4].load, before = weeks.slice(0, 4).map(w => w.load);
  const avg = before.reduce((a, b) => a + b, 0) / 4;
  const level: 'low' | 'steady' | 'high' = !avg ? (now ? 'steady' : 'low') : now > avg * 1.3 ? 'high' : now < avg * 0.6 ? 'low' : 'steady';
  return { now, last: weeks[3].load, avg: Math.round(avg), level };
}

// ---------- weekly goals ----------
export type WeekGoal = { train: number; km: number };
export function weekGoal(S: AppState): WeekGoal { return S.social?.weekGoal ?? { train: S.plan?.schedule.length ?? 3, km: 0 }; }
export function weekProgress(S: AppState) {
  const w = trainingLog(S, 1)[0];
  return { train: w.trainings, km: w.km, food: w.foodDays };
}
