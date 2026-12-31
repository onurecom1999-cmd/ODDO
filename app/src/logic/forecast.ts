import { addDays, dayKey, peekLog, totals } from './day';
import type { AppState } from './types';

// What six more weeks like the last two would roughly mean: kg of body fat lost (negative) or lean mass gained (positive).
// From the average gap between eaten and allowed kcal on logged days (7,700 kcal ≈ 1 kg fat); too little data: a typical value for the goal.
export function projection(S: AppState) {
  const goal = S.profile?.goal || 'fit';
  const days = Array.from({ length: 14 }, (_, i) => dayKey(addDays(new Date(), -i - 1)));
  const logs = days.map(k => peekLog(S, k));
  const fed = logs.filter(l => l.meals.length >= 2);
  const trainings = Math.round((logs.filter(l => l.trained).length / 2) * 10) / 10;
  let kg: number;
  if (S.plan && fed.length >= 4) {
    const gap = fed.reduce((a, l) => a + (S.plan!.budget + (l.trained ? S.plan!.bonus : 0) - totals(l).kcal), 0) / fed.length;
    kg = goal === 'muscle' && gap < 0 ? Math.min(1.5, (-gap * 42) / 7700 / 3) : (-gap * 42) / 7700;
  } else kg = goal === 'lose' ? -2.5 : goal === 'muscle' ? 1 : -1;
  kg = Math.max(-5, Math.min(2, Math.round(kg * 10) / 10));
  return { kg, trainings: trainings || S.profile?.days || 3, estimated: fed.length < 4 };
}

export const forecastThisWeek = (S: AppState) => !!S.forecast && dayKey(addDays(new Date(), -6)) <= S.forecast.date;
