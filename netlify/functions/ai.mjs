// ODDO's AI endpoint. The app sends a task; this calls Claude with the server-side key.
// Env (set in Netlify, never in the repo): ANTHROPIC_API_KEY, optional AI_MODEL.
import { createHash } from 'node:crypto';
import { getStore } from '@netlify/blobs';
import { tierOf, userFrom } from '../lib/supabase.mjs';

// Trimmed, so a space or line break copied along with the key does not break it.
const KEY = () => String(process.env.ANTHROPIC_API_KEY || '').trim().replace(/^["']|["']$/g, '');
// An own Anthropic key (sk-ant-…) goes straight to Anthropic. Netlify's AI gateway puts its own token in ANTHROPIC_API_KEY
// together with ANTHROPIC_BASE_URL; that token only works through the gateway, so then the gateway address is used.
const API = () => (KEY().startsWith('sk-ant-') || !process.env.ANTHROPIC_BASE_URL ? 'https://api.anthropic.com' : process.env.ANTHROPIC_BASE_URL.replace(/\/$/, '')) + '/v1/messages';
const MODEL = process.env.AI_MODEL || 'claude-sonnet-5-5';
// Per account (or IP) and day. Free gets a taste; Pro is generous but still capped against abuse.
const LIMITS = {
  free: { food_photo: 3, food_text: 5, label: 5, watch: 3, tips: 1, plan: 1, creator: 1, template: 1, fridge: 2, reelcut: 1 },
  pro: { food_photo: 25, food_text: 40, label: 20, watch: 20, tips: 5, plan: 5, creator: 1, template: 1, fridge: 15, reelcut: 8 },
  ultimate: { food_photo: 40, food_text: 60, label: 30, watch: 30, tips: 10, plan: 10, creator: 15, template: 10, fridge: 25, reelcut: 20 },
};
const LANG = { de: 'German', en: 'English', tr: 'Turkish' };

const TEMPLATE_FORMAT = `{"name":"short catchy template name, max 5 words","summary":"one sentence: what makes this video work","hook":"how the first 2 seconds grab attention","cuts":0,"pace":"slow|medium|fast","shots":[{"shot":"what is filmed","angle":"camera position and framing","motion":"camera or subject movement, speed (slow motion, time-lapse)","text":"on-screen text style or \\"\\""}],"text":"how on-screen text looks and where it sits","mood":"light, colour, atmosphere","music":"likely mood and tempo in BPM","why":["what to copy, short"]}`;

// The creator prompt can follow a template: its structure, not its content.
function templateRules(b) {
  const lib = Array.isArray(b.library) ? b.library.slice(0, 30) : [];
  if (b.template && typeof b.template === 'object') return `\nFollow this video template closely: same kind of hook, about the same number of cuts and pace, the same camera angles and movements, the same text style and mood. Fill it with this person's workout. Template: ${JSON.stringify(b.template).slice(0, 3000)}\nAlso answer "template":"${String(b.template.name || '').slice(0, 60).replace(/"/g, "'")}".`;
  if (lib.length) return `\nPick the one template from this library that fits this person's workout, goal and style best, and follow its hook, cuts, pace, angles, text style and mood. Answer its id in "template". Library: ${JSON.stringify(lib).slice(0, 15000)}`;
  return '';
}

const FOOD_FORMAT = `Answer only with JSON:
{"name":"short meal name","items":[{"name":"…","grams":0}],"kcal":0,"protein":0,"carbs":0,"fat":0,"confidence":"high|medium|low","hint":"one short sentence, e.g. what you assumed about oil or portion"}
Estimate realistic restaurant or home portions; include cooking oil and sauces. If there is no food or drink, answer {"name":""}.`;

// The photo as Claude expects it; the type is read from the file's first bytes, so a PNG or WebP is never sent as JPEG.
function imageSource(img) {
  const data = String(img || '').replace(/^data:image\/[\w+.-]+;base64,/, '');
  const media_type = data.startsWith('iVBOR') ? 'image/png' : data.startsWith('UklGR') ? 'image/webp' : data.startsWith('R0lGOD') ? 'image/gif' : 'image/jpeg';
  return { type: 'base64', media_type, data };
}

function prompt(task, b) {
  const lang = LANG[b.lang] || 'German';
  if (task === 'food_photo') return [
    { type: 'image', source: imageSource(b.image) },
    { type: 'text', text: `Estimate the nutrition of the meal in this photo. Write name, item names and hint in ${lang}.\n${FOOD_FORMAT}` },
  ];
  // A packaged product the barcode lookup did not know: read its nutrition table so it can be saved for everyone.
  if (task === 'label') return [
    { type: 'image', source: imageSource(b.image) },
    { type: 'text', text: `This photo shows the nutrition table of a packaged food or drink, maybe with the front of the pack. Read the values per 100 g (or per 100 ml for drinks). If only kJ is given, convert to kcal (divide by 4.184). Read the serving or package size in grams or ml if printed. Name and brand as printed on the pack; if not visible, give a short plain name of the product type in ${lang} and an empty brand.
Answer only with JSON: {"name":"…","brand":"…","kcal100":0,"protein100":0,"serving":0}
If no nutrition table can be read, answer {"name":""}.` },
  ];
  // A workout summary on a sports watch or its phone app (Apple Watch, Garmin, Samsung, Fitbit, Polar, Huawei, Whoop …): log it without typing.
  if (task === 'watch') return [
    { type: 'image', source: imageSource(b.image) },
    { type: 'text', text: `This is a photo of a sports watch, of a treadmill or other gym machine display, or a screenshot of a fitness app showing a workout (e.g. Apple Watch / Apple Fitness, Garmin Connect, Samsung Health, Fitbit, Polar, Huawei Health, Whoop, Strava). Read the workout.
- type: run (also treadmill, trail), bike (also indoor cycling, spinning), walk (also hiking), swim, gym (strength, functional strength, weightlifting, core), hiit (intervals, crossfit, bootcamp, kickboxing) or other (yoga, football, tennis, dance, rowing, elliptical, stair stepper and everything else).
- name: the workout name as shown, translated to ${lang}, max 30 characters.
- min: total workout time in minutes (round; "0:52:13" = 52, "1:05:40" = 66).
- km: distance in km (miles x 1.609; swimming metres / 1000); 0 if not shown.
- kcal: ACTIVE calories ("Active Kilocalories", "Aktive Kalorien", "Aktif kalori", "Move"). Only if just total calories are shown, use those and set total true. Convert kJ to kcal (divide by 4.184).
- hr: average heart rate in bpm; 0 if not shown.
- date: the workout date as YYYY-MM-DD if a date is visible (today is ${String(b.today || '').slice(0, 10)}; words like "Today", "Yesterday", "Heute", "Gestern", "Bugün", "Dün" or a weekday count from there), else "".
- start: start time HH:MM if visible, else "".
Answer only with JSON: {"type":"…","name":"…","min":0,"km":0,"kcal":0,"total":false,"hr":0,"date":"","start":"","confidence":"high|medium|low"}
Never guess numbers that are not shown, use 0. If no workout can be read, answer {"type":""}.` },
  ];
  // A photo of the fridge or pantry: 3 meals that can be cooked from what is in it, sized to how hungry the person is.
  if (task === 'fridge') {
    const kcal = Math.min(1500, Math.max(200, Math.round(Number(b.kcal) || 600)));
    const goal = { lose: 'losing fat', muscle: 'building muscle', fit: 'staying fit' }[b.goal] || 'eating well';
    return [
      { type: 'image', source: imageSource(b.image) },
      { type: 'text', text: `This photo shows the inside of a fridge, a pantry or food on a counter. List the foods you can clearly see, then suggest 3 different meals that can be cooked mainly from them. The person's goal is ${goal}; each meal should have about ${kcal} kcal for one serving (stay within 15 %) and as much protein as the foods allow. Only use what is visible plus basics everyone has (salt, pepper, spices, oil, water); put anything else in "extra" and keep it to at most 2 items. Simple home cooking, max 30 minutes, at most 6 short steps. Count cooking oil in the calories. Write everything in ${lang}.
Answer only with JSON: {"seen":["…"],"recipes":[{"name":"short name","mins":0,"kcal":0,"protein":0,"carbs":0,"fat":0,"uses":[{"name":"…","g":0}],"extra":["…"],"steps":["…"]}]}
If you cannot see any food, answer {"seen":[],"recipes":[]}.` },
    ];
  }
  if (task === 'food_text') return `Estimate the nutrition of this meal: "${String(b.text || '').slice(0, 500)}". Write name, item names and hint in ${lang}.\n${FOOD_FORMAT}`;
  if (task === 'tips') return `You are an experienced coach and lifelong athlete who has trained hundreds of people in the gym, at home and on the road. Review this person's last week and give 3 concrete tips for next week, the way a good personal coach talks to their athlete: direct, warm, specific, from experience. Never mention AI or that you are a model.
Rules: informal "you" (in Turkish "sen", in German "du"), written in ${lang}. Each tip has a title (max 6 words) and a text (1 to 2 sentences) with concrete numbers from the data (e.g. add 2.5 kg, the next exercise step, protein in grams). If every set of an exercise reached the top of its rep range, progress it. No medical advice.
Answer only with JSON: {"tips":[{"title":"…","text":"…"}]}
Data: ${JSON.stringify({ goal: b.goal, style: b.style, days: b.days, budget: b.budget, protein: b.protein, exercises: b.exercises, week: b.week, weights: b.weights }).slice(0, 12000)}`;
  if (task === 'creator') return `You are a fitness content creator and video editor who grows gym accounts on TikTok and Instagram Reels. Plan a ${Number(b.seconds) || 30}-second vertical video (9:16) about this person's workout today, style: ${String(b.style || 'motivation').slice(0, 40)}, for ${String(b.platform || 'TikTok and Reels').slice(0, 40)}.
Rules: written in ${lang}, informal "you". A hook that stops the scroll in the first 2 seconds. 5 to 8 shots with timing; each shot says exactly what to film and from which angle (phone on the floor, side view, close-up of hands on the bar, mirror …), one B-roll idea (chalk, lacing shoes, plates clinking, sweat, walking into the gym, slow motion), and short on-screen text or "". Cuts on the beat. Shoot only what one person with a phone can film alone. No medical claims, no body shaming.
Answer only with JSON: {"title":"…","hook":"…","shots":[{"time":"0-2s","shot":"…","broll":"…","text":"…"}],"caption":"…","hashtags":["…"],"music":"mood and tempo in BPM","tips":["editing tip"],"template":""}
Data: ${JSON.stringify({ goal: b.goal, place: b.place, workout: b.workout, day: b.day, name: b.name }).slice(0, 4000)}${templateRules(b)}`;
  if (task === 'template') {
    const frames = (Array.isArray(b.frames) ? b.frames : []).slice(0, 12).map(f => String(f || '').replace(/^data:image\/\w+;base64,/, '')).filter(Boolean);
    if (!frames.length) return null;
    return [
      ...frames.map(data => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } })),
      { type: 'text', text: `These are ${frames.length} frames, in order, from a ${Math.round(Number(b.seconds) || 0) || 'short'}-second gym or fitness video. You are a video editor who grows fitness accounts on TikTok and Reels. Work out the recipe behind this video so someone else can film their own version with a phone: hook, number of cuts, pace, shots with camera angle and movement, on-screen text, light and mood, likely music. Describe the structure and style, not the person; never name or describe who they are. Write in ${lang}.
Answer only with JSON:
${TEMPLATE_FORMAT}
If the frames show no workout or sport video at all, answer {"name":""}.` },
    ];
  }
  if (task === 'reelcut') {
    // The reel director: looks at a few frames of each clip and plans the cut the person describes.
    const clips = (Array.isArray(b.clips) ? b.clips : []).slice(0, 12);
    const parts = [];
    clips.forEach((c, i) => {
      const th = (Array.isArray(c?.thumbs) ? c.thumbs : []).slice(0, 2).map(f => String(f || '').replace(/^data:image\/\w+;base64,/, '')).filter(Boolean);
      parts.push({ type: 'text', text: `Clip ${i}: ${c?.video ? `video, ${Number(c.seconds || 0).toFixed(1)} s, movement over time (0 calm .. 1 lots): ${JSON.stringify((c.motion || []).slice(0, 24))}` : 'photo'}` });
      th.forEach(data => parts.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } }));
    });
    if (!parts.length) return null;
    parts.push({ type: 'text', text: `You are the video editor of a fitness app. You cut short vertical reels (9:16) from the person's own clips, on the beat of the app's music.
The person wants: "${String(b.prompt || '').slice(0, 600)}"
Templates you can use (each slot has a length in beats and the kind of shot that fits; lines are on-screen texts tied to slots): ${JSON.stringify(b.templates || []).slice(0, 9000)}
Music tracks: ${JSON.stringify(b.tracks || []).slice(0, 1500)}
Pick the one template and track that fit the wish best (stay with "${String(b.template || '').slice(0, 20)}" unless the wish clearly needs another). Then fill EVERY slot of that template in order: which clip (by number) and where in it to start (seconds; leave room for the slot's length; slow-motion slots use half the time). Follow the person's wish about order and content; otherwise put the strongest moments on hero slots, steady shots under text, and do not show the same clip twice in a row. Write the template's on-screen texts in ${lang}, short and punchy, words to highlight between *stars*. Never describe or judge people's bodies. Also write a caption with 3 to 5 hashtags.
Answer only with JSON: {"template":"id","track":"id","slots":[{"clip":0,"start":0}],"texts":{"lineId":"text"},"caption":"…","note":"one short sentence in ${lang} about what you did"}` });
    return parts;
  }
  if (task === 'plan') return `You are a coach. Adjust this training plan for the person. Keep the same JSON shape and only use exercise ids from the given catalog. Write notes in ${lang}.
Answer only with JSON of the plan.
Data: ${JSON.stringify(b.data || {}).slice(0, 12000)}`;
  return null;
}

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

