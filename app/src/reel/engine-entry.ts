// Entry of the web view page in the phone app (bundled by scripts/build-reel-engine.mjs into engineHtml.ts).
// The app talks to it with injected calls: oddoReel (cut the file), oddoPreview / oddoStop / oddoSound (live preview),
// oddoAnalyze (look at the clips). Answers come back as JSON messages.
import { analyzeAll } from './analyze';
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
    if (!r) return;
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

let sound = false;
let signal = { cancelled: false };
w.oddoSound = (on: boolean) => { sound = !!on; };
w.oddoStop = () => { signal.cancelled = true; };
w.oddoPreview = (spec: ReelSpec, media: ReelMedia[]) => {
  signal.cancelled = true;
  const mine = { cancelled: false };
  signal = mine;
  const canvas = document.getElementById('c') as HTMLCanvasElement;
  setTimeout(() => {
    if (mine.cancelled) return;
    renderReel(spec, media, { canvas, preview: true, loop: true, signal: mine, sound: () => sound }).catch(e => { if (!mine.cancelled) post({ type: 'error', msg: String(e?.message || e) }); });
  }, 60);
};
w.oddoAnalyze = async (media: ReelMedia[]) => {
  try {
    const infos = await analyzeAll(media, p => post({ type: 'aprogress', p }));
    post({ type: 'analyzed', infos });
  } catch (e: any) {
    post({ type: 'analyzed', infos: null, msg: String(e?.message || e) });
  }
};
post({ type: 'ready' });
