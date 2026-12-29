export type Run = { s: string; hi: boolean };
export type Word = Run[];
export function words(text: string): Word[] {
  const out: Word[] = [];
  let cur: Word = [];
  text.split('*').forEach((part, i) => {
    const hi = i % 2 === 1;
    const bits = part.split(/(\s+)/);
    for (const b of bits) {
      if (!b) continue;
      if (/^\s+$/.test(b)) { if (cur.length) out.push(cur); cur = []; continue; }
      cur.push({ s: b, hi });
    }
  });
  if (cur.length) out.push(cur);
  return out;
}
