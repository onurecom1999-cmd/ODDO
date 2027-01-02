import { colors } from '../theme';
import { BRAND_GREY_WORD, WORD_BAR, WORD_DO, WORD_OD, WORD_VB } from '../ui/brandPaths';
import type { YearText } from './yearImage';
export type { YearText };

// 1080×1920 story: "My 2026 with ODDO", up to five big numbers, the Day One line and the address.
export async function yearImage(s: YearText): Promise<Blob | null> {
  const W = 1080, H = 1920, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!;
  try { await Promise.all(['64px Anton_400Regular', '34px Inter_800ExtraBold', '40px Inter_600SemiBold'].map(f => document.fonts.load(f))); } catch {}
  g.fillStyle = colors.bg; g.fillRect(0, 0, W, H);
  const gr = g.createRadialGradient(W * 0.85, H * 0.12, 10, W * 0.85, H * 0.12, W * 1.1);
  gr.addColorStop(0, 'rgba(212,255,58,0.32)'); gr.addColorStop(1, 'rgba(212,255,58,0)');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  { const k = 72 / WORD_VB[3]; g.save(); g.translate(90 - WORD_VB[0] * k, 170 - WORD_VB[1] * k); g.scale(k, k);
    g.fillStyle = BRAND_GREY_WORD; g.fill(new Path2D(WORD_OD)); g.fillStyle = colors.accent; g.fillRect(WORD_BAR[0], WORD_BAR[1], WORD_BAR[2], WORD_BAR[3]);
    g.fillStyle = colors.text; g.fill(new Path2D(WORD_DO)); g.restore(); }
  g.fillStyle = colors.accent; g.font = '40px Inter_800ExtraBold'; g.fillText(s.kicker.toUpperCase(), 90, 380);
  let size = 170; g.font = `${size}px Anton_400Regular`;
  while (g.measureText(s.title.toUpperCase()).width > W - 180 && size > 80) { size -= 6; g.font = `${size}px Anton_400Regular`; }
  g.fillStyle = colors.text; g.fillText(s.title.toUpperCase(), 90, 380 + size + 10);
  let y = 380 + size + 150;
  for (const [v, l] of s.rows.slice(0, 5)) {
    g.fillStyle = colors.text; g.font = '150px Anton_400Regular';
    let vs = 150; while (g.measureText(v).width > W - 180 && vs > 60) { vs -= 6; g.font = `${vs}px Anton_400Regular`; }
    g.fillText(v, 90, y);
    g.fillStyle = colors.muted; g.font = '42px Inter_600SemiBold'; g.fillText(l, 90, y + 60);
    y += 235;
  }
  g.fillStyle = colors.accent; g.fillRect(0, H - 240, W, 240);
  g.fillStyle = colors.ink; g.font = '96px Anton_400Regular'; g.fillText(s.end.toUpperCase(), 90, H - 110);
  g.font = '36px Inter_800ExtraBold'; g.textAlign = 'right'; g.fillText(s.url, W - 90, H - 118);
  return new Promise(r => cv.toBlob(b => r(b), 'image/png'));
}
