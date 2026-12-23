import { EX } from './exercises';
import type { SetEntry } from './types';

// Rough energy cost of strength sets, from MET values (1 MET ≈ 1 kcal per kg body weight per hour).
// Big leg and hip movements cost more than presses and pulls, isolation and core work less.
// Heavier loads relative to body weight add up to 2 MET. Rest between sets counts at 2 MET.
const BIG = /squat|deadlift|rdl|leg_press|lunge|pistol|clean|thruster|burpee|getup|nordic/;
const SMALL = /calf|crunch|plank|hollow|face_pull|leg_curl|halo|superman|glute_bridge|curl|raise|hang|carry|mobility/;

export function workMet(ex: string) {
  if (ex === 'kb_swing') return 8;
  if (BIG.test(ex)) return 6;
  if (SMALL.test(ex)) return 3.5;
  return EX[ex] ? 5 : 4.5;
}

export function setKcal(s: SetEntry, bodyKg: number, restSec: number) {
  if (!s.done) return 0;
  const timed = !!EX[s.ex]?.timed;
  const reps = s.reps ?? 0;
  const work = timed ? reps : reps * (s.ex === 'kb_getup' ? 20 : 3);
  const load = s.kg && bodyKg ? Math.min(2, (3 * s.kg) / bodyKg) : 0;
  return (bodyKg * ((workMet(s.ex) + load) * work + 2 * restSec)) / 3600;
}

// Burned kcal of the finished sets in a list.
export function setsKcal(sets: (SetEntry | undefined)[], bodyKg: number, restSec: number) {
  return sets.reduce((a, s) => a + (s ? setKcal(s, bodyKg, restSec) : 0), 0);
}
