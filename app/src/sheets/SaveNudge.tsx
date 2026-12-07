import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { account } from '../account';
import { t } from '../i18n';
import { dayNumber } from '../logic/day';
import { levelInfo } from '../logic/level';
import type { AppState } from '../logic/types';
import { useApp } from '../state';
import { colors, fonts } from '../theme';
import { Button, Card, Eyebrow, LinkButton, Small } from '../ui/kit';

// Right after the first entry: anonymous progress lives only in this one browser (or app install). Another browser,
// an in-app browser or the iPhone home screen starts empty, so we ask before anything is lost. Saving also gives us
// the email, the only way to reach web users without push. "Later" hides the card for one day.
const AGAIN_MS = 864e5;

// Anything the person typed or ticked themselves.
export function hasEntries(S: AppState) {
  return S.progress.length > 0 || S.strength.length > 0 || Object.values(S.log).some(l =>
    l.meals?.length || l.trained || l.walk || l.cardio?.length || Object.keys(l.sets || {}).length || Object.values(l.routines || {}).some(Boolean));
}
export function SaveNudge({ onSave }: { onSave: () => void }) {
  const { S, update } = useApp();
  const [anon, setAnon] = useState(false);
  const L = levelInfo(S);
  const due = !S.example && (hasEntries(S) || L.n >= 2 || dayNumber(S) >= 2) && (!S.saveAskedAt || Date.now() - S.saveAskedAt > AGAIN_MS);
  useEffect(() => { if (due) account().then(a => setAnon(!!a?.anonymous), () => {}); }, [due]);
  if (!due || !anon) return null;
  return (
    <Card style={{ gap: 10, borderColor: colors.accent }}>
      <Eyebrow>{t('save.eyebrow')}</Eyebrow>
      <Text style={{ fontFamily: fonts.heavy, fontSize: 20, color: colors.text }}>{L.n >= 2 ? t('save.title', { n: L.n }) : t('save.titleFirst')}</Text>
      <Small>{t('save.sub')}</Small>
      <View style={{ gap: 8, marginTop: 4 }}>
        <Button label={t('save.cta')} onPress={onSave} />
        <LinkButton label={t('save.later')} onPress={() => update(d => { d.saveAskedAt = Date.now(); })} />
      </View>
    </Card>
  );
}
