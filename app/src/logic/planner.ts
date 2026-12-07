import { addDays, dayKey, fromKey } from './day';
import type { AppState } from './types';

// The personal week planner: time blocks per day, sorted by time, optionally tied to a project.
export type CalCat = 'gym' | 'food' | 'work' | 'focus' | 'project' | 'life';
export type CalItem = { id: string; day: string; time: string; dur: number; title: string; cat: CalCat; project?: string; done?: boolean };
export type CalProject = { id: string; name: string; color: string };
export type Planner = { items: CalItem[]; projects: CalProject[] };

export const CATS: CalCat[] = ['gym', 'food', 'work', 'focus', 'project', 'life'];
export const CAT_COLOR: Record<CalCat, string> = {
  gym: '#d4ff3a', food: '#ffb547', work: '#6aa9ff', focus: '#b58cff', project: '#4fe3c1', life: '#a8a89e',
};
export const PROJECT_COLORS = ['#4fe3c1', '#ff7ab6', '#6aa9ff', '#ffb547', '#b58cff', '#ff5a4d'];
export const DURS = [15, 30, 45, 60, 90, 120, 180];
export const MAX_PROJECTS = 6;

export const newId = () => Math.random().toString(36).slice(2, 10);
export const planner = (S: AppState): Planner => S.planner || { items: [], projects: [] };

