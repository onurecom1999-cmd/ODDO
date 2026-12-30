// Who can make which reel. Onur's plan (2026-12-30): the first reel is free with everything Pro has
// (all templates, any music, the AI director, no ODDO mark). After that Free gets 1 reel a week with the small
// ODDO mark; Pro has no limit and no mark; Ultimate can put its own logo in the corner.
import type { AppState } from '../logic/types';
import { thisWeekStart } from '../logic/reward';
import type { Tier } from '../pro';

export type Who = 'me' | 'studio' | 'coach';

export function reelWho(S: AppState): Who | undefined {
  return S.reels?.for ?? (S.biz === 'studio' ? 'studio' : S.biz === 'coach' ? 'coach' : undefined);
}

export function reelAccess(S: AppState, tier: Tier) {
  const pro = tier !== 'free';
  const made = S.reels?.made ?? 0;
  const first = !pro && made === 0;
  const weekUsed = !pro && made > 0 && S.reels?.week === thisWeekStart();
  return {
    pro, first, weekUsed,
    // Everything unlocked: Pro, or the first reel.
    full: pro || first,
    canMake: pro || first || !weekUsed,
    mark: !(pro || first),
    logo: tier === 'ultimate' ? S.reels?.logo : undefined,
  };
}

// After a reel is finished: count it; a free reel after the first one uses up this week's.
export function countReel(d: AppState, wasFirst: boolean, pro: boolean) {
  d.reels = { ...(d.reels || {}), made: (d.reels?.made ?? 0) + 1 };
  if (!pro && !wasFirst) d.reels.week = thisWeekStart();
}
