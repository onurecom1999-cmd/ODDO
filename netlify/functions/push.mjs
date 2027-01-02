// Every two minutes: phone push for respect, comments, new followers and messages, like Strava's kudos.
// Env (Netlify only): SUPABASE_SERVICE_ROLE_KEY. Without it this does nothing.
// Sends through Expo's push service; Android also needs the FCM key uploaded to Expo once (see LIESMICH in the PR).
import { SB_URL } from '../lib/supabase.mjs';

export const config = { schedule: '*/2 * * * *' };

const T = {
  de: {
    and: 'und',
    like: (a, n) => ({ title: n ? `💪 ${a} und ${n} weitere` : `💪 ${a}`, body: 'geben dir Respekt für dein Training.' }),
    like1: a => ({ title: `💪 ${a}`, body: 'gibt dir Respekt für dein Training.' }),
    comment: (a, b) => ({ title: `💬 ${a}`, body: b || 'hat kommentiert.' }),
    follow: a => ({ title: `${a} folgt dir jetzt`, body: 'Folg zurück, dann seht ihr gegenseitig eure Trainings.' }),
    dm: (a, b) => ({ title: a, body: b }),
  },
  en: {
    and: 'and',
    like: (a, n) => ({ title: n ? `💪 ${a} and ${n} others` : `💪 ${a}`, body: 'gave you respect for your workout.' }),
    like1: a => ({ title: `💪 ${a}`, body: 'gave you respect for your workout.' }),
    comment: (a, b) => ({ title: `💬 ${a}`, body: b || 'commented.' }),
    follow: a => ({ title: `${a} follows you now`, body: 'Follow back to see each other\'s workouts.' }),
    dm: (a, b) => ({ title: a, body: b }),
  },
  tr: {
    and: 've',
    like: (a, n) => ({ title: n ? `💪 ${a} ve ${n} kişi daha` : `💪 ${a}`, body: 'antrenmanın için sana saygı gösterdi.' }),
    like1: a => ({ title: `💪 ${a}`, body: 'antrenmanın için sana saygı gösterdi.' }),
    comment: (a, b) => ({ title: `💬 ${a}`, body: b || 'yorum yaptı.' }),
    follow: a => ({ title: `${a} seni takip ediyor`, body: 'Geri takip et, antrenmanlarınızı birbirinizde görün.' }),
    dm: (a, b) => ({ title: a, body: b }),
  },
};

// Respect for one person in one run is bundled: "Lena and 2 others".
export function messages(rows) {
  const out = [], likes = new Map();
  for (const r of rows) {
    if (!r.tokens?.length) continue;
    const t = T[r.lang] || T.de;
    if (r.kind === 'like') {
      const x = likes.get(r.receiver) || { r, t, names: [] };
      if (!x.names.includes(r.actor)) x.names.push(r.actor);
      likes.set(r.receiver, x);
      continue;
    }
    const m = r.kind === 'comment' ? t.comment(r.actor, r.body) : r.kind === 'follow' ? t.follow(r.actor) : t.dm(r.actor, r.body);
    out.push({ tokens: r.tokens, ...m, data: { kind: r.kind } });
  }
  for (const { r, t, names } of likes.values()) {
    const last = names[names.length - 1];
    const m = names.length > 2 ? t.like(last, names.length - 1) : names.length === 2 ? t.like(`${last} ${t.and} ${names[0]}`, 0) : t.like1(last);
    out.push({ tokens: r.tokens, ...m, data: { kind: 'like' } });
  }
  return out;
}

const svc = () => process.env.SUPABASE_SERVICE_ROLE_KEY;
const rest = (path, init = {}) => fetch(`${SB_URL}/rest/v1/${path}`, {
  ...init, headers: { apikey: svc(), authorization: `Bearer ${svc()}`, 'content-type': 'application/json', ...(init.headers || {}) },
});

export default async () => {
  if (!svc()) return new Response('not configured');
  const until = new Date().toISOString();
  const [state] = await (await rest('push_state?id=eq.1&select=last')).json().catch(() => []);
  // First run or a long pause: never send a flood of old news.
  const floor = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  const since = state?.last && state.last > floor ? state.last : floor;
  const res = await rest('rpc/push_queue', { method: 'POST', body: JSON.stringify({ p_since: since, p_until: until }) });
  if (!res.ok) return new Response(`queue ${res.status} ${await res.text()}`, { status: 500 });
  const list = messages(await res.json());
  const push = list.flatMap(m => m.tokens.map(to => ({ to, title: m.title, body: m.body, data: m.data, sound: 'default', channelId: 'social' })));
  const dead = [];
  for (let i = 0; i < push.length; i += 100) {
    const batch = push.slice(i, i + 100);
    const r = await fetch('https://exp.host/--/api/v2/push/send', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(batch) });
    const j = await r.json().catch(() => ({}));
    (j.data || []).forEach((x, k) => { if (x?.details?.error === 'DeviceNotRegistered') dead.push(batch[k].to); });
  }
  for (const tk of dead) await rest(`push_tokens?token=eq.${encodeURIComponent(tk)}`, { method: 'DELETE' });
  await rest('push_state?id=eq.1', { method: 'PATCH', body: JSON.stringify({ last: until }) });
  return new Response(`sent ${push.length}`);
};
