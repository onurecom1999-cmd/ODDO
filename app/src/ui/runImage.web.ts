import { colors } from '../theme';
import { px, py, tileUrl, TILE_CREDIT } from './RouteMap';
import { BRAND_GREY, WORD_BAR, WORD_DO, WORD_OD, WORD_VB } from './brandPaths';
import { centreTop, LOGO_TOP, ROUTE_BOX_CENTRED, ROW, RunShareData, RunStyle, SH, Stat, SW } from './runShareData';

const load = (src: string, cors = false) => new Promise<HTMLImageElement | null>(r => {
  const i = new Image(); if (cors) i.crossOrigin = 'anonymous';
  i.onload = () => r(i); i.onerror = () => r(null); i.src = src;
});

// Fits the route into a box: world pixels → canvas pixels.
function fitRoute(route: [number, number][], box: { x: number; y: number; w: number; h: number }) {
  const xs = route.map(p => px(p[1])), ys = route.map(p => py(p[0]));
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const k = Math.min(box.w / Math.max(x1 - x0, 1e-7), box.h / Math.max(y1 - y0, 1e-7));
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const at = (i: number) => [box.x + box.w / 2 + (xs[i] - cx) * k, box.y + box.h / 2 + (ys[i] - cy) * k] as const;
  return { k, cx, cy, at };
}

function line(g: CanvasRenderingContext2D, pts: (readonly [number, number])[], width: number, color: string, glow?: string) {
  if (pts.length < 2) return;
  g.save(); g.lineJoin = 'round'; g.lineCap = 'round';
  if (glow) { g.shadowColor = glow; g.shadowBlur = 24; }
  g.strokeStyle = color; g.lineWidth = width; g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke(); g.restore();
}

// "6,31" big + " km" small; shrinks to fit `max` width. align: 'left' | 'center' at x.
function value(g: CanvasRenderingContext2D, s: Stat, x: number, y: number, size: number, max: number, align: 'left' | 'center') {
  let big = size;
  const measure = () => { g.font = `${big}px Anton_400Regular`; const a = g.measureText(s.value).width; g.font = `${Math.round(big * 0.36)}px Inter_800ExtraBold`; return a + (s.unit ? g.measureText(` ${s.unit}`).width : 0); };
  let w = measure();
  while (w > max && big > 40) { big -= 4; w = measure(); }
  let left = align === 'center' ? x - w / 2 : x;
  g.textAlign = 'left';
  g.font = `${big}px Anton_400Regular`; g.fillStyle = colors.text; g.fillText(s.value, left, y);
  left += g.measureText(s.value).width;
  if (s.unit) { g.font = `${Math.round(big * 0.36)}px Inter_800ExtraBold`; g.fillText(` ${s.unit}`, left, y); }
}

// The ODDO wordmark "Zwei Hälften" (grey OD, lime bar, white DO), drawn from the same paths as the app's logo.
// y is where the letters stand (like a text baseline), size roughly the old font size.
function logo(g: CanvasRenderingContext2D, x: number, y: number, size: number, align: 'left' | 'center') {
  const [vx, vy, vw, vh] = WORD_VB;
  const h = size * 0.9, s = h / vh, w = vw * s;
  const left = align === 'center' ? x - w / 2 : x, top = y - h * 0.9;
  g.save();
  g.translate(left, top); g.scale(s, s); g.translate(-vx, -vy);
  g.fillStyle = BRAND_GREY; g.fill(new Path2D(WORD_OD));
  g.fillStyle = colors.accent; g.fillRect(WORD_BAR[0], WORD_BAR[1], WORD_BAR[2], WORD_BAR[3]);
  g.fillStyle = colors.text; g.fill(new Path2D(WORD_DO));
  g.restore();
}

// The street map behind the route: whole zoom level, tiles scaled up to the exact fit (between 1× and 2×).
async function tiles(g: CanvasRenderingContext2D, f: ReturnType<typeof fitRoute>, box: { x: number; y: number; w: number; h: number }) {
  const z = Math.max(3, Math.min(17, Math.floor(Math.log2(f.k))));
  const s = f.k / 2 ** z, T = 256 * s;
  const left = f.cx * 2 ** z - (box.x + box.w / 2) / s, top = f.cy * 2 ** z - (box.y + box.h / 2) / s;
  const n = 2 ** z, jobs: Promise<void>[] = [];
  for (let tx = Math.floor(left / 256); tx <= Math.floor((left + SW / s) / 256); tx++) {
    for (let ty = Math.max(0, Math.floor(top / 256)); ty <= Math.min(n - 1, Math.floor((top + SH / s) / 256)); ty++) {
      const u = tileUrl(z, ((tx % n) + n) % n, ty);
      if (u) jobs.push(load(u, true).then(img => { if (img) g.drawImage(img, (tx * 256 - left) * s, (ty * 256 - top) * s, T + 1, T + 1); }));
    }
  }
  await Promise.all(jobs);
}

