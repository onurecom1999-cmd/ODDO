import * as Sharing from 'expo-sharing';
import { useEffect, useRef, useState } from 'react';
import { Image, Platform, Text, View, ViewInstance } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import Svg, { Polyline } from 'react-native-svg';
import { hideEnds } from '../gps';
import { pickPhoto, shrink } from '../media';
import { fmt, getLang, Key, LOCALE, t } from '../i18n';
import { cardioName, pace } from '../logic/day';
import type { AppState, Cardio } from '../logic/types';
import { SITE_HOST } from '../site';
import { colors, fonts } from '../theme';
import { Wordmark } from './Brand';
import { Button, Chip, LinkButton, Row, Sheet, Small, Stack, useToast } from './kit';
import { px, py, RouteMap } from './RouteMap';
import { runImage } from './runImage';
import { centreTop, LOGO_TOP, ROUTE_BOX_CENTRED, ROW, RunShareData, RunStyle, SH, SW, Stat } from './runShareData';

// 31:10 or 1:05:40, from the exact seconds when the run was recorded live.
const clockOf = (sec: number) => {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), x = Math.round(sec % 60);
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`;
};

export function shareData(c: Cardio): RunShareData {
  const when = new Date(c.at || Date.now()).toLocaleDateString(LOCALE[getLang()], { weekday: 'short', day: 'numeric', month: 'short' });
  const up = (s: string) => s.toLocaleUpperCase(LOCALE[getLang()]);
  const sec = c.sec || c.min * 60;
  const p = c.sec && c.km ? pace({ type: c.type, km: c.km, min: c.sec / 60 }) : pace(c);
  const stats: Stat[] = [];
  if (c.km) stats.push({ label: t('share.distance'), value: fmt(c.km, 2), unit: 'km' });
  if (p) stats.push(p.unit === 'km/h' ? { label: t('live.avgSpeed'), value: p.value, unit: 'km/h' } : { label: t('share.pace'), value: p.value, unit: '/km' });
  stats.push({ label: t('live.time'), value: clockOf(sec), unit: '' });
  stats.push({ label: t('live.kcal'), value: fmt(c.kcal), unit: 'kcal' });
  return { route: hideEnds(c.route || []), kicker: up(`${cardioName(c)} · ${when}`), stats, img: c.img, host: SITE_HOST };
}

// Keeps a photo picked on the share screen with the saved run (found by its start time).
export function setRunPhoto(d: AppState, run: Cardio, img: string) {
  for (const l of Object.values(d.log)) { const c = l.cardio.find(x => x.at && x.at === run.at); if (c) { c.img = img; return; } }
}

// After a run (and from the activity): the story image in three looks, shared to Instagram, TikTok, WhatsApp …
export function RunShare({ c, onClose, saved, onPhoto }: { c: Cardio; onClose: () => void; saved?: boolean; onPhoto?: (img: string) => void }) {
  const toast = useToast();
  // A photo picked here is kept sharp (full story height) for the image; the run itself keeps a small copy.
  const [img, setImg] = useState(c.img);
  const d = shareData({ ...c, img });
  // The photo look is always offered: without a photo yet, tapping it opens the picker, like Strava's "add photo".
  // mix (the whole map at 50 % over the photo) is ODDO's own look and comes first when there is a route.
  const route = d.route.length > 1;
  const styles: RunStyle[] = [...(route ? ['mix' as const] : []), ...(img ? ['photo' as const] : []), ...(route ? ['map' as const] : []), 'clean', ...(img ? [] : ['photo' as const])];
  const [style, setStyle] = useState<RunStyle>(route ? 'mix' : img ? 'photo' : styles[0]);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState('');
  const [w, setW] = useState(0);
  const ref = useRef<ViewInstance>(null);
  const web = Platform.OS === 'web';
  const pick = async () => {
    try {
      const p = await pickPhoto('library');
      if (!p) return;
      const big = await shrink(p, 1920, 0.85);
      setImg(big); setStyle('photo');
      if (onPhoto) onPhoto(await shrink(p, 720, 0.7));
    } catch { toast(t('reward.failed')); }
  };

  // On the web the preview is the real image, drawn the same way as the one that gets shared.
  useEffect(() => {
    if (!web) return;
    let live = true, url = '';
    setPreview('');
    runImage(d, style).then(b => { if (b && live) { url = URL.createObjectURL(b); setPreview(url); } });
    return () => { live = false; if (url) setTimeout(() => URL.revokeObjectURL(url), 1000); };
  }, [style, img]);

  const share = async () => {
    setBusy(true);
    try {
      if (web) {
        const blob = await runImage(d, style);
        if (!blob) throw new Error('draw');
        const name = `oddo-${c.type}-${(c.at || '').slice(0, 10) || 'run'}.png`;
        const file = new File([blob], name, { type: 'image/png' });
        const nav = navigator as Navigator & { canShare?: (x: ShareData) => boolean };
        if (nav.canShare?.({ files: [file] })) {
          try { await nav.share({ files: [file] }); } catch (e) { if ((e as Error)?.name !== 'AbortError') throw e; }
        } else {
          const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 4000);
          toast(t('reward.saved'));
        }
      } else {
        const uri = await captureRef(ref, { format: 'png', width: SW, height: SH });
        await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: t('share.title') });
      }
    } catch { toast(t('reward.failed')); }
    setBusy(false);
  };

  const pw = Math.min(w, 300), ph = (pw * SH) / SW;
  return (
    <Sheet visible title={saved ? t('share.saved') : t('share.title')} onClose={onClose}>
      <Stack gap={16}>
        {saved ? <Small style={{ textAlign: 'center' }}>{t('share.savedSub')}</Small> : null}
        <Row style={{ gap: 6, flexWrap: 'wrap' }}>{styles.map(x => <Chip key={x} label={x === 'photo' && !img ? t('share.addPhoto') : t(`share.${x}` as Key)} on={style === x} onPress={() => (x === 'photo' && !img ? pick() : setStyle(x))} style={{ flexGrow: 1, flexBasis: styles.length > 3 ? '46%' : 0, alignItems: 'center', paddingHorizontal: 4 }} />)}</Row>
        <View onLayout={e => setW(e.nativeEvent.layout.width)} style={{ alignItems: 'center' }}>
          {pw ? (
            // Checkerboard behind the transparent look, so you can see what is see-through.
            <View style={{ width: pw, height: ph, borderRadius: 18, overflow: 'hidden', backgroundColor: style === 'clean' || (style === 'mix' && !img) ? '#3a3a36' : colors.surface2 }}>
              {style === 'clean' || (style === 'mix' && !img) ? <Checker w={pw} h={ph} /> : null}
              {web ? (preview ? <Image testID="run-share-preview" source={{ uri: preview }} style={{ width: pw, height: ph }} /> : null)
                : <View ref={ref} collapsable={false}><Story d={d} style={style} w={pw} /></View>}
            </View>
          ) : null}
        </View>
        {style === 'clean' || (style === 'mix' && !img) ? <Small style={{ textAlign: 'center' }}>{t('share.cleanHint')}</Small> : null}
        {style === 'mix' ? <LinkButton label={img ? t('run.photoChange') : t('share.addPhoto')} onPress={pick} style={{ alignSelf: 'center' }} /> : null}
        {style === 'photo' && img ? <LinkButton label={t('run.photoChange')} onPress={pick} style={{ alignSelf: 'center' }} /> : null}
        <Button label={busy ? '…' : t('share.cta')} onPress={share} disabled={busy} />
      </Stack>
    </Sheet>
  );
}

function Checker({ w, h }: { w: number; h: number }) {
  const s = 14, cells = [];
  for (let y = 0; y < h / s; y++) for (let x = 0; x < w / s; x++) if ((x + y) % 2) cells.push(<View key={`${x}.${y}`} style={{ position: 'absolute', left: x * s, top: y * s, width: s, height: s, backgroundColor: '#2c2c29' }} />);
  return <View style={{ position: 'absolute', left: 0, top: 0, width: w, height: h }}>{cells}</View>;
}

// The phone apps' version of the image: the same layout as views, captured at 1080×1920.
function Story({ d, style, w }: { d: RunShareData; style: RunStyle; w: number }) {
  const k = w / SW, h = (w * SH) / SW;
  const centred = style !== 'map';
  const box = centred ? ROUTE_BOX_CENTRED : { x: 120, y: 260, w: 840, h: 820 };
  let pts = '';
  if (d.route.length > 1 && centred && style !== 'mix') {
    const xs = d.route.map(p => px(p[1])), ys = d.route.map(p => py(p[0]));
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const f = Math.min(box.w / Math.max(x1 - x0, 1e-7), box.h / Math.max(y1 - y0, 1e-7));
    pts = xs.map((x, i) => `${((box.x + box.w / 2 + (x - (x0 + x1) / 2) * f) * k).toFixed(1)},${((box.y + box.h / 2 + (ys[i] - (y0 + y1) / 2) * f) * k).toFixed(1)}`).join(' ');
  }
  const sh = { textShadowColor: centred ? 'rgba(0,0,0,0.5)' : 'transparent', textShadowRadius: 10 };
  const Value = ({ s, size }: { s: Stat; size: number }) => (
    <Text numberOfLines={1} adjustsFontSizeToFit style={[sh, { fontFamily: fonts.display, fontSize: size * k, color: colors.text }]}>
      {s.value}{s.unit ? <Text style={{ fontFamily: fonts.bold, fontSize: size * 0.36 * k, color: colors.text }}> {s.unit}</Text> : null}
    </Text>
  );
  const Logo = ({ size }: { size: number }) => <Wordmark height={size * 0.9 * k} />;
  return (
    <View style={{ width: w, height: h }}>
      {style === 'mix' ? <View style={{ position: 'absolute', width: w, height: h, opacity: 0.5 }}><RouteMap points={d.route} height={h} round={0} /></View> : null}
      {style === 'map' ? <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 1150 * k }}><RouteMap points={d.route} height={1150 * k} round={0} /></View> : null}
      {(style === 'photo' || style === 'mix') && d.img ? <Image source={{ uri: d.img }} resizeMode="cover" style={{ position: 'absolute', width: w, height: h }} /> : null}
      {style === 'photo' ? <View style={{ position: 'absolute', width: w, height: h, backgroundColor: 'rgba(0,0,0,0.38)' }} /> : null}
      {style === 'map' ? <View style={{ position: 'absolute', left: 0, right: 0, top: 1060 * k, bottom: 0, backgroundColor: 'rgba(11,11,10,0.85)' }} /> : null}
      {pts ? <Svg width={w} height={h} style={{ position: 'absolute' }}><Polyline points={pts} fill="none" stroke={colors.accent} strokeWidth={12 * k} strokeLinejoin="round" strokeLinecap="round" /></Svg> : null}
      {centred ? (
        <View style={{ position: 'absolute', left: 0, right: 0, top: (centreTop(d.stats.length) - 20) * k, alignItems: 'center' }}>
          {d.stats.map(s => (
            <View key={s.label} style={{ alignItems: 'center', height: ROW * k }}>
              <Text style={[sh, { fontFamily: fonts.bold, fontSize: 30 * k, letterSpacing: 4 * k, color: colors.accent }]}>{s.label.toUpperCase()}</Text>
              <Value s={s} size={116} />
            </View>
          ))}
        </View>
      ) : null}
      {centred ? <View style={{ position: 'absolute', left: 0, right: 0, top: LOGO_TOP * k, alignItems: 'center' }}><Logo size={104} /><Text style={[sh, { fontFamily: fonts.bold, fontSize: 28 * k, color: colors.text, opacity: 0.8 }]}>{d.host}</Text></View> : null}
      {style === 'map' ? (
        <View style={{ position: 'absolute', left: 80 * k, right: 80 * k, top: 1260 * k }}>
          <Text style={{ fontFamily: fonts.bold, fontSize: 32 * k, color: colors.accent, letterSpacing: 3 * k }}>{d.kicker}</Text>
          <Row style={{ marginTop: 24 * k, flexWrap: 'wrap' }}>
            {d.stats.map(s => (
              <View key={s.label} style={{ width: '50%', marginBottom: 24 * k }}>
                <Text style={{ fontFamily: fonts.bold, fontSize: 28 * k, color: colors.muted }}>{s.label.toUpperCase()}</Text>
                <Value s={s} size={92} />
              </View>
            ))}
          </Row>
          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}><Logo size={80} /><Text style={{ fontFamily: fonts.bold, fontSize: 30 * k, color: colors.muted }}>{d.host}</Text></Row>
        </View>
      ) : null}
    </View>
  );
}
