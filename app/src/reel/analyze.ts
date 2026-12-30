// ODDO looks at each clip before cutting: a few small frames over its length tell how much moves
// (reps, a jump, a walk through the gym), how bright and how sharp it is. Runs in the browser / web view.
import { loadImage, loadVideo, seek } from './engine';
import type { ClipInfo, ClipSample, ReelMedia } from './types';

const SW = 48, SH = 86;

function stats(ctx: CanvasRenderingContext2D, prev: Float32Array | null) {
  const d = ctx.getImageData(0, 0, SW, SH).data;
  const g = new Float32Array(SW * SH);
  let light = 0;
  for (let i = 0; i < g.length; i++) { g[i] = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) / 255; light += g[i]; }
  light /= g.length;
  let sharp = 0;
  for (let y = 0; y < SH; y++) for (let x = 1; x < SW; x++) sharp += Math.abs(g[y * SW + x] - g[y * SW + x - 1]);
  sharp /= SW * SH;
  let motion = 0;
  if (prev) { for (let i = 0; i < g.length; i++) motion += Math.abs(g[i] - prev[i]); motion /= g.length; }
  return { g, light, sharp, motion };
}

function drawCover(ctx: CanvasRenderingContext2D, el: CanvasImageSource, w: number, h: number, W: number, H: number) {
  const k = Math.max(W / w, H / h);
  ctx.drawImage(el, (W - w * k) / 2, (H - h * k) / 2, w * k, h * k);
}

function thumb(el: CanvasImageSource, w: number, h: number, size = 180) {
  const c = document.createElement('canvas');
  c.width = size; c.height = Math.round((size * 16) / 9);
  const x = c.getContext('2d')!;
  drawCover(x, el, w, h, c.width, c.height);
  try { return c.toDataURL('image/jpeg', 0.7); } catch { return undefined; }
}

export async function analyzeClip(m: ReelMedia, onStep?: () => void): Promise<ClipInfo> {
  const c = document.createElement('canvas');
  c.width = SW; c.height = SH;
  const ctx = c.getContext('2d', { willReadFrequently: true } as any) as CanvasRenderingContext2D;
  if (m.kind === 'image') {
    const s = await loadImage(m.uri);
    if (!s.w) return { seconds: 0, video: false, samples: [{ t: 0, motion: 0, light: 0, sharp: 0 }] };
    drawCover(ctx, s.el, s.w, s.h, SW, SH);
    const st = stats(ctx, null);
    return { seconds: 0, video: false, samples: [{ t: 0, motion: 0, light: st.light, sharp: st.sharp }], thumb: thumb(s.el, s.w, s.h), thumbs: [thumb(s.el, s.w, s.h, 256)!].filter(Boolean) };
  }
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;overflow:hidden;opacity:0;pointer-events:none';
  document.body.appendChild(host);
  try {
    const s = await loadVideo(m.uri, host, 0);
    const v = s.el as HTMLVideoElement;
    const len = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : m.seconds || 0;
    if (!s.video || !len) return { seconds: len, video: s.video, samples: [{ t: 0, motion: 0.05, light: 0.4, sharp: 0.05 }] };
    // About 3 looks per second, at most 24, each paired with one a moment later to measure movement.
    const n = Math.max(4, Math.min(24, Math.round(len * 3)));
    const samples: ClipSample[] = [];
    const thumbs: string[] = [];
    let first: string | undefined;
    for (let i = 0; i < n; i++) {
      const t = Math.min(len - 0.12, (len * (i + 0.5)) / n);
      await seek(v, t);
      drawCover(ctx, v, s.w, s.h, SW, SH);
      const a = stats(ctx, null);
      await seek(v, Math.min(len - 0.02, t + 0.1));
      drawCover(ctx, v, s.w, s.h, SW, SH);
      const b = stats(ctx, a.g);
      samples.push({ t, motion: b.motion, light: a.light, sharp: a.sharp });
      if (i === Math.floor(n / 2)) first = thumb(v, s.w, s.h);
      if (i === Math.floor(n * 0.15) || i === Math.floor(n * 0.5) || i === Math.floor(n * 0.85)) { const x = thumb(v, s.w, s.h, 256); if (x) thumbs.push(x); }
      onStep?.();
    }
    return { seconds: len, video: true, samples, thumb: first, thumbs };
  } finally {
    host.querySelectorAll('video').forEach(x => { x.removeAttribute('src'); x.load(); });
    host.remove();
  }
}

export async function analyzeAll(media: ReelMedia[], onProgress?: (p: number) => void) {
  const out: ClipInfo[] = [];
  for (let i = 0; i < media.length; i++) {
    out.push(await analyzeClip(media[i], () => onProgress?.((i + 0.5) / media.length)));
    onProgress?.((i + 1) / media.length);
  }
  return out;
}