const spaced = (s: string) => s.split('').join(String.fromCharCode(8202));

// The story image (1080×1920 PNG) drawn on a canvas. Returns null if the browser cannot draw it.
export async function runImage(d: RunShareData, style: RunStyle): Promise<Blob | null> {
  const cv = document.createElement('canvas'); cv.width = SW; cv.height = SH;
  const g = cv.getContext('2d'); if (!g) return null;
  try { await Promise.all(['120px Anton_400Regular', '34px Inter_800ExtraBold', '30px Inter_700Bold'].map(f => document.fonts.load(f))); } catch {}
  const centred = style !== 'map';
  // mix: the whole map at 50 % over the photo (or over nothing, so a photo can go underneath in the story).
  const mix = style === 'mix';
  const box = mix ? { x: 160, y: 1220, w: 760, h: 230 } : centred ? ROUTE_BOX_CENTRED : { x: 120, y: 240, w: 840, h: 820 };
  const f = d.route.length > 1 ? fitRoute(d.route, box) : null;

  if (style === 'map') {
    g.fillStyle = '#1b1b19'; g.fillRect(0, 0, SW, SH);
    if (f) await tiles(g, f, box);
    g.fillStyle = 'rgba(11,11,10,0.2)'; g.fillRect(0, 0, SW, SH);
    const gr = g.createLinearGradient(0, 1000, 0, 1400); gr.addColorStop(0, 'rgba(11,11,10,0)'); gr.addColorStop(1, 'rgba(11,11,10,0.95)');
    g.fillStyle = gr; g.fillRect(0, 1000, SW, SH - 1000);
  } else if (mix) {
    const img = d.img ? await load(d.img) : null;
    if (img) { const sc = Math.max(SW / img.width, SH / img.height); g.drawImage(img, (SW - img.width * sc) / 2, (SH - img.height * sc) / 2, img.width * sc, img.height * sc); }
    if (f) {
      const layer = document.createElement('canvas'); layer.width = SW; layer.height = SH;
      const lg = layer.getContext('2d');
      if (lg) { lg.fillStyle = '#1b1b19'; lg.fillRect(0, 0, SW, SH); await tiles(lg, f, box); g.save(); g.globalAlpha = 0.5; g.drawImage(layer, 0, 0); g.restore(); }
    }
    if (img) { g.fillStyle = 'rgba(0,0,0,0.15)'; g.fillRect(0, 0, SW, SH); }
  } else if (style === 'photo') {
    g.fillStyle = colors.bg; g.fillRect(0, 0, SW, SH);
    const img = d.img ? await load(d.img) : null;
    if (img) { const sc = Math.max(SW / img.width, SH / img.height); g.drawImage(img, (SW - img.width * sc) / 2, (SH - img.height * sc) / 2, img.width * sc, img.height * sc); }
    g.fillStyle = 'rgba(0,0,0,0.38)'; g.fillRect(0, 0, SW, SH);
  }

  if (f) line(g, d.route.map((_, i) => f.at(i)), mix ? 14 : 12, colors.accent, style === 'map' || mix ? 'rgba(212,255,58,0.55)' : undefined);

  g.save();
  if (centred) {
    // Like the reference: numbers stacked in the middle, route under them, the mark below.
    g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 16;
    let y = centreTop(d.stats.length);
    for (const s of d.stats) {
      g.font = '30px Inter_800ExtraBold'; g.fillStyle = colors.accent; g.textAlign = 'center';
      g.fillText(spaced(s.label.toUpperCase()), SW / 2, y);
      value(g, s, SW / 2, y + 122, 116, SW - 200, 'center');
      y += ROW;
    }
    logo(g, SW / 2, LOGO_TOP + 100, 104, 'center');
    g.textAlign = 'center'; g.font = '28px Inter_700Bold'; g.fillStyle = 'rgba(244,244,239,0.8)'; g.fillText(d.host, SW / 2, LOGO_TOP + 150);
  } else {
    const L = 80;
    g.textAlign = 'left'; g.font = '32px Inter_800ExtraBold'; g.fillStyle = colors.accent; g.fillText(spaced(d.kicker), L, 1290);
    d.stats.forEach((s, i) => {
      const x = L + (i % 2) * 460, y = 1380 + Math.floor(i / 2) * 190;
      g.font = '28px Inter_700Bold'; g.fillStyle = colors.muted; g.fillText(s.label.toUpperCase(), x, y);
      value(g, s, x, y + 100, 92, 420, 'left');
    });
    logo(g, L, 1850, 80, 'left');
    g.textAlign = 'right'; g.font = '30px Inter_700Bold'; g.fillStyle = colors.muted; g.fillText(d.host, SW - L, 1842);
    g.font = '22px Inter_700Bold'; g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillText(TILE_CREDIT, SW - 24, 40);
  }
  g.restore();

  try { return await new Promise(r => cv.toBlob(b => r(b), 'image/png')); } catch { return null; }
}
