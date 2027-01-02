import { dayKey, dayScore, streak } from './logic/day';
import type { AppState } from './logic/types';
import { levelInfo } from './logic/level';
import { boardRows } from './logic/social';
import { sendSource } from './source';
import { supabase } from './supabase';

// Accounts start anonymous: no sign-up wall before day 1. Email can be linked later to keep the data.
let session: Promise<string | null> | null = null;
export function userId(): Promise<string | null> {
  if (!supabase) return Promise.resolve(null);
  if (!session) session = (async () => {
    try {
      const { data } = await supabase.auth.getSession();
      if (data.session) return data.session.user.id;
      const res = await supabase.auth.signInAnonymously();
      return res.data.user?.id ?? null;
    } catch {
      return null;
    }
  })().then(id => { if (!id) session = null; return id; });
  return session;
}

// After signing in with email the cached id belongs to the old session.
export function resetSession() { session = null; lastProfile = ''; lastBoard = ''; }

// Photos stay on the device; the backup carries everything else.
function withoutImages(S: AppState): AppState {
  return {
    ...S,
    progress: S.progress.map(({ img, ...e }) => e),
    log: Object.fromEntries(Object.entries(S.log).map(([k, l]) => [k, { ...l, meals: l.meals.map(({ img, ...m }) => m), cardio: (l.cardio || []).map(({ img, ...c }) => c) }])),
  };
}

let timer: ReturnType<typeof setTimeout> | null = null;
let lastProfile = '';
// Called after every change; writes at most every few seconds.
export function backup(S: AppState) {
  if (!supabase || S.example || !((S.profile && S.onboarded) || S.biz)) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { timer = null; push(S).catch(() => {}); }, 4000);
}

async function push(S: AppState) {
  const id = await userId();
  if (!id || !supabase) return;
  await supabase.from('app_state').upsert({ user_id: id, data: withoutImages(S), updated_at: new Date().toISOString() });
  if (!S.profile) return;
  const sc = dayScore(S, dayKey());
  // The quick start makes the name optional; teammates then see a short stand-in instead of an empty line.
  const row = { id, name: (S.profile!.name || `ODDO ${id.slice(0, 4).toUpperCase()}`).slice(0, 30), lang: S.lang || 'de', streak: streak(S), today_done: sc.done, today_all: sc.all, today_date: dayKey() };
  // Level, trophies and the leaderboard switch show on the person's community card.
  const social = { level: levelInfo(S).n, trophies: (S.social?.trophies || []).map(x => x.id).slice(-60), boards: !S.social?.boardsOff, private: !!S.social?.private };
  const sig = JSON.stringify({ ...row, ...social });
  if (sig !== lastProfile) {
    let { error } = await supabase.from('profiles').upsert({ ...row, ...social });
    // Until the newest coach.sql has run, the new columns do not exist yet: keep the old sync working.
    if (error && /column|schema cache/i.test(error.message)) {
      const { private: _p, ...older } = social; // eslint-disable-line @typescript-eslint/no-unused-vars
      ({ error } = await supabase.from('profiles').upsert({ ...row, ...older }));
      if (error && /column|schema cache/i.test(error.message)) ({ error } = await supabase.from('profiles').upsert(row));
    }
    if (!error) { lastProfile = sig; sendSource(); }
  }
  await pushBoard(S, row.streak);
}

let lastBoard = '';
async function pushBoard(S: AppState, streakNow: number) {
  if (!supabase) return;
  const rows = boardRows(S, streakNow);
  const sig = JSON.stringify(rows);
  if (!rows.length || sig === lastBoard) return;
  const { error } = await supabase.from('board').upsert(rows.map(r => ({ ...r, updated_at: new Date().toISOString() })));
  if (!error) lastBoard = sig;
}

// After signing in on a new device: the saved state, if there is one.
export async function restore(): Promise<AppState | null> {
  const id = await userId();
  if (!id || !supabase) return null;
  const { data } = await supabase.from('app_state').select('data').eq('user_id', id).maybeSingle();
  return (data?.data as AppState) ?? null;
}
