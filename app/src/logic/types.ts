import type { Lang } from '../i18n/lang';
import type { Plan, Profile, Session } from './plan';
import type { Routine } from './routines';

// carbs and fat in grams, when the source knew them (photo, description, Open Food Facts).
export type Meal = { name: string; kcal: number; protein: number; carbs?: number; fat?: number; img?: string; est?: boolean; time?: string };
// One logged set. `ex` is the exercise key: the catalog id, or the name for exercises the AI invented.
export type SetEntry = { ex: string; kg?: number; reps?: number; done?: boolean };
export type CardioType = 'run' | 'bike' | 'walk' | 'swim' | 'gym' | 'hiit' | 'other';
// name: the workout name as the watch shows it; hr: average heart rate; watch: read from a photo of a sports watch;
// img: the user's own photo of it (small JPEG data URL, stays on the device); sec: exact duration when recorded live.
export type Cardio = { at?: string; type: CardioType; km: number; min: number; sec?: number; kcal: number; route?: [number, number][]; name?: string; hr?: number; watch?: boolean; img?: string };

// The recipe behind a video: structure and style only, never the video itself.
export type VideoTemplate = {
  id: string; name: string; summary: string; hook: string; cuts: number; pace: string;
  shots: { shot: string; angle: string; motion: string; text: string }[];
  text: string; mood: string; music: string; why: string[];
};

export type DayLog = {
  meals: Meal[];
  trained: boolean;
  sessionIdx?: number;
  walk: boolean;
  // Keyed "exerciseIndex.setIndex" within the day's session.
  sets: Record<string, SetEntry>;
  cardio: Cardio[];
  routines: Record<string, boolean>;
  rsteps: Record<string, number[]>;
  // Exercise swapped for today only (machine taken etc.): exerciseIndex -> exercise id.
  swaps?: Record<string, string>;
};

export type ProgressEntry = { date: string; weight?: number; waist?: number; img?: string };
export type StrengthEntry = { key: string; kg: number; reps: number; date: string };

export type AppState = {
  profile: Profile | null;
  plan: Plan | null;
  log: Record<string, DayLog>;
  progress: ProgressEntry[];
  routines: Routine[];
  strength: StrengthEntry[];
  startedAt: string | null;
  example?: boolean;
  // Set once the person has seen their plan and tapped into day 1.
  onboarded?: boolean;
  // Hour of the daily reminder, if one is set.
  reminder?: number | null;
  lang?: Lang;
  // Video templates the person made from their own videos.
  templates?: VideoTemplate[];
  // The person's trainer, if they joined one. `own` keeps their sessions from before the trainer's plan.
  coach?: { id: string; name: string; planAt?: string; note?: string; own?: Session[] };
  // Set when the person runs a studio or works as a trainer: the app then shows the business area up front.
  biz?: 'studio' | 'coach';
  // Version of the short tour after onboarding that the person has seen.
  tour?: number;
  // Set once the person saw the welcome screen after their first sign-in.
  welcomed?: boolean;
  guided?: boolean; // saw the step-by-step intro (also shown once to people who only saw the old welcome)
  // Reels: who they make reels for, how many they finished, the Monday of the week of their last free reel,
  // and (Ultimate) their own logo as a small PNG data URL.
  reels?: { for?: 'me' | 'studio' | 'coach'; made?: number; week?: string; logo?: string };
  // Set when the person already chose how they use ODDO on the start screen, so the tour does not ask again.
  asked?: boolean;
  // Set once the person saw the screen at the end of their free Pro week.
  weekOverSeen?: boolean;
  // Foods and products the person picked from the search or the scanner, newest first, to pick again with one tap.
  foods?: { code: string; name: string; brand: string; kcal100: number; protein100: number; serving: number | null; unit?: string; source: 'oddo' | 'off' | 'generic' }[];
  // Streak milestones at which the day card already opened by itself.
  shareAsked?: number[];
  // Set once the app asked for a store rating.
  reviewAsked?: boolean;
  // Highest level the person has already celebrated; a higher one opens the level-up screen.
  levelSeen?: number;
  // When the person last tapped "later" on the save-your-progress card (ms).
  saveAskedAt?: number;
  // Monday (day key) of the last week review the person opened.
  weekSeen?: string;
  // Pro coach plan: the Monday it was taken over (or skipped) and the budget it set.
  coachWeek?: { monday: string; budget?: number; skipped?: boolean };
  // Intermittent fasting: plan in fasting hours, the running fast's start (ms) and finished fasts, newest first.
  fast?: import('./fast').FastState;
  // The personal week planner (time blocks and projects).
  planner?: import('./planner').Planner;
  // Latest "you in 6 weeks" preview (Pro): the day, both photos (small JPEGs) and the projected change in kg.
  forecast?: { date: string; before: string; after: string; kg: number };
  // Community: automatic sharing, leaderboards, monthly challenges, trophies.
  social?: import('./social').Social;
};

export const emptyState: AppState = { profile: null, plan: null, log: {}, progress: [], routines: [], strength: [], startedAt: null };

export const emptyDay = (): DayLog => ({ meals: [], trained: false, walk: false, sets: {}, cardio: [], routines: {}, rsteps: {} });