async function overLimit(task, req, context, user, tier) {
  try {
    const who = user || context?.ip || req.headers.get('x-nf-client-connection-ip') || 'unknown';
    const day = new Date().toISOString().slice(0, 10);
    const store = getStore('ai-limits');
    // Only a one-way hash of the account or IP is kept, per day.
    const key = `${day}/${task}/${createHash('sha256').update(`${day}:${who}`).digest('hex').slice(0, 32)}`;
    const n = Number((await store.get(key)) || 0);
    if (n >= LIMITS[tier][task]) return true;
    await store.set(key, String(n + 1));
  } catch {
    // If counting fails, serve the request rather than block people.
  }
  return false;
}

// Opening /.netlify/functions/ai?check=1 in a browser shows whether the AI is set up: key present, model, and Claude's answer to a 1-word test.
async function check() {
  const out = { key: !!KEY(), keyStart: KEY().slice(0, 7), keyLength: KEY().length, model: MODEL, netlifyGateway: !!process.env.ANTHROPIC_BASE_URL, via: API().includes('api.anthropic.com') ? 'anthropic' : 'netlify-gateway' };
  if (!out.key) return json(200, { ...out, ok: false, reason: 'ANTHROPIC_API_KEY fehlt in Netlify' });
  try {
    const r = await fetch(API(), {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': KEY(), 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: MODEL, max_tokens: 5, messages: [{ role: 'user', content: 'Say ok' }] }),
    });
    const body = await r.json().catch(() => ({}));
    const hint = r.ok ? 'Alles gut: die KI antwortet.' : r.status === 401 ? 'Schlüssel ungültig: in Netlify ANTHROPIC_API_KEY neu eintragen und neu deployen.' : /credit|billing/i.test(JSON.stringify(body)) ? 'Kein Guthaben: in der Anthropic-Konsole aufladen.' : 'Siehe error.';
    return json(200, { ...out, ok: r.ok, status: r.status, hint, error: r.ok ? undefined : body?.error });
  } catch (e) {
    return json(200, { ...out, ok: false, reason: `network: ${String(e).slice(0, 200)}` });
  }
}

