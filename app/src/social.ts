import { useEffect, useRef } from 'react';
import { post } from './community';
import { t } from './i18n';
import { dayKey, sessionFor } from './logic/day';
import { sessionTitle } from './logic/names';
import { newTrophies, runCard, runPostId, trophyCard, workoutCard } from './logic/social';
import type { AppState } from './logic/types';
import { useApp } from './state';
import { useToast } from './ui/kit';

// Today's workout, runs and new trophies go to friends by themselves, like on Strava, unless switched off.
// Meals, weight and photos of the body are never shared by themselves.
export function useAutoShare() {
  const { S, update } = useApp();
  const toast = useToast();
  const busy = useRef(false);
  const key = dayKey();
  const l = S.log[key];
  const sig = `${key}|${l?.trained ? 1 : 0}|${l?.cardio.length ?? 0}|${(S.social?.joined || []).length}|${JSON.stringify(S.log[key]?.cardio.map(c => c.km) || [])}`;

  useEffect(() => {
    if (S.example || !S.profile || busy.current) return;
    // Trophies are kept even when sharing is off.
    const fresh = newTrophies(S);
    if (fresh.length) {
      update(d => { d.social = { ...d.social, trophies: [...(d.social?.trophies || []), ...fresh] }; });
      toast(t('mon.won'));
    }
    if (S.social?.auto === false) return;
    const jobs = pending(S, fresh.map(f => f.id));
    if (!jobs.length) return;
    busy.current = true;
    // A short wait, so a run that is still being edited or a last set is in before the post goes out.
    const id = setTimeout(async () => {
      const done: string[] = [];
      for (const j of jobs) {
        try { await post(j.card, '', 'friends', j.kind); done.push(j.id); } catch { break; }
      }
      busy.current = false;
      if (done.length) {
        update(d => { d.social = { ...d.social, posted: [...(d.social?.posted || []), ...done].slice(-200) }; });
        toast(t('feed.autoDone'));
      }
    }, 20000);
    return () => { clearTimeout(id); busy.current = false; };
  }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps
}

function pending(S: AppState, trophies: string[]) {
  const key = dayKey(), l = S.log[key], have = new Set(S.social?.posted || []);
  const jobs: { id: string; kind: 'workout' | 'run' | 'badge'; card: ReturnType<typeof runCard> }[] = [];
  if (l?.trained && Object.values(l.sets || {}).some(x => x?.done) && !have.has(`${key}:t`)) {
    jobs.push({ id: `${key}:t`, kind: 'workout', card: workoutCard(S, key, sessionTitle(sessionFor(S, key).session)) });
  }
  (l?.cardio || []).forEach((c, i) => {
    const id = runPostId(key, c, i);
    // Only real sessions: at least 10 minutes or 1 km.
    if (!have.has(id) && (c.km >= 1 || c.min >= 10)) jobs.push({ id, kind: 'run', card: runCard(c, key) });
  });
  const today = (S.social?.trophies || []).filter(x => x.at === key).map(x => x.id);
  for (const tr of new Set([...today, ...trophies])) if (!have.has(tr)) jobs.push({ id: tr, kind: 'badge', card: trophyCard(tr) });
  return jobs;
}
