// Renders one short sample reel per template (no text, music on) into app/public/reels/<id>.mp4 + <id>.jpg.
// Needs the site built and served (scripts/build-site.sh, then a static server on :8099 for /app/music),
// and ODDO's sample clips in app/public/reels/clips/*.mp4.   node scripts/render-reel-previews.mjs
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const res = await build({ entryPoints: [join(app, 'scripts/reel-previews/entry.ts')], bundle: true, format: 'iife', write: false, define: { 'process.env.EXPO_PUBLIC_SITE': '""' } });
const site = join(app, '..', 'site', 'app');
writeFileSync(join(site, 'preview-render.html'), `<!doctype html><html><body style="margin:0;background:#000"><script>${res.outputFiles[0].text}</script></body></html>`);
const clips = readdirSync(join(app, 'public/reels/clips')).filter(f => f.endsWith('.mp4')).sort().map(f => `/app/reels/clips/${f}`);
const ids = process.argv.slice(2).length ? process.argv.slice(2) : (await import(join(app, 'scripts/reel-previews/ids.mjs'))).default;
const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage();
p.on('pageerror', e => console.log('PAGEERR', e.message));
await p.goto('http://localhost:8099/app/preview-render.html');
for (const id of ids) {
  const b64 = await p.evaluate(([i, c]) => window.renderPreview(i, c, 360, 640), [id, clips]);
  const raw = join(app, 'public/reels', `${id}.raw.mp4`), out = join(app, 'public/reels', `${id}.mp4`);
  writeFileSync(raw, Buffer.from(b64, 'base64'));
  // Tiles play muted and small: 270x480, no sound, fast start.
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', raw, '-an', '-vf', 'scale=270:480', '-c:v', 'libx264', '-profile:v', 'main', '-crf', '30', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out]);
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-ss', '1.2', '-i', raw, '-frames:v', '1', '-vf', 'scale=360:640', '-q:v', '5', join(app, 'public/reels', `${id}.jpg`)]);
  unlinkSync(raw);
  console.log(id, Math.round(statSync(out).size / 1024), 'KB');
}
await b.close();
