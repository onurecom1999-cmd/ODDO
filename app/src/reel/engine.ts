// The reel cutter. Runs in a browser: the web app itself, or the phone app's hidden web view.
// Plays the person's clips in order, draws each frame onto a 9:16 canvas with zoom, flashes and text,
// and encodes the canvas into an MP4 (WebCodecs + mp4-muxer), or records it (MediaRecorder) where that is missing.
// The clips never leave the device. No sound is added: people pick a trending sound in Instagram or TikTok.
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import type { ReelMedia, ReelSeg, ReelSpec, ReelText } from './types';
import { Run, Word, words } from './words';

export const END_SECONDS = 2.4;
const LIME = '#d4ff3a', INK = '#0b0b0a', WHITE = '#f4f4ef';
export const FONT_DISPLAY = 'Anton_400Regular', FONT_HEAVY = 'Inter_800ExtraBold';

type Src = { el: HTMLVideoElement | HTMLImageElement; w: number; h: number; video: boolean };
type Sink = { realtime: boolean; add: (t: number) => Promise<void>; finish: () => Promise<{ blob: Blob; mime: string; ext: 'mp4' | 'webm' }> };

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

async function load(m: ReelMedia, host: HTMLElement): Promise<Src> {
  if (m.kind === 'image') {
    const img = new Image();
    img.decoding = 'async';
    img.src = m.uri;
    await img.decode().catch(() => (img.complete ? undefined : new Promise(ok => { img.onload = ok; img.onerror = ok; setTimeout(ok, 8000); })));
    // A photo the browser cannot read (HEIC outside Safari) stays dark instead of stopping the whole reel.
    return { el: img, w: img.naturalWidth || 0, h: img.naturalHeight || 0, video: false };
  }
  const v = document.createElement('video');
  v.muted = true; v.defaultMuted = true; v.playsInline = true; v.preload = 'auto';
  v.setAttribute('playsinline', ''); v.setAttribute('muted', '');
  v.style.cssText = 'position:absolute;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none';
  host.appendChild(v);
  v.src = m.uri;
  v.load();
  // iPhone Safari loads only metadata until a video plays: a short muted play brings the first picture.
  const ok = await new Promise<boolean>(done => {
    const timer = setTimeout(() => done(v.readyState >= 1), 20000);
    const fin = (r: boolean) => { clearTimeout(timer); done(r); };
    v.onloadeddata = () => fin(true);
    v.onloadedmetadata = () => { if (v.readyState < 2) v.play().then(() => v.pause()).catch(() => {}); };
    v.onerror = () => fin(false);
  });
  if (!ok) return { el: v, w: 0, h: 0, video: false };
  return { el: v, w: v.videoWidth, h: v.videoHeight, video: true };
}

const seek = (v: HTMLVideoElement, t: number) => new Promise<void>(ok => {
  if (Math.abs(v.currentTime - t) < 0.02) return ok();
  const done = () => { v.removeEventListener('seeked', done); clearTimeout(timer); ok(); };
  const timer = setTimeout(done, 4000);
  v.addEventListener('seeked', done);
  v.currentTime = t;
});

