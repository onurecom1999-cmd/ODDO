import { createElement, useEffect, useRef } from 'react';
import { View } from 'react-native';
import { renderReel } from './engine';
import type { ReelMedia, ReelResult, ReelSpec } from './types';

// Clips and photos chosen in the browser, in the order picked. Empty when cancelled.
export function pickMedia(max = 10): Promise<ReelMedia[]> {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'video/*,image/*';
    input.multiple = true;
    input.onchange = async () => {
      const files = [...(input.files ?? [])].slice(0, max);
      const out: ReelMedia[] = [];
      for (const f of files) {
        const uri = URL.createObjectURL(f);
        if (f.type.startsWith('image/')) { out.push({ uri, kind: 'image' }); continue; }
        const seconds = await new Promise<number>(ok => {
          const v = document.createElement('video');
          v.preload = 'metadata';
          v.onloadedmetadata = () => ok(Number.isFinite(v.duration) ? v.duration : 0);
          v.onerror = () => ok(-1);
          v.src = uri;
        });
        if (seconds >= 0) out.push({ uri, kind: 'video', seconds });
      }
      resolve(out);
    };
    input.oncancel = () => resolve([]);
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
      .then(r => { if (!signal.cancelled) onDone({ uri: URL.createObjectURL(r.blob), mime: r.mime, ext: r.ext, blob: r.blob }); })
      .catch(e => { if (!signal.cancelled) onError(String(e?.message || e)); });
    return () => { signal.cancelled = true; canvas.remove(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <View ref={host} style={{ width, height: Math.round((width * spec.h) / spec.w), alignSelf: 'center' }} />;
}

export function ReelPlayer({ uri, width }: { uri: string; width: number }) {
  return (
    <View style={{ width, height: Math.round((width * 16) / 9), alignSelf: 'center', borderRadius: 18, overflow: 'hidden', backgroundColor: '#000' }}>
      {createElement('video', { src: uri, autoPlay: true, loop: true, muted: true, playsInline: true, controls: true, style: { width: '100%', height: '100%', objectFit: 'cover', background: '#000' } })}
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
