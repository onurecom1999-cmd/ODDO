import { createElement, forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { View } from 'react-native';
import { analyzeAll } from './analyze';
import { renderReel } from './engine';
import { trackUrl } from './music';
import type { ClipInfo, ReelMedia, ReelResult, ReelSpec } from './types';

export const musicUrl = (id: string) => trackUrl(id, true);

// The live preview and the clip check. play() loops the reel on the canvas; analyze() looks at the clips.
export type StageHandle = { play: (spec: ReelSpec, media: ReelMedia[]) => void; stop: () => void; analyze: (media: ReelMedia[], onProgress?: (p: number) => void) => Promise<ClipInfo[]> };
export const ReelStage = forwardRef<StageHandle, { width: number; sound: boolean }>(function ReelStage({ width, sound }, ref) {
  const host = useRef<any>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const signal = useRef({ cancelled: false });
  const soundRef = useRef(sound);
  soundRef.current = sound;
  const height = Math.round((width * 16) / 9);
  useEffect(() => {
    const c = document.createElement('canvas');
    c.width = 720; c.height = 1280;
    c.style.cssText = `width:${width}px;height:${height}px;border-radius:18px;display:block;background:#000`;
    (host.current as HTMLElement | null)?.appendChild(c);
    canvas.current = c;
    return () => { signal.current.cancelled = true; c.remove(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useImperativeHandle(ref, () => ({
    play: (spec, media) => {
      signal.current.cancelled = true;
      const mine = { cancelled: false };
      signal.current = mine;
      setTimeout(() => {
        if (mine.cancelled || !canvas.current) return;
        renderReel(spec, media, { canvas: canvas.current, preview: true, loop: true, signal: mine, sound: () => soundRef.current }).catch(() => {});
      }, 60);
    },
    stop: () => { signal.current.cancelled = true; },
    analyze: (media, onProgress) => analyzeAll(media, onProgress),
  }), []);
  return <View ref={host} style={{ width, height, alignSelf: 'center' }} />;
});

// How long a clip is, without hanging when the browser will not read it (iPhone Safari can skip metadata).
function clipSeconds(uri: string): Promise<number> {
  return new Promise(ok => {
    const v = document.createElement('video');
    let done = false;
    const end = (n: number) => { if (done) return; done = true; clearTimeout(timer); v.remove(); ok(n); };
    const timer = setTimeout(() => end(0), 4000);
    v.muted = true; v.playsInline = true; v.preload = 'metadata';
    v.setAttribute('playsinline', '');
    v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none';
    v.onloadedmetadata = () => end(Number.isFinite(v.duration) ? v.duration : 0);
    v.onerror = () => end(0);
    document.body.appendChild(v);
    v.src = uri;
    v.load();
  });
}

// Clips and photos chosen in the browser, in the order picked. Empty when cancelled.
// The input sits in the page while open: iPhone Safari does not report the choice from a detached input.
export function pickMedia(max = 10): Promise<ReelMedia[]> {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'video/*,image/*';
    input.multiple = true;
    input.style.cssText = 'position:fixed;left:-1000px;top:0;width:1px;height:1px;opacity:0';
    document.body.appendChild(input);
    let settled = false;
    const finish = (out: ReelMedia[]) => { if (settled) return; settled = true; input.remove(); resolve(out); };
    input.onchange = async () => {
      const files = [...(input.files ?? [])].slice(0, max);
      const out: ReelMedia[] = [];
      for (const f of files) {
        const uri = URL.createObjectURL(f);
        const isVideo = f.type.startsWith('video/') || /\.(mov|mp4|m4v|webm|3gp)$/i.test(f.name);
        if (!isVideo) { out.push({ uri, kind: 'image' }); continue; }
        out.push({ uri, kind: 'video', seconds: await clipSeconds(uri) });
      }
      finish(out);
    };
    input.oncancel = () => finish([]);
    input.click();
  });
}

// Photos the app already keeps (progress photos) are data URLs and work as they are.
export const fromStored = (uri: string): ReelMedia => ({ uri, kind: 'image' });

// Cuts the reel and shows the canvas while it does, so people see their reel come together.
export function ReelRenderer({ spec, media, width, onProgress, onDone, onError }: {
  spec: ReelSpec; media: ReelMedia[]; width: number;
  onProgress: (p: number) => void; onDone: (r: ReelResult) => void; onError: (e: string) => void;
}) {
  const host = useRef<any>(null);
  useEffect(() => {
    const signal = { cancelled: false };
    const canvas = document.createElement('canvas');
    canvas.style.cssText = `width:${width}px;height:${Math.round((width * spec.h) / spec.w)}px;border-radius:18px;display:block;background:#000`;
    const el = host.current as unknown as HTMLElement | null;
    el?.appendChild(canvas);
    renderReel(spec, media, { canvas, onProgress, signal })
      .then(r => { if (!signal.cancelled && r) onDone({ uri: URL.createObjectURL(r.blob), mime: r.mime, ext: r.ext, blob: r.blob }); })
      .catch(e => { if (!signal.cancelled) onError(String(e?.message || e)); });
    return () => { signal.cancelled = true; canvas.remove(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <View ref={host} style={{ width, height: Math.round((width * spec.h) / spec.w), alignSelf: 'center' }} />;
}

export function ReelPlayer({ uri, width }: { uri: string; width: number }) {
  return (
    <View style={{ width, height: Math.round((width * 16) / 9), alignSelf: 'center', borderRadius: 18, overflow: 'hidden', backgroundColor: '#000' }}>
      {createElement('video', { src: uri, autoPlay: true, loop: true, muted: false, playsInline: true, controls: true, style: { width: '100%', height: '100%', objectFit: 'cover', background: '#000' } })}
    </View>
  );
}

// Share sheet with the video file where the browser has one (phones), otherwise a download.
export async function shareReel(r: ReelResult, name: string, text?: string): Promise<'shared' | 'saved' | 'cancelled'> {
  const file = r.blob ? new File([r.blob], `${name}.${r.ext}`, { type: r.mime }) : null;
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (file && nav.share && nav.canShare?.({ files: [file] })) {
    try { await nav.share({ files: [file], text }); return 'shared'; }
    catch (e: any) { if (e?.name === 'AbortError') return 'cancelled'; }
  }
  saveReel(r, name);
  return 'saved';
}

export function saveReel(r: ReelResult, name: string) {
  const a = document.createElement('a');
  a.href = r.uri;
  a.download = `${name}.${r.ext}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export const canSave = true;

// A template's sample reel, playing silently in its tile (falls back to the still picture).
export function TilePreview({ id, style }: { id: string; style?: object }) {
  return createElement('video', {
    src: `/app/reels/${id}.mp4`, poster: `/app/reels/${id}.jpg`, autoPlay: true, loop: true, muted: true, playsInline: true, preload: 'metadata',
    style: { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', pointerEvents: 'none', ...(style || {}) },
  });
}
export const sampleUrl = (path: string) => path;
