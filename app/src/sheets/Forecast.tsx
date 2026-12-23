import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, Text, View } from 'react-native';
import { AiError, forecastImage } from '../ai';
import { fmt1, t } from '../i18n';
import { dayKey } from '../logic/day';
import { forecastThisWeek, projection } from '../logic/forecast';
import { pickPhoto, shrink } from '../media';
import { useTier } from '../pro';
import { useApp } from '../state';
import { colors, fonts } from '../theme';
import { Button, Eyebrow, H2, Muted, Row, Sheet, Small, Stack } from '../ui/kit';

function errorText(e: unknown) {
  const c = e instanceof AiError ? e.code : 'failed';
  return t(`fc.err.${c === 'no_food' ? 'no_person' : c}` as any);
}

// Close the day with a photo and see a realistic preview of yourself after six more weeks like this (Pro and Ultimate).
export function ForecastSheet({ onClose, onPro }: { onClose: () => void; onPro: () => void }) {
  const { S, update } = useApp();
  const [tier] = useTier();
  const p = projection(S);
  const [ok, setOk] = useState(false);
  const [before, setBefore] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const last = S.forecast;
  const change = p.kg < -0.4 ? t('fc.lose', { n: fmt1(-p.kg) }) : p.kg > 0.4 ? t('fc.gain', { n: fmt1(p.kg) }) : t('fc.same');

  const go = async (from: 'camera' | 'library') => {
    const picked = await pickPhoto(from);
    if (!picked) return;
    setError('');
    const img = await shrink(picked, 1024, 0.85);
    setBefore(img); setLoading(true);
    try {
      const raw = await forecastImage(img, { kg: p.kg, trainings: p.trainings, goal: S.profile?.goal || 'fit' });
      let after = raw;
      try { after = await shrink({ uri: raw, width: 4000, height: 4000 }, 720, 0.8); } catch {}
      const small = await shrink(picked, 720, 0.8);
      update(d => { d.forecast = { date: dayKey(), before: small, after, kg: p.kg }; });
    } catch (e) { setError(errorText(e)); }
    setLoading(false);
  };

  const pair = (a: string, b: string) => (
    <Row style={{ gap: 8 }}>
      {[{ src: a, label: t('fc.now') }, { src: b, label: t('fc.six') }].map(x => (
        <View key={x.label} style={{ flex: 1, gap: 6 }}>
          <Image source={{ uri: x.src }} style={{ width: '100%', aspectRatio: 3 / 4, borderRadius: 14, backgroundColor: colors.surface2 }} resizeMode="cover" accessibilityLabel={x.label} />
          <Text style={{ color: colors.text, fontFamily: fonts.bold, fontSize: 13, textAlign: 'center' }}>{x.label}</Text>
        </View>
      ))}
    </Row>
  );

  return (
    <Sheet visible title={t('fc.title')} onClose={onClose}>
      {last && !loading ? (
        <Stack gap={10}>
          {pair(last.before, last.after)}
          <Small style={{ textAlign: 'center' }}>{t('fc.disclaimer')}</Small>
        </Stack>
      ) : null}
      {loading ? <Stack gap={10}>{before ? <Image source={{ uri: before }} style={{ width: '100%', height: 220, borderRadius: 14 }} resizeMode="contain" /> : null}<Row><ActivityIndicator color={colors.accent} /><Muted>{t('fc.making')}</Muted></Row></Stack> : null}
      {!loading ? (
        <Stack gap={14}>
          <View style={{ gap: 4 }}>
            <Eyebrow>{t('fc.eyebrow')}</Eyebrow>
            <H2>{change}</H2>
            <Small>{p.estimated ? t('fc.basisGoal') : t('fc.basis', { n: fmt1(p.trainings) })}</Small>
          </View>
          {tier === 'free' ? (
            <>
              <Muted>{t('fc.proOnly')}</Muted>
              <Button label={t('trend.unlock')} onPress={onPro} />
            </>
          ) : forecastThisWeek(S) && tier === 'pro' && last ? (
            <Muted>{t('fc.again')}</Muted>
          ) : (
            <>
              <Muted>{t('fc.intro')}</Muted>
              <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: ok }} aria-checked={ok} onPress={() => setOk(!ok)} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
                <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 1, borderColor: ok ? colors.accent : colors.line, backgroundColor: ok ? colors.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                  {ok ? <Text style={{ color: colors.ink, fontFamily: fonts.heavy, fontSize: 13 }}>✓</Text> : null}
                </View>
                <Small style={{ flex: 1, color: colors.text }}>{t('fc.consent')}</Small>
              </Pressable>
              <Button label={t('fc.take')} disabled={!ok} onPress={() => go('camera')} />
              <Button variant="ghost" label={t('fc.pick')} disabled={!ok} onPress={() => go('library')} />
              <Small>{t('fc.tip')}</Small>
            </>
          )}
          {error ? <Muted>{error}</Muted> : null}
          {error === t('fc.err.upgrade') ? <Button variant="ghost" small label={t('pro.cta')} onPress={onPro} /> : null}
        </Stack>
      ) : null}
    </Sheet>
  );
}