async function makeSink(canvas: HTMLCanvasElement, fps: number): Promise<Sink> {
  const W = canvas.width, H = canvas.height;
  if (typeof (globalThis as any).VideoEncoder === 'function' && typeof (globalThis as any).VideoFrame === 'function') {
    const tries: [string, 'avc' | 'vp9'][] = [['avc1.640028', 'avc'], ['avc1.4d0028', 'avc'], ['avc1.42e028', 'avc'], ['vp09.00.31.08', 'vp9']];
    for (const [codec, kind] of tries) {
      const cfg: VideoEncoderConfig = { codec, width: W, height: H, bitrate: 6_000_000, framerate: fps, ...(kind === 'avc' ? { avc: { format: 'avc' } } : {}) } as VideoEncoderConfig;
      const ok = await VideoEncoder.isConfigSupported(cfg).then(r => !!r.supported).catch(() => false);
      if (!ok) continue;
      const target = new ArrayBufferTarget();
      const muxer = new Muxer({ target, video: { codec: kind, width: W, height: H, frameRate: fps }, fastStart: 'in-memory', firstTimestampBehavior: 'offset' });
      let failed: unknown = null;
      const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: e => { failed = e; } });
      enc.configure(cfg);
      let n = 0, last = -1;
      return {
        realtime: false,
        add: async (t: number) => {
          if (failed) throw failed;
          const us = Math.round(t * 1e6);
          if (us <= last) return;
          last = us;
          const frame = new VideoFrame(canvas, { timestamp: us, duration: Math.round(1e6 / fps) });
          enc.encode(frame, { keyFrame: n++ % (fps * 2) === 0 });
          frame.close();
          while (enc.encodeQueueSize > 6) await wait(4);
        },
        finish: async () => {
          await enc.flush();
          enc.close();
          if (failed) throw failed;
          muxer.finalize();
          return { blob: new Blob([target.buffer], { type: 'video/mp4' }), mime: 'video/mp4', ext: 'mp4' };
        },
      };
    }
  }
  // Older browsers: record the canvas in real time.
  if (typeof MediaRecorder === 'undefined' || !canvas.captureStream) throw new Error('no-encoder');
  const types = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  const mime = types.find(x => MediaRecorder.isTypeSupported(x)) || '';
  const stream = canvas.captureStream(fps);
  const rec = new MediaRecorder(stream, { mimeType: mime || undefined, videoBitsPerSecond: 6_000_000 });
  const parts: Blob[] = [];
  rec.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
  rec.start(500);
  return {
    realtime: true,
    add: async () => {},
    finish: () => new Promise(ok => {
      rec.onstop = () => {
        stream.getTracks().forEach(x => x.stop());
        const type = rec.mimeType || mime || 'video/webm';
        ok({ blob: new Blob(parts, { type }), mime: type, ext: type.includes('mp4') ? 'mp4' : 'webm' });
      };
      rec.stop();
    }),
  };
}

// ---------- drawing ----------

function cover(ctx: CanvasRenderingContext2D, s: Src, W: number, H: number, zoom: number) {
  if (!s.w || !s.h) return;
  const k = Math.max(W / s.w, H / s.h) * zoom;
  const w = s.w * k, h = s.h * k;
  ctx.drawImage(s.el, (W - w) / 2, (H - h) / 2, w, h);
}

function zoomFor(seg: ReelSeg, local: number) {
  const p = Math.min(1, local / Math.max(0.1, seg.dur));
  if (seg.fx === 'zoomin') return 1 + 0.09 * p;
  if (seg.fx === 'zoomout') return 1.09 - 0.09 * p;
  if (seg.fx === 'punch') { const q = Math.max(0, 1 - local / 0.22); return 1.04 + 0.16 * q * q; }
  return 1;
}

// Words in *stars* are green. A word is one or more pieces ("*day one*." = "one" green + "." white).
const wordText = (w: Word) => w.map(x => x.s).join('');
const lineText = (l: Word[]) => l.map(wordText).join(' ');

function layout(ctx: CanvasRenderingContext2D, text: string, maxW: number): Word[][] {
  const lines: Word[][] = [];
  let line: Word[] = [];
  for (const w of words(text)) {
    const tryLine = [...line, w];
    if (line.length && ctx.measureText(lineText(tryLine)).width > maxW) { lines.push(line); line = [w]; } else line = tryLine;
  }
  if (line.length) lines.push(line);
  return lines;
}

function fitFont(ctx: CanvasRenderingContext2D, text: string, family: string, size: number, maxW: number, maxLines: number) {
  let s = size;
  for (; s > 24; s -= 4) {
    ctx.font = `${s}px "${family}"`;
    const lines = layout(ctx, text, maxW);
    if (lines.length <= maxLines && lines.every(l => ctx.measureText(lineText(l)).width <= maxW)) return { s, lines };
  }
  ctx.font = `${s}px "${family}"`;
  return { s, lines: layout(ctx, text, maxW) };
}

