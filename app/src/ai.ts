import { Platform } from 'react-native';
import type { CardioType } from './logic/types';
import { SITE } from './site';
import { supabase } from './supabase';

// The ODDO server function that talks to Claude. The API key lives only on the server.
const BASE = Platform.OS === 'web' ? '' : SITE;
const ENDPOINT = `${BASE}/.netlify/functions/ai`;

export type FoodEstimate = { name: string; items: { name: string; grams: number }[]; kcal: number; protein: number; carbs: number; fat: number; confidence: string; hint: string };

export class AiError extends Error {
  constructor(public code: 'offline' | 'limit' | 'upgrade' | 'unavailable' | 'no_food' | 'failed') { super(code); }
}

async function call<T>(task: string, body: Record<string, unknown>): Promise<T> {
  let token = '';
  try { token = (await supabase?.auth.getSession())?.data.session?.access_token || ''; } catch {}
  let res: Response;
  try {
    res = await fetch(ENDPOINT, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ task, ...body }) });
  } catch { throw new AiError('offline'); }
  if (res.status === 402) throw new AiError('upgrade');
  if (res.status === 429) throw new AiError('limit');
  if (res.status === 404 || res.status === 503) throw new AiError('unavailable');
  if (!res.ok) throw new AiError('failed');
  return (await res.json()) as T;
}

function clean(r: any): FoodEstimate | null {
  if (!r || typeof r !== 'object') return null;
  const n = (v: unknown) => Math.max(0, Math.round(Number(v) || 0));
  const out: FoodEstimate = {
    name: String(r.name || '').slice(0, 60), kcal: n(r.kcal), protein: n(r.protein), carbs: n(r.carbs), fat: n(r.fat),
    confidence: String(r.confidence || '').slice(0, 12), hint: String(r.hint || '').slice(0, 160),
    items: (Array.isArray(r.items) ? r.items : []).slice(0, 8).map((i: any) => ({ name: String(i?.name || '').slice(0, 40), grams: n(i?.grams) })),
  };
  return out.name && out.kcal ? out : null;
}

// Photo as a data URL (JPEG). Throws AiError('no_food') when nothing edible is recognised.
export async function estimatePhoto(image: string, lang: string): Promise<FoodEstimate> {
  const r = clean(await call('food_photo', { image, lang }));
  if (!r) throw new AiError('no_food');
  return r;
}
export async function estimateText(text: string, lang: string): Promise<FoodEstimate> {
  const r = clean(await call('food_text', { text: text.slice(0, 500), lang }));
  if (!r) throw new AiError('no_food');
  return r;
}
export async function aiJson<T>(task: 'plan' | 'tips' | 'creator' | 'template' | 'reelcut', payload: Record<string, unknown>): Promise<T> { return call<T>(task, payload); }

// Nutrition table of a packaged product, read from a photo (values per 100 g or 100 ml).
export type Label = { name: string; brand: string; kcal100: number; protein100: number; serving: number | null };
export async function readLabel(image: string, lang: string): Promise<Label> {
  const r = await call<any>('label', { image, lang });
  const n = (v: unknown, max: number) => Math.min(max, Math.max(0, Number(v) || 0));
  if (!r?.name || !(Number(r.kcal100) >= 0)) throw new AiError('no_food');
  const serving = Math.round(n(r.serving, 2000));
  return { name: String(r.name).slice(0, 80), brand: String(r.brand || '').slice(0, 60), kcal100: Math.round(n(r.kcal100, 950)), protein100: Math.round(n(r.protein100, 100) * 10) / 10, serving: serving || null };
}

