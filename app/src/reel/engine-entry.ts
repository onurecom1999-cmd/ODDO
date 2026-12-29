// Entry of the web view page in the phone app (bundled by scripts/build-reel-engine.mjs into engineHtml.ts).
import { renderReel } from './engine';
import type { ReelMedia, ReelSpec } from './types';

const w = window as any;
const post = (m: object) => w.ReactNativeWebView?.postMessage(JSON.stringify(m));

function b64(bytes: Uint8Array) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000) as unknown as number[]);
  return btoa(s);
}

let next: (() => void) | null = null;
w.oddoNext = () => { const n = next; next = null; n?.(); };

w.oddoReel = async (spec: ReelSpec, media: ReelMedia[]) => {
  const canvas = document.getElementById('c') as HTMLCanvasElement;
  try {
    let last = 0;
    const r = await renderReel(spec, media, { canvas, onProgress: p => { if (p - last > 0.02 || p === 1) { last = p; post({ type: 'progress', p }); } } });
    const buf = new Uint8Array(await r.blob.arrayBuffer());
    post({ type: 'start', ext: r.ext });
    const CH = 3 * 262144;
    for (let i = 0; i < buf.length; i += CH) {
      await new Promise<void>(ok => { next = ok; post({ type: 'chunk', data: b64(buf.subarray(i, i + CH)) }); });
    }
    post({ type: 'done', mime: r.mime, ext: r.ext });
  } catch (e: any) {
    post({ type: 'error', msg: String(e?.message || e) });
  }
};
post({ type: 'ready' });
