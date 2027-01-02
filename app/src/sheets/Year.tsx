import * as Sharing from 'expo-sharing';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, Text, View, ViewInstance } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { post } from '../community';
import { fmt, getLang, l3, LOCALE, t } from '../i18n';
import { exLabel, reviewYear, yearStats, type YearStats } from '../logic/social';
import { STD } from '../logic/strength';
import { SITE_HOST } from '../site';
import { useApp } from '../state';
import { colors, fonts } from '../theme';
import { Button, Card, Muted, Sheet, Small, Stack, useToast } from '../ui/kit';
import { Wordmark } from '../ui/Brand';
import { errText } from './Social';
import { yearImage, type YearText } from './yearImage';

// The numbers worth showing, biggest story first; empty ones are left out.
function rows(y: YearStats): [string, string][] {
  const out: [string, string][] = [];
  if (y.active) out.push([fmt(y.active), t('year.active')]);
  if (y.trainings) out.push([fmt(y.trainings), t('year.trainings')]);
  if (y.km) out.push([`${fmt(Math.round(y.km))} km`, t('year.km', { n: y.runs })]);
  if (y.bestStreak >= 2) out.push([t('year.days', { n: y.bestStreak }), t('year.streak')]);
  if (y.lift) out.push([STD[y.lift.key].reps ? `${y.lift.reps}×` : `${fmt(y.lift.kg)} kg`, t('year.lift', { ex: l3(STD[y.lift.key].t), reps: y.lift.reps })]);
  if (y.perfect) out.push([fmt(y.perfect), t('year.perfect')]);
  if (y.meals) out.push([fmt(y.meals), t('year.meals')]);
  if (y.kcal) out.push([fmt(y.kcal), t('year.kcal')]);
  if (y.topEx) out.push([exLabel(y.topEx.ex), t('year.topEx', { n: y.topEx.sets })]);
  if (y.topMonth) out.push([new Date(`${y.topMonth}-15T12:00:00`).toLocaleDateString(LOCALE[getLang()], { month: 'long' }), t('year.topMonth')]);
  out.push([t('lvl.level', { n: y.level }), t('year.level')]);
  return out;
}

export function YearSheet({ onClose }: { onClose: () => void }) {
  const { S, update } = useApp();
  const toast = useToast();
  const year = reviewYear();
  const y = useMemo(() => yearStats(S, year), [S, year]);
  const list = rows(y);
  // Almost nothing logged yet: the review turns into a Day One for the new year.
  const fresh = y.active < 3;
  const ref = useRef<ViewInstance>(null);
  const [busy, setBusy] = useState(false);
  const [posted, setPosted] = useState(false);
  const story: YearText = {
    kicker: t('year.kicker'), title: fresh ? t('year.freshT', { y: year + 1 }) : t('year.title', { y: year }),
    rows: fresh ? [[t('year.freshBig'), t('year.freshSub', { y: year + 1 })]] : list.slice(0, 5), end: `Day One ${year + 1}`, url: SITE_HOST,
  };
  useEffect(() => { if ((S.social?.yearSeen ?? 0) < year) update(d => { d.social = { ...d.social, yearSeen: year }; }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const share = async () => {
    setBusy(true);
    try {
      if (Platform.OS === 'web') {
        const blob = await yearImage(story);
        if (!blob) throw new Error('draw');
        const file = new File([blob], `oddo-${year}.png`, { type: 'image/png' });
        const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
        if (nav.canShare?.({ files: [file] })) {
          try { await nav.share({ files: [file], text: `${t('year.shareText', { y: year })} #ODDO` }); } catch (e) { if ((e as Error)?.name !== 'AbortError') throw e; }
        } else {
          const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 4000);
          toast(t('reward.saved'));
        }
      } else {
        const uri = await captureRef(ref, { format: 'png', width: 1080, height: 1920 });
        await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: story.title });
      }
    } catch { toast(t('reward.failed')); }
    setBusy(false);
  };
  const toFeed = async () => {
    setBusy(true);
    try {
      await post({ trophy: 'year', kicker: story.kicker, title: story.title, stats: story.rows.slice(0, 3).map(([v, l]) => [l, v] as [string, string]), lines: [] }, '', 'friends', 'year');
      setPosted(true); toast(t('com.posted'));
    } catch (e) { toast(errText(e)); }
    setBusy(false);
  };

  return (
    <Sheet visible title={t('year.sheet', { y: year })} onClose={onClose}>
      <Stack gap={14}>
        <Card style={{ borderColor: colors.accent, gap: 6 }}>
          <Text style={{ fontFamily: fonts.heavy, fontSize: 12, letterSpacing: 1.2, color: colors.accent }}>{story.kicker.toLocaleUpperCase(LOCALE[getLang()])}</Text>
          <Text style={{ fontFamily: fonts.display, fontSize: 40, color: colors.text }}>{story.title.toLocaleUpperCase(LOCALE[getLang()])}</Text>
          {fresh ? <Muted>{t('year.freshLead', { y: year + 1 })}</Muted> : null}
        </Card>
        {(fresh ? story.rows : list).map(([v, l], i) => (
          <Card key={i} style={{ gap: 2 }}>
            <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: fonts.display, fontSize: 44, color: i === 0 ? colors.accent : colors.text }}>{v}</Text>
            <Small>{l}</Small>
          </Card>
        ))}
        <Button label={t('year.share')} onPress={share} disabled={busy} />
        {!fresh ? <Button variant="ghost" label={posted ? t('com.posted') : t('year.toFeed')} onPress={toFeed} disabled={busy || posted} /> : null}
      </Stack>
      {Platform.OS !== 'web' ? <YearStory s={story} ref={ref} /> : null}
    </Sheet>
  );
}

