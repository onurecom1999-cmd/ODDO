// The reel cutter. Runs in a browser: the web app itself, or the phone app's hidden web view.
// Plays the person's clips on the music's beat, draws each frame onto a 9:16 canvas with transitions, beat effects,
// slow motion and text, and encodes it into an MP4 with the music (WebCodecs + mp4-muxer), or records it
// (MediaRecorder) where that is missing. The same loop plays the live preview. The clips never leave the device.
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import type { ReelAudio, ReelMedia, ReelSeg, ReelSpec, ReelText, Trans } from './types';
import { Run, Word, words } from './words';
import { Clip, openClip } from './clip';

export const END_SECONDS = 2.4;
const LIME = '#d4ff3a', INK = '#0b0b0a', WHITE = '#f4f4ef';
export const FONT_DISPLAY = 'Anton_400Regular', FONT_HEAVY = 'Inter_800ExtraBold';
const SR = 48000;

type Pic = HTMLVideoElement | HTMLImageElement | HTMLCanvasElement | VideoFrame;
// rot: how far the phone turned the picture when filming (90 for most portrait clips read frame by frame).
type Src = { el: Pic; w: number; h: number; video: boolean; rot?: number };
type Sink = { offline: boolean; add: (t: number) => Promise<void>; finish: () => Promise<{ blob: Blob; mime: string; ext: 'mp4' | 'webm' }> };

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const easeOut = (p: number) => 1 - Math.pow(1 - clamp(p), 3);
const easeIn = (p: number) => Math.pow(clamp(p), 2);

export async function loadImage(uri: string): Promise<Src> {
  const img = new Image();
  img.decoding = 'async';
  img.crossOrigin = 'anonymous';
  img.src = uri;
  await img.decode().catch(() => (img.complete ? undefined : new Promise(ok => { img.onload = ok; img.onerror = ok; setTimeout(ok, 8000); })));
  // A photo the browser cannot read (HEIC outside Safari) stays dark instead of stopping the whole reel.
  return { el: img, w: img.naturalWidth || 0, h: img.naturalHeight || 0, video: false };
}

// A video element ready at `start`. iPhone Safari loads only metadata until a video plays: a short muted play brings the picture.
export async function loadVideo(uri: string, host: HTMLElement, start = 0): Promise<Src> {
  const v = document.createElement('video');
  v.muted = true; v.defaultMuted = true; v.playsInline = true; v.preload = 'auto';
  v.setAttribute('playsinline', ''); v.setAttribute('muted', '');
  v.style.cssText = 'position:absolute;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none';
  host.appendChild(v);
  v.src = uri;
  v.load();
  const ok = await new Promise<boolean>(done => {
    const timer = setTimeout(() => done(v.readyState >= 1), 15000);
    const fin = (r: boolean) => { clearTimeout(timer); done(r); };
    v.onloadeddata = () => fin(true);
    v.onloadedmetadata = () => { if (v.readyState < 2) v.play().then(() => v.pause()).catch(() => {}); };
    v.onerror = () => fin(false);
  });
  if (!ok) return { el: v, w: 0, h: 0, video: false };
  if (start > 0.01) await seek(v, start);
  return { el: v, w: v.videoWidth, h: v.videoHeight, video: true };
}

export const seek = (v: HTMLVideoElement, t: number) => new Promise<void>(ok => {
  if (Math.abs(v.currentTime - t) < 0.02) return ok();
  const done = () => { v.removeEventListener('seeked', done); clearTimeout(timer); ok(); };
  const timer = setTimeout(done, 3000);
  v.addEventListener('seeked', done);
  v.currentTime = t;
});

const release = (s?: Src) => { if (s?.el instanceof HTMLVideoElement) { s.el.pause(); s.el.removeAttribute('src'); s.el.load(); s.el.remove(); } };

// ---------- music ----------

type Music = { buf?: AudioBuffer; aac?: ArrayBuffer };