// A workout read from a photo of a sports watch or a fitness app screenshot.
export type WatchWorkout = { type: CardioType; name: string; min: number; km: number; kcal: number; total: boolean; hr: number; date: string; start: string; confidence: string };
const WATCH_TYPES: CardioType[] = ['run', 'bike', 'walk', 'swim', 'gym', 'hiit', 'other'];
export async function readWatch(image: string, lang: string, today: string): Promise<WatchWorkout> {
  const r = await call<any>('watch', { image, lang, today });
  const n = (v: unknown, max: number) => Math.min(max, Math.max(0, Number(v) || 0));
  const type = WATCH_TYPES.includes(r?.type) ? (r.type as CardioType) : r?.type ? 'other' : null;
  const min = Math.round(n(r?.min, 1440));
  if (!type || !(min || Number(r?.kcal) > 0 || Number(r?.km) > 0)) throw new AiError('no_food');
  return {
    type, name: String(r.name || '').slice(0, 30), min, km: Math.round(n(r.km, 500) * 100) / 100, kcal: Math.round(n(r.kcal, 5000)),
    total: !!r.total, hr: Math.round(n(r.hr, 230)), date: /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : '', start: /^\d{1,2}:\d{2}$/.test(r.start) ? r.start : '',
    confidence: String(r.confidence || '').slice(0, 12),
  };
}

// "You in 6 weeks": the person's photo edited into a realistic preview (Pro). Returns the image as a data URL.
const FORECAST = `${BASE}/.netlify/functions/forecast`;
export async function forecastImage(image: string, info: { kg: number; trainings: number; goal: string }): Promise<string> {
  let token = '';
  try { token = (await supabase?.auth.getSession())?.data.session?.access_token || ''; } catch {}
  let res: Response;
  try {
    res = await fetch(FORECAST, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ image, ...info }) });
  } catch { throw new AiError('offline'); }
  if (res.status === 402) throw new AiError('upgrade');
  if (res.status === 429) throw new AiError('limit');
  if (res.status === 422) throw new AiError('no_food');
  if (res.status === 404 || res.status === 503) throw new AiError('unavailable');
  if (!res.ok) throw new AiError('failed');
  const r = await res.json();
  if (!r?.image) throw new AiError('failed');
  return String(r.image);
}

// A photo of the fridge or pantry: what is in it, and 3 meals to cook from it at about `kcal` each.
export type FridgeRecipe = { name: string; mins: number; kcal: number; protein: number; carbs: number; fat: number; uses: { name: string; g: number }[]; extra: string[]; steps: string[] };
export async function fridgeRecipes(image: string, lang: string, kcal: number, goal: string): Promise<{ seen: string[]; recipes: FridgeRecipe[] }> {
  const r = await call<any>('fridge', { image, lang, kcal, goal });
  const n = (v: unknown, max: number) => Math.round(Math.min(max, Math.max(0, Number(v) || 0)));
  const s = (v: unknown, len: number) => String(v ?? '').slice(0, len);
  const recipes = (Array.isArray(r?.recipes) ? r.recipes : []).slice(0, 3).map((x: any): FridgeRecipe => ({
    name: s(x?.name, 60), mins: n(x?.mins, 120), kcal: n(x?.kcal, 3000), protein: n(x?.protein, 300), carbs: n(x?.carbs, 500), fat: n(x?.fat, 300),
    uses: (Array.isArray(x?.uses) ? x.uses : []).slice(0, 12).map((u: any) => ({ name: s(u?.name, 40), g: n(u?.g, 2000) })).filter((u: { name: string }) => u.name),
    extra: (Array.isArray(x?.extra) ? x.extra : []).slice(0, 3).map((e: unknown) => s(e, 40)).filter(Boolean),
    steps: (Array.isArray(x?.steps) ? x.steps : []).slice(0, 8).map((e: unknown) => s(e, 240)).filter(Boolean),
  })).filter((x: FridgeRecipe) => x.name && x.kcal);
  if (!recipes.length) throw new AiError('no_food');
  return { seen: (Array.isArray(r?.seen) ? r.seen : []).slice(0, 20).map((e: unknown) => s(e, 30)).filter(Boolean), recipes };
}