// Monday of the week that holds `d`.
export function mondayOf(d: Date = new Date()) {
  const x = new Date(d); x.setHours(12, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}
export const weekKeys = (monday: Date) => Array.from({ length: 7 }, (_, i) => dayKey(addDays(monday, i)));

export function validTime(s: string) {
  const m = /^(\d{1,2})[:.](\d{2})$/.exec(s.trim());
  if (!m || +m[1] > 23 || +m[2] > 59) return null;
  return `${m[1].padStart(2, '0')}:${m[2]}`;
}
export const toMin = (time: string) => { const [h, m] = time.split(':').map(Number); return h * 60 + m; };
export const endTime = (time: string, dur: number) => { const e = Math.min(toMin(time) + dur, 24 * 60 - 1); return `${String(Math.floor(e / 60)).padStart(2, '0')}:${String(e % 60).padStart(2, '0')}`; };

export const itemsOn = (P: Planner, day: string) => P.items.filter(i => i.day === day).sort((a, b) => toMin(a.time) - toMin(b.time));

// New start times when the block at `from` is moved to position `to` in a day's sorted list.
// Each step swaps two neighbours: the later one takes the earlier start, the other follows right after (gap kept).
export function reorderTimes(list: CalItem[], from: number, to: number): Record<string, string> {
  const arr = list.map(i => ({ id: i.id, time: i.time, dur: i.dur }));
  const dir = to > from ? 1 : -1;
  for (let j = from; j !== to; j += dir) {
    const [a, b] = dir > 0 ? [j, j + 1] : [j - 1, j];
    const first = arr[a], second = arr[b];
    const gap = Math.max(0, toMin(second.time) - toMin(first.time) - first.dur);
    const start = first.time;
    second.time = start; first.time = endTime(start, second.dur + gap);
    arr[a] = second; arr[b] = first;
  }
  return Object.fromEntries(arr.map(x => [x.id, x.time]));
}

export function colorOf(P: Planner, it: CalItem) {
  const p = it.project && P.projects.find(x => x.id === it.project);
  return p ? p.color : CAT_COLOR[it.cat];
}

// Next block that has not ended yet today, then the rest of the day.
export function upcoming(P: Planner, now = new Date()) {
  const n = now.getHours() * 60 + now.getMinutes();
  return itemsOn(P, dayKey(now)).filter(i => !i.done && toMin(i.time) + i.dur > n);
}

type Title = (k: 'morning' | 'breakfast' | 'deep' | 'work' | 'lunch' | 'gym' | 'dinner' | 'review' | 'sleep' | 'weekplan' | 'rest') => string;

// A sensible default day so nobody starts from an empty page: meals, focus blocks (one per project, rotating),
// gym on training days and a short review in the evening. Only used for days that are still empty.
export function templateDay(S: AppState, P: Planner, day: string, title: Title): CalItem[] {
  const d = fromKey(day), wd = d.getDay(), idx = (wd + 6) % 7;
  const train = S.plan ? S.plan.schedule.includes(wd) : [1, 3, 5].includes(wd);
  const pr = P.projects;
  const proj = (k: number): Partial<CalItem> => pr.length ? { cat: 'project', project: pr[(idx * 2 + k) % pr.length].id, title: pr[(idx * 2 + k) % pr.length].name } : { cat: k ? 'work' : 'focus', title: title(k ? 'work' : 'deep') };
  const b = (time: string, dur: number, x: Partial<CalItem>): CalItem => ({ id: newId(), day, time, dur, title: '', cat: 'life', ...x });
  if (wd === 0) {
    return [
      b('09:00', 30, { cat: 'food', title: title('breakfast') }),
      b('11:00', 120, { cat: 'life', title: title('rest') }),
      ...(train ? [b('16:00', 90, { cat: 'gym', title: title('gym') })] : []),
      b('18:30', 45, { cat: 'focus', title: title('weekplan') }),
      b('19:30', 45, { cat: 'food', title: title('dinner') }),
      b('23:00', 30, { cat: 'life', title: title('sleep') }),
    ];
  }
  const short = wd === 6;
  return [
    b('07:30', 30, { cat: 'life', title: title('morning') }),
    b('08:00', 30, { cat: 'food', title: title('breakfast') }),
    b('09:00', 120, proj(0)),
    ...(short ? [] : [b('11:15', 60, { cat: 'work', title: title('work') })]),
    b('13:00', 45, { cat: 'food', title: title('lunch') }),
    ...(short ? [] : [b('14:00', 150, proj(1))]),
    ...(train ? [b('17:30', 90, { cat: 'gym', title: title('gym') })] : []),
    b('19:30', 45, { cat: 'food', title: title('dinner') }),
    b('21:30', 15, { cat: 'focus', title: title('review') }),
    b('23:00', 30, { cat: 'life', title: title('sleep') }),
  ];
}

// Planned and done hours per project, and done share, for one week.
export function weekSummary(P: Planner, keys: string[]) {
  const items = P.items.filter(i => keys.includes(i.day));
  const projects = P.projects.map(p => {
    const mine = items.filter(i => i.project === p.id);
    return { ...p, planned: mine.reduce((a, i) => a + i.dur, 0) / 60, done: mine.filter(i => i.done).reduce((a, i) => a + i.dur, 0) / 60 };
  });
  const gym = items.filter(i => i.cat === 'gym');
  return { total: items.length, done: items.filter(i => i.done).length, projects, gym: gym.length, gymDone: gym.filter(i => i.done).length };
}

// The week as a calendar file with a reminder 10 minutes before each block (web has no push).
export function weekIcs(P: Planner, keys: string[]) {
  const now = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const esc = (s: string) => s.replace(/[\\,;]/g, m => '\\' + m).replace(/\n/g, ' ');
  const ev = P.items.filter(i => keys.includes(i.day)).map(i => {
    const start = `${i.day.replace(/-/g, '')}T${i.time.replace(':', '')}00`;
    return ['BEGIN:VEVENT', `UID:oddo-${i.id}@oddo-app`, `DTSTAMP:${now}`, `DTSTART:${start}`, `DURATION:PT${i.dur}M`, `SUMMARY:${esc(i.title)}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(i.title)}`, 'TRIGGER:-PT10M', 'END:VALARM', 'END:VEVENT'].join('\r\n');
  });
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ODDO//Planner//EN', 'CALSCALE:GREGORIAN', ...ev, 'END:VCALENDAR'].join('\r\n');
}