async function loadMusic(a: ReelAudio): Promise<Music> {
  const res = await fetch(a.aac || a.url);
  const bytes = await res.arrayBuffer();
  let buf: AudioBuffer | undefined;
  try {
    const ac = new OfflineAudioContext(2, SR, SR);
    buf = await ac.decodeAudioData(bytes.slice(0));
  } catch { buf = undefined; }
  return { buf, aac: bytes };
}

// The piece of music the reel uses, as 48 kHz stereo with a soft end.
function musicPCM(m: Music, a: ReelAudio, total: number) {
  const b = m.buf!;
  const n = Math.round(total * SR), s0 = Math.round(a.start * SR), vol = a.volume ?? 0.9;
  const out = [new Float32Array(n), new Float32Array(n)];
  for (let c = 0; c < 2; c++) {
    const src = b.getChannelData(Math.min(c, b.numberOfChannels - 1));
    const o = out[c];
    for (let i = 0; i < n; i++) {
      const j = s0 + i;
      const tt = i / SR;
      const g = vol * Math.min(1, tt / 0.02) * Math.min(1, (total - tt) / 0.9);
      o[i] = j < src.length ? src[j] * g : 0;
    }
  }
  return out;
}

// ADTS frames of the stored AAC file, for browsers that cannot encode AAC themselves.
function adtsFrames(buf: ArrayBuffer) {
  const d = new Uint8Array(buf);
  const frames: { data: Uint8Array; rate: number; ch: number }[] = [];
  const RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
  let i = 0;
  while (i + 7 <= d.length) {
    if (d[i] !== 0xff || (d[i + 1] & 0xf6) !== 0xf0) { i++; continue; }
    const crc = (d[i + 1] & 1) === 0;
    const rate = RATES[(d[i + 2] >> 2) & 0xf];
    const ch = ((d[i + 2] & 1) << 2) | (d[i + 3] >> 6);
    const len = ((d[i + 3] & 3) << 11) | (d[i + 4] << 3) | (d[i + 5] >> 5);
    const head = crc ? 9 : 7;
    if (len < head || i + len > d.length) break;
    frames.push({ data: d.subarray(i + head, i + len), rate, ch });
    i += len;
  }
  return frames;
}

// ---------- encoder ----------

