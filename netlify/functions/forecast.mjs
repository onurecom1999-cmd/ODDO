// "You in 6 weeks": edits the person's own photo into a realistic preview of steady progress.
// Pro and Ultimate only, a few per week. Image model: Google Gemini (env GEMINI_API_KEY, optional FORECAST_MODEL).
// The photo is only passed through to Google for this one image and is never stored here.
import { createHash } from 'node:crypto';
import { getStore } from '@netlify/blobs';
import { tierOf, userFrom } from '../lib/supabase.mjs';

const KEY = () => String(process.env.GEMINI_API_KEY || '').trim().replace(/^["']|["']$/g, '');
const MODEL = process.env.FORECAST_MODEL || 'gemini-2.5-flash-image';
const API = () => `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;
const PER_WEEK = { free: 0, pro: 2, ultimate: 5 };

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

function week() {
  const d = new Date(); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

// Counts per account and week; only a one-way hash of the account is kept.
async function overLimit(user, tier) {
  try {
    const wk = week();
    const store = getStore('ai-limits');
    const key = `${wk}/forecast/${createHash('sha256').update(`${wk}:${user}`).digest('hex').slice(0, 32)}`;
    const n = Number((await store.get(key)) || 0);
    if (n >= PER_WEEK[tier]) return true;
    await store.set(key, String(n + 1));
  } catch {}
  return false;
}

function promptFor(b) {
  const kg = Math.max(-6, Math.min(3, Number(b.kg) || 0));
  const goal = ({ lose: 'lose fat', muscle: 'build muscle', fit: 'get fitter and leaner', skill: 'get stronger' })[b.goal] || 'get fitter';
  const change = kg < -0.4 ? `about ${Math.abs(kg).toFixed(1)} kg less body fat` : kg > 0.4 ? `about ${kg.toFixed(1)} kg more lean muscle` : 'the same weight but firmer and a bit more defined';
  return `Edit this photo to show the same person six weeks from now, after training ${Number(b.trainings) || 3} times a week and eating to their plan to ${goal}: ${change}.
Rules:
- Same person, same face, same hair, same skin tone, same clothes, same pose, same background, same light and camera angle. Only the body changes.
- Keep the change realistic and modest for six weeks: slightly slimmer waist and face for fat loss, slightly fuller shoulders, arms and chest for muscle, a bit better posture. No dramatic transformation, no six-pack that is not plausible, no filters, no beauty retouching.
- Keep the person dressed exactly as in the photo. Never remove or change clothing.
- Photorealistic, like a normal phone photo.
If the photo does not show an adult person, return no image.`;
}

export default async (req) => {
  try {
    if (req.method === 'GET' && new URL(req.url).searchParams.has('check')) return json(200, { key: !!KEY(), model: MODEL });
    if (req.method !== 'POST') return json(405, { error: 'method' });
    if (!KEY()) return json(503, { error: 'unavailable' });
    let b; try { b = await req.json(); } catch { return json(400, { error: 'bad_json' }); }
    const img = String(b?.image || '');
    if (!img) return json(400, { error: 'image' });
    if (img.length > 3_000_000) return json(413, { error: 'too_large' });
    const user = await userFrom(req);
    const tier = await tierOf(user);
    if (!user || tier === 'free') return json(402, { error: 'upgrade', tier });
    if (await overLimit(user, tier)) return json(429, { error: 'limit', tier });

    const data = img.replace(/^data:image\/[\w+.-]+;base64,/, '');
    const mime = data.startsWith('iVBOR') ? 'image/png' : data.startsWith('UklGR') ? 'image/webp' : 'image/jpeg';
    let res;
    try {
      res = await fetch(API(), {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': KEY() },
        body: JSON.stringify({ contents: [{ parts: [{ inline_data: { mime_type: mime, data } }, { text: promptFor(b) }] }], generationConfig: { responseModalities: ['IMAGE'] } }),
      });
    } catch { return json(503, { error: 'unavailable' }); }
    if (!res.ok) {
      let detail = ''; try { detail = JSON.stringify((await res.json())?.error || {}).slice(0, 300); } catch {}
      console.error(`gemini ${res.status} model=${MODEL} ${detail}`);
      return json(res.status === 400 ? 422 : 503, { error: res.status === 400 ? 'no_person' : 'unavailable' });
    }
    const out = await res.json();
    const parts = out?.candidates?.[0]?.content?.parts || [];
    const pic = parts.find(p => p.inlineData?.data || p.inline_data?.data);
    if (!pic) { console.error(`gemini no image finish=${out?.candidates?.[0]?.finishReason} block=${out?.promptFeedback?.blockReason}`); return json(422, { error: 'no_person' }); }
    const d = pic.inlineData || pic.inline_data;
    return json(200, { image: `data:${d.mimeType || d.mime_type || 'image/png'};base64,${d.data}` });
  } catch (e) {
    console.error(`forecast crashed: ${String(e?.stack || e).slice(0, 500)}`);
    return json(500, { error: 'failed' });
  }
};
