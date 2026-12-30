// Page script for scripts/render-reel-previews.mjs: cuts one sample reel per template from ODDO's sample clips.
import { analyzeAll } from '../../src/reel/analyze';
import { renderReel } from '../../src/reel/engine';
import { autoFill, buildSpec, templateById } from '../../src/reel/templates';
import type { ClipInfo, ReelMedia } from '../../src/reel/types';

const w = window as any;
let infos: ClipInfo[] | null = null;
w.renderPreview = async (id: string, clips: string[], w0: number, h0: number) => {
  const media: ReelMedia[] = clips.map(uri => ({ uri, kind: 'video' as const }));
  if (!infos) infos = await analyzeAll(media);
  const tpl = templateById(id);
  const fill = autoFill(tpl, infos, tpl.track, 3);
  const spec = buildSpec(tpl, media, fill, {}, undefined, true, { url: (t: string) => `/app/music/${t}.aac`, size: { w: w0, h: h0 } });
  spec.bitrate = 900_000;
  const r = await renderReel(spec, media, {});
  if (!r) throw new Error('no file');
  const buf = new Uint8Array(await r.blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000) as unknown as number[]);
  return btoa(s);
};
w.previewReady = true;