async function makeSink(canvas: HTMLCanvasElement, fps: number, music: Music | null, audio: ReelAudio | undefined, total: number, bitrate?: number): Promise<Sink> {
  const W = canvas.width, H = canvas.height;
  // About 16 Mbit/s at 1080x1920 / 30 fps: Instagram and TikTok compress again, so the file should be clean.
  bitrate = bitrate ?? Math.round(Math.min(20_000_000, Math.max(6_000_000, W * H * fps * 0.26)));
  const G = globalThis as any;
  if (typeof G.VideoEncoder === 'function' && typeof G.VideoFrame === 'function') {
    const tries: [string, 'avc' | 'vp9'][] = [['avc1.640028', 'avc'], ['avc1.4d0028', 'avc'], ['avc1.42e028', 'avc'], ['vp09.00.31.08', 'vp9']];
    for (const [codec, kind] of tries) {
      const cfg: VideoEncoderConfig = { codec, width: W, height: H, bitrate, framerate: fps, ...(kind === 'avc' ? { avc: { format: 'avc' } } : {}) } as VideoEncoderConfig;
      const ok = await VideoEncoder.isConfigSupported(cfg).then(r => !!r.supported).catch(() => false);
      if (!ok) continue;
      // Music: encode AAC here where the browser can, else copy the stored AAC frames as they are.
      let audioMode: 'enc' | 'raw' | null = null;
      const acfg = { codec: 'mp4a.40.2', sampleRate: SR, numberOfChannels: 2, bitrate: 160_000 };
      if (music && audio && kind === 'avc') {
        if (music.buf && typeof G.AudioEncoder === 'function' && await AudioEncoder.isConfigSupported(acfg as AudioEncoderConfig).then(r => !!r.supported).catch(() => false)) audioMode = 'enc';
        else if (music.aac && adtsFrames(music.aac).length) audioMode = 'raw';
      }
      const rawFrames = audioMode === 'raw' ? adtsFrames(music!.aac!) : [];
      const target = new ArrayBufferTarget();
      const muxer = new Muxer({
        target, video: { codec: kind, width: W, height: H, frameRate: fps }, fastStart: 'in-memory', firstTimestampBehavior: 'offset',
        ...(audioMode ? { audio: { codec: 'aac' as const, numberOfChannels: audioMode === 'raw' ? rawFrames[0].ch : 2, sampleRate: audioMode === 'raw' ? rawFrames[0].rate : SR } } : {}),
      });
      let failed: unknown = null;
      const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: e => { failed = e; } });
      enc.configure(cfg);
      let n = 0, last = -1;
      return {
        offline: true,
        add: async (t: number) => {
          if (failed) throw failed;
          // Rendering runs ahead of the encoder; let it catch up so memory stays low on phones.
          while (enc.encodeQueueSize > 6 && !failed) await wait(3);
          const us = Math.round(t * 1e6);
          if (us <= last) return;
          last = us;
          const frame = new VideoFrame(canvas, { timestamp: us, duration: Math.round(1e6 / fps) });
          enc.encode(frame, { keyFrame: n++ % (fps * 2) === 0 });
          frame.close();
        },
        finish: async () => {
          await enc.flush();
          enc.close();
          if (failed) throw failed;
          if (audioMode === 'enc') {
            const pcm = musicPCM(music!, audio!, total);
            let aFail: unknown = null;
            // Our own AAC setup bytes: Safari hands over a whole esds box here, which made the sound track unplayable.
            const asc = new Uint8Array([0x11, 0x90]); // AAC-LC, 48 kHz, stereo
            const aenc = new AudioEncoder({ output: (c, meta) => muxer.addAudioChunk(c, meta?.decoderConfig ? { ...meta, decoderConfig: { ...meta.decoderConfig, description: asc } } : meta), error: e => { aFail = e; } });
            aenc.configure(acfg as AudioEncoderConfig);
            const CH = 4800;
            for (let i = 0; i < pcm[0].length; i += CH) {
              const len = Math.min(CH, pcm[0].length - i);
              const data = new Float32Array(len * 2);
              data.set(pcm[0].subarray(i, i + len), 0); data.set(pcm[1].subarray(i, i + len), len);
              const ad = new AudioData({ format: 'f32-planar', sampleRate: SR, numberOfFrames: len, numberOfChannels: 2, timestamp: Math.round((i / SR) * 1e6), data });
              aenc.encode(ad); ad.close();
            }
            await aenc.flush(); aenc.close();
            if (aFail) throw aFail;
          } else if (audioMode === 'raw') {
            const f0 = rawFrames[0], dur = 1024 / f0.rate;
            const first = Math.floor(audio!.start / dur), count = Math.ceil(total / dur);
            const asc = new Uint8Array([(2 << 3) | ([96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350].indexOf(f0.rate) >> 1),
              (([96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350].indexOf(f0.rate) & 1) << 7) | (f0.ch << 3)]);
            for (let k = 0; k < count && first + k < rawFrames.length; k++) {
              muxer.addAudioChunkRaw(rawFrames[first + k].data, 'key', Math.round(k * dur * 1e6), Math.round(dur * 1e6),
                k === 0 ? { decoderConfig: { codec: 'mp4a.40.2', sampleRate: f0.rate, numberOfChannels: f0.ch, description: asc } } : undefined);
            }
          }
          muxer.finalize();
          return { blob: new Blob([target.buffer], { type: 'video/mp4' }), mime: 'video/mp4', ext: 'mp4' };
        },
      };
    }
  }
  // Older browsers: record the canvas (and the music) in real time.
  if (typeof MediaRecorder === 'undefined' || !canvas.captureStream) throw new Error('no-encoder');
  const types = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  const mime = types.find(x => MediaRecorder.isTypeSupported(x)) || '';
  const stream = canvas.captureStream(fps);
  let ac: AudioContext | null = null;
  if (music?.buf && audio) {
    try {
      ac = new AudioContext({ sampleRate: SR });
      const pcm = musicPCM(music, audio, total);
      const b = ac.createBuffer(2, pcm[0].length, SR);
      b.copyToChannel(pcm[0], 0); b.copyToChannel(pcm[1], 1);
      const node = ac.createBufferSource(); node.buffer = b;
      const dest = ac.createMediaStreamDestination();
      node.connect(dest);
      dest.stream.getAudioTracks().forEach(tr => stream.addTrack(tr));
      node.start();
    } catch { ac = null; }
  }
  const rec = new MediaRecorder(stream, { mimeType: mime || undefined, videoBitsPerSecond: 7_000_000 });
  const parts: Blob[] = [];
  rec.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
  rec.start(500);
  return {
    offline: false,
    add: async () => {},
    finish: () => new Promise(ok => {
      rec.onstop = () => {
        stream.getTracks().forEach(x => x.stop());
        ac?.close().catch(() => {});
        const type = rec.mimeType || mime || 'video/webm';
        ok({ blob: new Blob(parts, { type }), mime: type, ext: type.includes('mp4') ? 'mp4' : 'webm' });
      };
      rec.stop();
    }),
  };
}