function drawRuns(ctx: CanvasRenderingContext2D, lines: Word[][], cx: number, y: number, lh: number, stroke: number, base: string) {
  lines.forEach((l, i) => {
    let x = cx - ctx.measureText(lineText(l)).width / 2;
    const yy = y + i * lh;
    const pieces: Run[] = l.flatMap((w, j) => (j < l.length - 1 ? [...w.slice(0, -1), { ...w[w.length - 1], s: w[w.length - 1].s + ' ' }] : w));
    for (const piece of pieces) {
      if (stroke) { ctx.lineWidth = stroke; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.strokeText(piece.s, x, yy); }
      ctx.fillStyle = piece.hi ? LIME : base;
      ctx.fillText(piece.s, x, yy);
      x += ctx.measureText(piece.s).width;
    }
  });
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function drawText(ctx: CanvasRenderingContext2D, tx: ReelText, t: number, W: number, H: number) {
  const local = t - tx.from;
  const inP = Math.min(1, local / 0.18);
  const ease = 1 - Math.pow(1 - inP, 3);
  const text = tx.style === 'counter' || tx.style === 'hook' || tx.style === 'big' || tx.style === 'cta' ? tx.text.toUpperCase() : tx.text;
  ctx.save();
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = Math.min(1, inP * 1.6);
  const u = W / 720;
  if (tx.style === 'tag') {
    ctx.font = `${Math.round(40 * u)}px "${FONT_HEAVY}"`;
    const lines = layout(ctx, text.replace(/\*/g, ''), W - 140 * u).slice(0, 3);
    const lh = 52 * u, padX = 24 * u, padY = 16 * u;
    const y0 = H * 0.66 - (lines.length - 1) * lh;
    const dx = (1 - ease) * -60 * u;
    lines.forEach((l, i) => {
      const s = lineText(l);
      const w = ctx.measureText(s).width;
      const y = y0 + i * (lh + 10 * u);
      ctx.fillStyle = LIME;
      roundRect(ctx, 48 * u + dx, y - lh + padY / 2, w + padX * 2, lh + padY, 12 * u);
      ctx.fill();
      ctx.fillStyle = INK;
      ctx.fillText(s, 48 * u + padX + dx, y + 2 * u);
    });
  } else if (tx.style === 'cta') {
    const { s, lines } = fitFont(ctx, text, FONT_DISPLAY, Math.round(70 * u), W - 180 * u, 2);
    const lh = s * 1.08;
    const boxH = lines.length * lh + 44 * u;
    const boxW = Math.max(...lines.map(l => ctx.measureText(lineText(l)).width)) + 80 * u;
    const cy = H * 0.6;
    const sc = 0.8 + 0.2 * ease;
    ctx.translate(W / 2, cy); ctx.scale(sc, sc); ctx.translate(-W / 2, -cy);
    ctx.fillStyle = LIME;
    roundRect(ctx, (W - boxW) / 2, cy - boxH / 2, boxW, boxH, 22 * u);
    ctx.fill();
    ctx.fillStyle = INK;
    lines.forEach((l, i) => {
      const str = lineText(l);
      ctx.fillText(str, (W - ctx.measureText(str).width) / 2, cy - boxH / 2 + 22 * u + lh * (i + 1) - s * 0.16);
    });
  } else {
    const conf = tx.style === 'counter' ? { size: 190, y: 0.4, lines: 1 } : tx.style === 'big' ? { size: 118, y: 0.44, lines: 3 } : { size: 82, y: 0.25, lines: 4 };
    const { s, lines } = fitFont(ctx, text, FONT_DISPLAY, Math.round(conf.size * u), W - 110 * u, conf.lines);
    const lh = s * 1.06;
    const cy = H * conf.y;
    const sc = 1.22 - 0.22 * ease;
    ctx.translate(W / 2, cy); ctx.scale(sc, sc); ctx.translate(-W / 2, -cy);
    ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 24 * u;
    const top = cy - ((lines.length - 1) * lh) / 2 + s * 0.35;
    drawRuns(ctx, lines, W / 2, top, lh, Math.round(9 * u), tx.style === 'counter' ? LIME : WHITE);
  }
  ctx.restore();
}

function drawMark(ctx: CanvasRenderingContext2D, W: number, H: number) {
  const u = W / 720;
  ctx.save();
  ctx.globalAlpha = 0.78;
  ctx.font = `${Math.round(30 * u)}px "${FONT_DISPLAY}"`;
  ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 8 * u;
  const s = 'ODDO';
  ctx.fillStyle = WHITE;
  ctx.fillText(s, W - ctx.measureText(s).width - 34 * u, H * 0.1);
  ctx.restore();
}

function drawEnd(ctx: CanvasRenderingContext2D, spec: ReelSpec, local: number) {
  const { w: W, h: H } = spec;
  const u = W / 720;
  const e = spec.end!;
  const p = Math.min(1, local / 0.35), ease = 1 - Math.pow(1 - p, 3);
  ctx.save();
  ctx.fillStyle = INK; ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'alphabetic';
  ctx.globalAlpha = Math.min(1, p * 1.5);
  // Title (ODDO or the studio's / trainer's name)
  const { s, lines } = fitFont(ctx, e.title.toUpperCase(), FONT_DISPLAY, Math.round(170 * u), W - 100 * u, 2);
  const cy = H * 0.36;
  ctx.save();
  const sc = 1.15 - 0.15 * ease;
  ctx.translate(W / 2, cy); ctx.scale(sc, sc); ctx.translate(-W / 2, -cy);
  drawRuns(ctx, lines, W / 2, cy - ((lines.length - 1) * s * 1.04) / 2 + s * 0.35, s * 1.04, 0, WHITE);
  ctx.restore();
  let y = cy + ((lines.length - 1) * s * 1.04) / 2 + s * 0.35 + 70 * u;
  if (e.sub) {
    ctx.font = `${Math.round(30 * u)}px "${FONT_HEAVY}"`;
    const subLines = layout(ctx, e.sub.replace(/\*/g, ''), W - 140 * u).slice(0, 3);
    ctx.fillStyle = LIME;
    subLines.forEach(l => { const str = lineText(l); ctx.fillText(str, (W - ctx.measureText(str).width) / 2, y); y += 42 * u; });
    y += 30 * u;
  }
  if (e.code) {
    ctx.font = `${Math.round(58 * u)}px "${FONT_DISPLAY}"`;
    const str = e.code.toUpperCase();
    const w = ctx.measureText(str).width + 70 * u, h = 96 * u;
    ctx.fillStyle = LIME;
    roundRect(ctx, (W - w) / 2, y, w, h, 20 * u); ctx.fill();
    ctx.fillStyle = INK;
    ctx.fillText(str, (W - ctx.measureText(str).width) / 2, y + h / 2 + 22 * u);
    y += h + 50 * u;
  }
  if (e.foot) {
    ctx.font = `${Math.round(24 * u)}px "${FONT_HEAVY}"`;
    ctx.fillStyle = '#a8a89e';
    const str = e.foot;
    ctx.fillText(str, (W - ctx.measureText(str).width) / 2, Math.max(y, H * 0.8));
  }
  ctx.restore();
}

export type RenderOpts = { canvas?: HTMLCanvasElement; onProgress?: (p: number) => void; signal?: { cancelled: boolean } };

export async function ensureFonts() {
  const fonts = (document as any).fonts;
  if (!fonts?.load) return;
  await Promise.all([fonts.load(`40px "${FONT_DISPLAY}"`), fonts.load(`40px "${FONT_HEAVY}"`)]).catch(() => {});
}

// Cut the reel. Resolves with the finished video file.
export async function renderReel(spec: ReelSpec, media: ReelMedia[], opts: RenderOpts = {}) {
  await ensureFonts();
  const canvas = opts.canvas ?? document.createElement('canvas');
  canvas.width = spec.w; canvas.height = spec.h;
  const ctx = canvas.getContext('2d', { alpha: false }) as CanvasRenderingContext2D;
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;overflow:hidden;opacity:0;pointer-events:none';
  document.body.appendChild(host);
  const W = spec.w, H = spec.h, fps = spec.fps;
  const grade = 'filter' in ctx;
  const vignette = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.75);
  vignette.addColorStop(0, 'rgba(0,0,0,0)'); vignette.addColorStop(1, 'rgba(0,0,0,0.45)');
  const total = spec.segs.reduce((a, s) => a + s.dur, 0) + (spec.end ? END_SECONDS : 0);
  try {
    const srcs: Src[] = [];
    for (const m of media) srcs.push(await load(m, host));
    const sink = await makeSink(canvas, fps);
    const frame = (seg: ReelSeg, local: number, t: number) => {
      const s = srcs[seg.media];
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
      if (grade) ctx.filter = 'contrast(1.08) saturate(1.12)';
      cover(ctx, s, W, H, zoomFor(seg, local));
      if (grade) ctx.filter = 'none';
      ctx.fillStyle = vignette; ctx.fillRect(0, 0, W, H);
      if (seg.flash && local < 0.14) { ctx.fillStyle = `rgba(255,255,255,${0.85 * (1 - local / 0.14)})`; ctx.fillRect(0, 0, W, H); }
      for (const tx of spec.texts) if (t >= tx.from && t < tx.to) drawText(ctx, tx, t, W, H);
      if (spec.mark) drawMark(ctx, W, H);
    };
    // Frames that need no playback (photos, end card): as fast as the encoder takes them, or in real time when recording.
    const stepped = async (dur: number, t0: number, draw: (local: number, t: number) => void) => {
      const start = performance.now();
      for (let i = 0; i * (1 / fps) < dur; i++) {
        if (opts.signal?.cancelled) throw new Error('cancelled');
        const local = i / fps;
        draw(local, t0 + local);
        await sink.add(t0 + local);
        opts.onProgress?.((t0 + local) / total);
        if (sink.realtime) { const due = start + (local + 1 / fps) * 1000; const d = due - performance.now(); if (d > 0) await wait(d); }
        else if (i % 4 === 3) await wait(0);
      }
    };
    let T = 0;
    for (const seg of spec.segs) {
      const s = srcs[seg.media];
      if (!s.video) { await stepped(seg.dur, T, (l, t) => frame(seg, l, t)); T += seg.dur; continue; }
      const v = s.el as HTMLVideoElement;
      await seek(v, seg.start);
      let local = 0, lastT = -1;
      await v.play().catch(() => {});
      const t0 = performance.now();
      let stuck = 0;
      while (local < seg.dur) {
        if (opts.signal?.cancelled) { v.pause(); throw new Error('cancelled'); }
        await wait(1000 / fps / 2);
        const played = v.currentTime - seg.start;
        // A clip that ends early or does not play keeps its last picture until the cut.
        if (v.ended || v.paused || played <= local) stuck += 1; else stuck = 0;
        local = stuck > 6 ? Math.max(local, (performance.now() - t0) / 1000) : Math.max(local, played);
        if (local >= seg.dur) break;
        const t = T + local;
        if (t - lastT < 0.5 / fps) continue;
        lastT = t;
        frame(seg, local, t);
        await sink.add(t);
        opts.onProgress?.(t / total);
      }
      v.pause();
      T += seg.dur;
    }
    if (spec.end) await stepped(END_SECONDS, T, l => drawEnd(ctx, spec, l));
    // The very last frame closes the video at its full length.
    await sink.add(total - 0.5 / fps);
    const out = await sink.finish();
    opts.onProgress?.(1);
    return out;
  } finally {
    host.remove();
  }
}
