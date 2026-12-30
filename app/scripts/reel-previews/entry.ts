// Page script for scripts/render-reel-previews.mjs: cuts one sample reel per template from ODDO's sample clips.
import { analyzeAll } from '../../src/reel/analyze';
import { renderReel } from '../../src/reel/engine';
import { samplesFor } from '../../src/reel/samples';
import { autoFill, buildSpec, templateById } from '../../src/reel/templates';
import type { ClipInfo, ReelMedia } from '../../src/reel/types';

const w = window as any;
const infoOf = new Map<string, ClipInfo>();
w.renderPreview = async (id: string, _clips: string[], w0: number, h0: number) => {
  const names = samplesFor(id);
  const media: ReelMedia[] = names.map(n => ({ uri: `/app/reels/clips/${n}.mp4`, kind: 'video' as const }));
  const missing = names.filter(n => !infoOf.has(n));
  if (missing.length) (await analyzeAll(missing.map(n => ({ uri: `/app/reels/clips/${n}.mp4`, kind: 'video' as const })))).forEach((x, i) => infoOf.set(missing[i], x));
  const infos = names.map(n => infoOf.get(n)!);
  const tpl = templateById(id);
  const fill = autoFill(tpl, infos, tpl.track, 3);
  const spec = buildSpec(tpl, media, fill, {}, undefined, false, { url: (t: string) => `/app/music/${t}.aac`, size: { w: w0, h: h0 } });
  spec.bitrate = 900_000;
  const r = await renderReel(spec, media, {});
  if (!r) throw new Error('no file');
  const buf = new Uint8Array(await r.blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000) as unknown as number[]);
  return btoa(s);
};
w.previewReady = true;