// ---------- drawing ----------

// The picture fills the frame; zoom, offset (in frame widths) and rotation move it.
function cover(ctx: CanvasRenderingContext2D, s: Src, W: number, H: number, zoom: number, dx = 0, dy = 0, rot = 0) {
  if (!s.w || !s.h) return;
  const turned = s.rot === 90 || s.rot === 270;
  const sw = turned ? s.h : s.w, sh = turned ? s.w : s.h;
  const k = Math.max(W / sw, H / sh) * zoom;
  const w = s.w * k, h = s.h * k;
  if (rot || s.rot) {
    ctx.save();
    ctx.translate(W / 2 + dx * W, H / 2 + dy * H); ctx.rotate(rot + ((s.rot ?? 0) * Math.PI) / 180);
    ctx.drawImage(s.el, -w / 2, -h / 2, w, h);
    ctx.restore();
  } else ctx.drawImage(s.el, (W - w) / 2 + dx * W, (H - h) / 2 + dy * H, w, h);
}

// Motion blur without canvas filters (Safari has none): the same picture a few times, shifted, on top.
function smear(ctx: CanvasRenderingContext2D, s: Src, W: number, H: number, zoom: number, dx: number, dy: number, rot: number, sx: number, sy: number, sz: number) {
  cover(ctx, s, W, H, zoom, dx, dy, rot);
  const n = 4;
  for (let i = 1; i <= n; i++) {
    ctx.globalAlpha = 0.28;
    cover(ctx, s, W, H, zoom * (1 + sz * i), dx - sx * i, dy - sy * i, rot);
  }
  ctx.globalAlpha = 1;
}