export default async (req, context) => {
  try { return await handle(req, context); }
  catch (e) { console.error(`ai crashed: ${String(e?.stack || e).slice(0, 800)}`); return json(500, { error: 'failed' }); }
};

async function handle(req, context) {
  if (req.method === 'GET' && new URL(req.url).searchParams.has('check')) return check();
  if (req.method !== 'POST') return json(405, { error: 'method' });
  if (!process.env.ANTHROPIC_API_KEY) return json(503, { error: 'unavailable', reason: 'no_key' });
  let b;
  try { b = await req.json(); } catch { return json(400, { error: 'bad_json' }); }
  const task = b?.task;
  if (!(task in LIMITS.free)) return json(400, { error: 'task' });
  if ((task === 'food_photo' || task === 'label' || task === 'watch' || task === 'fridge') && String(b.image || '').length > 2_500_000) return json(413, { error: 'too_large' });
  if ((task === 'template' || task === 'reelcut') && JSON.stringify(b.frames || b.clips || []).length > 4_500_000) return json(413, { error: 'too_large' });
  const content = prompt(task, b);
  if (!content) return json(400, { error: 'task' });
  const user = await userFrom(req);
  const tier = await tierOf(user);
  // Over the limit: point to the plan that lifts it (the creator studio is an Ultimate feature), else wait for tomorrow.
  const upgrade = tier === 'free' || (tier === 'pro' && (task === 'creator' || task === 'template'));
  if (await overLimit(task, req, context, user, tier)) return json(upgrade ? 402 : 429, { error: upgrade ? 'upgrade' : 'limit', tier });

  let res;
  try {
    res = await fetch(API(), {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': KEY(), 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: MODEL, max_tokens: task === 'plan' ? 4000 : task === 'creator' || task === 'template' || task === 'fridge' || task === 'reelcut' ? 2000 : 1200, messages: [{ role: 'user', content }] }),
    });
  } catch {
    return json(503, { error: 'unavailable', reason: 'network' });
  }
  if (!res.ok) {
    // Logged for the Netlify function log (never the key): shows e.g. a wrong key, no credit left or a bad request.
    let detail = ''; try { const e = await res.json(); detail = `${e?.error?.type || ''}: ${e?.error?.message || ''}`; } catch {}
    console.error(`anthropic ${res.status} task=${task} model=${MODEL} ${detail}`.slice(0, 500));
    // Overloaded, no credit, wrong or missing key: the service is not usable right now, not the person's photo.
    // The reason (never the key) shows in the browser's network tab, so a broken setup can be told apart from a busy service.
    const reason = /credit|billing/i.test(detail) ? 'no_credit' : res.status === 401 || res.status === 403 ? 'bad_key' : res.status === 429 ? 'rate_limited' : res.status >= 500 ? 'anthropic_down' : '';
    if (reason) return json(503, { error: 'unavailable', reason, status: res.status });
    return json(502, { error: 'failed' });
  }
  const out = await res.json();
  const text = (out.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) { console.error(`anthropic no json task=${task} stop=${out.stop_reason}`); return json(502, { error: 'failed' }); }
  try { return json(200, JSON.parse(m[0])); } catch { return json(502, { error: 'failed' }); }
}