// Off screen at 360×640, captured at 1080×1920 on the phone apps (same layout as the web canvas).
const YearStory = ({ s, ref }: { s: YearText; ref: React.Ref<ViewInstance> }) => (
  <View ref={ref} collapsable={false} pointerEvents="none" style={{ position: 'absolute', left: -2000, top: 0, width: 360, height: 640, backgroundColor: colors.bg, padding: 30 }}>
    <View style={{ position: 'absolute', right: -120, top: -60, width: 360, height: 360, borderRadius: 180, backgroundColor: colors.accent, opacity: 0.12 }} />
    <View style={{ marginTop: 26 }}><Wordmark height={24} /></View>
    <Text style={{ fontFamily: fonts.heavy, fontSize: 13, color: colors.accent, marginTop: 44 }}>{s.kicker.toUpperCase()}</Text>
    <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: fonts.display, fontSize: 56, color: colors.text }}>{s.title.toUpperCase()}</Text>
    <View style={{ marginTop: 26, gap: 14 }}>
      {s.rows.slice(0, 5).map(([v, l], i) => (
        <View key={i}>
          <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: fonts.display, fontSize: 44, lineHeight: 50, color: colors.text }}>{v}</Text>
          <Text style={{ fontFamily: fonts.semibold, fontSize: 13, color: colors.muted }}>{l}</Text>
        </View>
      ))}
    </View>
    <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 80, backgroundColor: colors.accent, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 30 }}>
      <Text style={{ fontFamily: fonts.display, fontSize: 30, color: colors.ink }}>{s.end.toUpperCase()}</Text>
      <Text style={{ fontFamily: fonts.heavy, fontSize: 12, color: colors.ink }}>{s.url}</Text>
    </View>
  </View>
);

// On Today in December and January, until opened once.
export function YearCard({ onOpen }: { onOpen: () => void }) {
  const { S } = useApp();
  const d = new Date(), year = reviewYear(d);
  if (S.example || !(d.getMonth() === 0 || (d.getMonth() === 11 && d.getDate() >= 15)) || (S.social?.yearSeen ?? 0) >= year) return null;
  // Someone who only just started has no year to look back on: no card that promises an empty review.
  if (yearStats(S, year).active < 3) return null;
  return (
    <Pressable accessibilityRole="button" onPress={onOpen}>
      <Card style={{ borderColor: colors.accent, gap: 4 }}>
        <Text style={{ fontFamily: fonts.heavy, fontSize: 12, letterSpacing: 1.2, color: colors.accent }}>{t('year.kicker').toLocaleUpperCase(LOCALE[getLang()])}</Text>
        <Text style={{ fontFamily: fonts.display, fontSize: 28, color: colors.text }}>{t('year.cardT', { y: year }).toLocaleUpperCase(LOCALE[getLang()])}</Text>
        <Small>{t('year.cardSub')}</Small>
      </Card>
    </Pressable>
  );
}