function glitch(ctx: CanvasRenderingContext2D, W: number, H: number, amt: number, seed: number) {
  const rnd = (k: number) => { const x = Math.sin(seed * 91.7 + k * 12.9898) * 43758.5453; return x - Math.floor(x); };
  const bands = 7;
  for (let i = 0; i < bands; i++) {
    const y = rnd(i) * H, h = (0.02 + rnd(i + 20) * 0.08) * H, off = (rnd(i + 40) - 0.5) * W * 0.18 * amt;
    ctx.drawImage(ctx.canvas, 0, y, W, h, off, y, W, h);
  }
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.35 * amt;
  ctx.drawImage(ctx.canvas, W * 0.012 * amt, 0);
  ctx.restore();
  ctx.fillStyle = `rgba(212,255,58,${0.25 * amt})`;
  for (let i = 0; i < 3; i++) ctx.fillRect(0, rnd(i + 60) * H, W, 3 + rnd(i + 70) * 8);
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

function drawMark(ctx: CanvasRenderingContext2D, W: number, H: number, logo?: Src | null) {
  const u = W / 720;
  if (logo) {
    // The person's own logo, top right, at most 150 x 90 (scaled to the reel's size).
    const k = Math.min((150 * u) / logo.w, (90 * u) / logo.h);
    ctx.save();
    ctx.globalAlpha = 0.92;
    ctx.drawImage(logo.el, W - logo.w * k - 34 * u, H * 0.1 - logo.h * k + 8 * u, logo.w * k, logo.h * k);
    ctx.restore();
    return;
  }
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
  const W = ctx.canvas.width, H = ctx.canvas.height;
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

export type RenderOpts = {
  canvas?: HTMLCanvasElement; onProgress?: (p: number) => void; signal?: { cancelled: boolean };
  // Preview: draw only, no file. loop plays it again and again; sound plays the music out loud.
  preview?: boolean; loop?: boolean; sound?: () => boolean;
};

export async function ensureFonts() {
  const fonts = (document as any).fonts;
  if (!fonts?.load) return;
  await Promise.all([fonts.load(`40px "${FONT_DISPLAY}"`), fonts.load(`40px "${FONT_HEAVY}"`)]).catch(() => {});
}

const TIN: Record<Trans, number> = { cut: 0, flash: 0.16, zoom: 0.2, whip: 0.18, spin: 0.22, glitch: 0.2, slide: 0.26, fade: 0.3, shake: 0.28, blur: 0.22 };
const TOUT: Partial<Record<Trans, number>> = { zoom: 0.14, whip: 0.12, spin: 0.14, glitch: 0.08, blur: 0.12 };

export const reelSeconds = (spec: ReelSpec) => spec.segs.reduce((a, s) => a + s.dur, 0) + (spec.end ? END_SECONDS : 0);

// Cut the reel (or play its preview). Resolves with the finished video file; a preview resolves with null.
export async function renderReel(spec: ReelSpec, media: ReelMedia[], opts: RenderOpts = {}) {
  await ensureFonts();
  const canvas = opts.canvas ?? document.createElement('canvas');
  // The live preview draws smaller (cheaper); the saved reel uses the full size.
  const scale = opts.preview ? Math.min(1, 720 / spec.w) : 1;
  canvas.width = Math.round(spec.w * scale); canvas.height = Math.round(spec.h * scale);
  const ctx = canvas.getContext('2d', { alpha: false }) as CanvasRenderingContext2D;
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;overflow:hidden;opacity:0;pointer-events:none';
  document.body.appendChild(host);
  const W = canvas.width, H = canvas.height, fps = spec.fps;
  const hasFilter = 'filter' in ctx;
  const vignette = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.75);
  vignette.addColorStop(0, 'rgba(0,0,0,0)'); vignette.addColorStop(1, 'rgba(0,0,0,0.45)');
  const total = reelSeconds(spec);
  const at: number[] = [];
  spec.segs.reduce((t, s) => { at.push(t); return t + s.dur; }, 0);
  const cutEnd = at.length ? at[at.length - 1] + spec.segs[spec.segs.length - 1].dur : 0;
  const beats = spec.beats ?? [];
  // A still copy of the last frame of the shot before, for fades and slides.
  const prev = document.createElement('canvas');
  prev.width = W; prev.height = H;
  const pctx = prev.getContext('2d')!;
  const images = new Map<number, Src>();
  const shots = new Map<number, Promise<Src>>();
  const ready = new Map<number, Src>();
  let audioEl: HTMLAudioElement | null = null;
  let logoImg: Src | null = null;
  try {
    for (let i = 0; i < media.length; i++) if (media[i].kind === 'image') images.set(i, await loadImage(media[i].uri));
    if (spec.logo) logoImg = await loadImage(spec.logo).catch(() => null);
    // Each video shot gets its own player, loaded and parked at its start a few shots ahead of time.
    const prepare = (i: number) => {
      if (i >= spec.segs.length || shots.has(i)) return;
      const seg = spec.segs[i], m = media[seg.media];
      const p = m.kind === 'image' ? Promise.resolve(images.get(seg.media)!) : loadVideo(m.uri, host, seg.start);
      shots.set(i, p);
      p.then(s => { ready.set(i, s); });
    };
    let music: Music | null = null;
    if (spec.audio) music = await loadMusic(spec.audio).catch(() => null);
    const sink = opts.preview ? null : await makeSink(canvas, fps, music, spec.audio, total, spec.bitrate);
    // Saving with an encoder goes frame by frame (below), and reads the clips itself.
    if (!sink?.offline) {
      for (let i = 0; i < Math.min(3, spec.segs.length); i++) prepare(i);
      if (spec.segs.length) await shots.get(0);
      await Promise.race([Promise.all([...shots.values()]), wait(4000)]);
    }
    if (opts.preview && spec.audio) {
      audioEl = new Audio(spec.audio.aac || spec.audio.url);
      audioEl.preload = 'auto';
      audioEl.volume = spec.audio.volume ?? 0.9;
    }

    const lookFilter = (bw: boolean) => {
      const look = bw ? 'bw' : spec.look ?? 'punchy';
      if (!hasFilter) return look;
      ctx.filter = look === 'bw' ? 'grayscale(1) contrast(1.25)' : look === 'warm' ? 'contrast(1.08) saturate(1.15) sepia(0.12)' : look === 'cold' ? 'contrast(1.1) saturate(0.95) hue-rotate(-8deg)' : look === 'clean' ? 'none' : 'contrast(1.1) saturate(1.18)';
      return null;
    };
    const lookOverlay = (look: string | null) => {
      if (!look) return;
      ctx.save();
      if (look === 'bw') { ctx.globalCompositeOperation = 'saturation'; ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, W, H); }
      else if (look === 'warm') { ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = 'rgba(255,150,60,0.35)'; ctx.fillRect(0, 0, W, H); }
      else if (look === 'cold') { ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = 'rgba(60,140,255,0.3)'; ctx.fillRect(0, 0, W, H); }
      ctx.restore();
    };

    const beatHit = (t: number) => {
      let b = -1, k = -1;
      for (let i = 0; i < beats.length && beats[i] <= t; i++) { b = beats[i]; k = i; }
      return b < 0 ? { d: 9, k: 0 } : { d: t - b, k };
    };

    const drawShot = (i: number, local: number, t: number) => {
      const seg = spec.segs[i];
      const s = ready.get(i);
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
      if (!s || !s.w) { if (i > 0) ctx.drawImage(prev, 0, 0); return; }
      const p = clamp(local / Math.max(0.1, seg.dur));
      let zoom = seg.fx === 'zoomin' ? 1 + 0.1 * p : seg.fx === 'zoomout' ? 1.1 - 0.1 * p : seg.fx === 'punch' ? 1.04 + 0.18 * easeIn(1 - local / 0.24) * (local < 0.24 ? 1 : 0) : 1.02;
      let dx = 0, dy = 0, rot = 0, sx = 0, sy = 0, sz = 0;
      const hit = beatHit(t);
      if (seg.fx === 'pulse' && hit.d < 0.2) zoom *= 1 + 0.08 * easeIn(1 - hit.d / 0.2);
      if (seg.fx === 'shake' && hit.d < 0.22) { const a = 1 - hit.d / 0.22; dx += Math.sin(hit.k * 7.3 + t * 90) * 0.018 * a; dy += Math.cos(hit.k * 3.1 + t * 80) * 0.012 * a; rot += Math.sin(hit.k * 5 + t * 70) * 0.02 * a; }
      // Coming in
      const tin = TIN[seg.trans] ?? 0, q = tin ? clamp(local / tin) : 1, e = easeOut(q);
      if (i > 0 && q < 1) {
        if (seg.trans === 'zoom') { zoom *= 1 + 0.55 * (1 - e); sz = 0.05 * (1 - e); }
        if (seg.trans === 'whip') { dx += 0.42 * (1 - e); sx = 0.05 * (1 - e); }
        if (seg.trans === 'spin') { rot += -0.5 * (1 - e); zoom *= 1 + 0.35 * (1 - e); sz = 0.03 * (1 - e); }
        if (seg.trans === 'blur') { sz = 0.04 * (1 - e); zoom *= 1 + 0.1 * (1 - e); }
        if (seg.trans === 'shake') { const a = 1 - q; dx += Math.sin(local * 95) * 0.035 * a; dy += Math.cos(local * 83) * 0.025 * a; rot += Math.sin(local * 70) * 0.03 * a; }
        if (seg.trans === 'slide') dy += 1 - e;
      }
      // Going out into the next shot
      const next = spec.segs[i + 1];
      const tout = next ? TOUT[next.trans] ?? 0 : 0, left = seg.dur - local;
      if (tout && left < tout) {
        const r = easeIn(1 - left / tout);
        if (next.trans === 'zoom') { zoom *= 1 + 0.6 * r; sz = 0.06 * r; }
        if (next.trans === 'whip') { dx -= 0.42 * r; sx = -0.05 * r; }
        if (next.trans === 'spin') { rot += 0.5 * r; zoom *= 1 + 0.35 * r; sz = 0.03 * r; }
        if (next.trans === 'blur') { sz = 0.04 * r; zoom *= 1 + 0.1 * r; }
      }
      const overlay = lookFilter(!!seg.bw);
      if (sx || sy || sz) smear(ctx, s, W, H, zoom, dx, dy, rot, sx, sy, sz); else cover(ctx, s, W, H, zoom, dx, dy, rot);
      if (hasFilter) ctx.filter = 'none';
      lookOverlay(overlay);
      if (i > 0 && q < 1) {
        if (seg.trans === 'slide') { ctx.drawImage(prev, 0, -H * e); }
        if (seg.trans === 'fade') { ctx.globalAlpha = 1 - e; ctx.drawImage(prev, 0, 0); ctx.globalAlpha = 1; }
        if (seg.trans === 'glitch') glitch(ctx, W, H, 1 - q, i * 13 + Math.floor(local * 30));
        if (seg.trans === 'flash') { ctx.fillStyle = `rgba(255,255,255,${0.9 * (1 - q)})`; ctx.fillRect(0, 0, W, H); }
      }
      if (next?.trans === 'glitch' && left < 0.08) glitch(ctx, W, H, 1 - left / 0.08, i * 7 + Math.floor(local * 30));
      ctx.fillStyle = vignette; ctx.fillRect(0, 0, W, H);
      // Keep the clean picture for the next shot's fade or slide.
      if (next && (next.trans === 'fade' || next.trans === 'slide' || left < 0.1)) pctx.drawImage(canvas, 0, 0);
    };

    const drawAt = (t: number) => {
      if (t >= cutEnd && spec.end) {
        const local = t - cutEnd;
        drawEnd(ctx, spec, local);
        if (local < 0.16) { ctx.fillStyle = `rgba(255,255,255,${0.85 * (1 - local / 0.16)})`; ctx.fillRect(0, 0, W, H); }
        return;
      }
      let i = 0;
      while (i + 1 < at.length && at[i + 1] <= t) i++;
      drawShot(i, t - at[i], t);
      for (const tx of spec.texts) if (t >= tx.from && t < tx.to) drawText(ctx, tx, t, W, H);
      if (logoImg) drawMark(ctx, W, H, logoImg); else if (spec.mark) drawMark(ctx, W, H);
    };

    // One run through the reel on the clock, starting each shot's player when its cut comes.
    const run = async () => {
      let started = -1, lastT = -1;
      if (audioEl) { try { audioEl.currentTime = spec.audio!.start; } catch {} audioEl.muted = !opts.sound?.(); audioEl.play().catch(() => {}); }
      const t0 = performance.now();
      for (;;) {
        if (opts.signal?.cancelled) throw new Error('cancelled');
        const t = (performance.now() - t0) / 1000;
        if (t >= total) break;
        if (audioEl) audioEl.muted = !opts.sound?.();
        let i = 0;
        while (i + 1 < at.length && at[i + 1] <= t) i++;
        if (t < cutEnd && i > started) {
          for (let j = started + 1; j <= i; j++) {
            const s = ready.get(j);
            if (s?.el instanceof HTMLVideoElement && s.video) { s.el.playbackRate = spec.segs[j].speed ?? 1; s.el.play().catch(() => {}); }
            if (j >= 1 && !opts.loop) { const old = ready.get(j - 1); if (old && old.video && j - 1 !== j) setTimeout(() => release(old), 400); }
            prepare(j + 1); prepare(j + 2); prepare(j + 3);
          }
          started = i;
        }
        if (t - lastT >= 0.9 / fps) {
          lastT = t;
          drawAt(t);
          if (sink) await sink.add(t);
          opts.onProgress?.(t / total);
        }
        await wait(4);
      }
      audioEl?.pause();
      if (sink) { drawAt(total - 0.5 / fps); await sink.add(total - 0.5 / fps); }
    };

    // Saving: every frame at its exact time n / fps, with the exact clip frame behind it. Takes as long as it
    // takes on a slow phone, but the reel never stutters, freezes or shows a half-loaded picture at a cut.
    const exportFrames = async () => {
      const clips = new Map<number, Promise<Clip | null>>();
      const open = (i: number) => {
        if (i >= spec.segs.length || clips.has(i)) return;
        const seg = spec.segs[i], m = media[seg.media];
        if (m.kind !== 'video') { clips.set(i, Promise.resolve(null)); return; }
        clips.set(i, openClip(m.uri, seg.start, seg.start + seg.dur * (seg.speed ?? 1)));
      };
      const shut = (i: number) => { const c = clips.get(i); if (c) { c.then(x => x?.close()); clips.set(i, Promise.resolve(null)); } };
      const frames = Math.max(1, Math.round(total * fps));
      let live = -1;
      try {
      for (let n = 0; n < frames; n++) {
        if (opts.signal?.cancelled) throw new Error('cancelled');
        const t = n / fps;
        let i = 0;
        while (i + 1 < at.length && at[i + 1] <= t) i++;
        if (t < cutEnd) {
          if (i !== live) {
            for (let j = Math.max(0, live); j < i; j++) shut(j);
            live = i;
            open(i); open(i + 1);
          }
          const seg = spec.segs[i], m = media[seg.media];
          if (m.kind === 'image') ready.set(i, images.get(seg.media)!);
          else {
            const clip = await clips.get(i)!;
            const f = clip ? await clip.frameAt(seg.start + (t - at[i]) * (seg.speed ?? 1)) : null;
            if (f) ready.set(i, { el: f.el as Pic, w: f.w, h: f.h, video: true, rot: f.rot });
            else ready.delete(i);
          }
        } else if (live >= 0) { for (let j = live; j < spec.segs.length; j++) shut(j); live = -1; ready.clear(); }
        drawAt(t);
        await sink!.add(t);
        if (n % 3 === 0) opts.onProgress?.(n / frames);
      }
      } finally {
        ready.clear();
        for (const c of clips.values()) c.then(x => x?.close());
      }
    };

    if (opts.preview) {
      do {
        await run();
        // Park every shot at its start again for the next round.
        for (const [i, s] of ready) if (s.el instanceof HTMLVideoElement && s.video) { s.el.pause(); await seek(s.el, spec.segs[i].start); }
      } while (opts.loop && !opts.signal?.cancelled);
      return null;
    }
    if (sink!.offline) await exportFrames(); else await run();
    const out = await sink!.finish();
    opts.onProgress?.(1);
    return out;
  } finally {
    audioEl?.pause();
    for (const s of ready.values()) release(s);
    host.remove();
  }
}
