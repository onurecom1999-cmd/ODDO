import { useEffect, useState } from 'react';
import { InAppWarn } from '../ui/InAppWarn';
import { Pressable, Text, View } from 'react-native';
import { fmt, t, Key, LANGS, Lang, getLang, setLang } from '../i18n';
import { rulePlan } from '../logic/build';
import type { Goal, Profile, Style } from '../logic/plan';
import { defaultRoutines, ROUTINES } from '../logic/routines';
import { useApp } from '../state';
import { RoleCards } from '../ui/RoleCards';
import { Icon, IconName } from '../ui/icons';
import { setStartCode } from '../sheets/Studio';
import { startTrial } from '../pro';
import { colors, fonts } from '../theme';
import { Bold, Button, Chip, Chips, Eyebrow, Field, H2, LinkButton, Muted, Row, Screen, Small, Stack, useToast } from '../ui/kit';

const GOALS: Goal[] = ['lose', 'muscle', 'fit', 'skill'];
const STYLES: Style[] = ['gym', 'home', 'cali', 'kb'];

// The quick start asks only what the first plan cannot do without: the goal and where the person trains.
// Everything else starts from typical values and is asked later, when it matters (body details for an exact calorie target).
export function quickProfile(goal: Goal, style: Style, name: string): Profile {
  return {
    name: name.trim(), goal, style,
    ...(style === 'gym' ? { exp: 0 } : { test: { push: 1, pull: 1, legs: 1, core: 1 } }),
    days: 3, minutes: 45, fails: [], weak: [], routines: defaultRoutines([]),
    sex: 'x', age: 30, height: 172, weight: 75, why: '', estimated: true,
  };
}

export function Onboarding({ onExample, onLogin, start }: { onExample: () => void; onLogin: () => void; start?: 'intake' }) {
  const { update, S } = useApp();
  const toast = useToast();
  const [phase, setPhase] = useState<'intro' | 'quick'>(start ? 'quick' : 'intro');
  const [goal, setGoal] = useState<Goal>();
  const [style, setStyle] = useState<Style>();
  const [name, setName] = useState('');
  const [, force] = useState(0);
  const [more, setMore] = useState(false);

  // Someone who stopped halfway through the old, longer intake already has a plan: let them in.
  useEffect(() => { if (S.profile && S.plan && !S.onboarded) update(d => { d.onboarded = true; }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const go = () => {
    if (!goal || !style) return;
    const profile = quickProfile(goal, style, name);
    startTrial().catch(() => {});
    update(d => {
      d.profile = profile;
      d.plan = rulePlan(profile);
      d.routines = profile.routines.map(id => ({ id, when: ROUTINES.find(r => r.id === id)!.when }));
      d.startedAt = new Date().toISOString();
      d.lang = getLang();
      d.onboarded = true;
    });
    toast(t('quick.gift'));
  };

  if (phase === 'intro') {
    const toQuick = () => { update(d => { d.asked = true; }); setPhase('quick'); };
    return (
      <Screen>
        <Row style={{ justifyContent: 'space-between', paddingVertical: 10 }}>
          <Logo />
          <Row style={{ gap: 6 }}>{LANGS.map(l => <LangPill key={l} l={l} onPick={() => force(n => n + 1)} />)}</Row>
        </Row>
        <Stack gap={20} style={{ paddingTop: 18 }}>
          <InAppWarn />
          <Text style={{ fontFamily: fonts.display, fontSize: 64, lineHeight: 64, color: colors.text, textTransform: 'uppercase' }}>
            {t('intro.h1a')} <Text style={{ color: colors.dim }}>{t('intro.h1b')}</Text>{'\n'}<Text style={{ color: colors.accent }}>{t('intro.h1c')}</Text>
          </Text>
          <Text style={{ fontFamily: fonts.bold, fontSize: 20, lineHeight: 26, color: colors.text }}>{t('intro.punch')}</Text>
          <DayPreview />
          <Stack gap={10}>
            {(['food', 'train', 'flame', 'reels'] as IconName[]).map((ic, i) => (
              <Row key={ic} style={{ gap: 12 }}>
                <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name={ic} size={19} color={colors.accent} />
                </View>
                <Text style={{ flex: 1, color: i === 3 ? colors.accent : colors.text, fontFamily: i === 3 ? fonts.bold : fonts.medium, fontSize: 15 }}>{t(`intro.f${i + 1}` as Key)}</Text>
              </Row>
            ))}
          </Stack>
          <Stack gap={8} style={{ marginTop: 4 }}>
            <Button label={t('intro.go')} onPress={toQuick} />
            <Small style={{ textAlign: 'center' }}>{t('intro.free')}</Small>
          </Stack>
          <Row style={{ justifyContent: 'center', gap: 18, flexWrap: 'wrap' }}>
            <LinkButton label={t('acc.have')} onPress={onLogin} />
            <LinkButton label={t('example.cta')} onPress={onExample} />
          </Row>
          <Pressable accessibilityRole="button" onPress={() => setMore(m => !m)} style={{ borderTopWidth: 1, borderColor: colors.line, paddingTop: 16, alignItems: 'center' }}>
            <Text style={{ color: colors.muted, fontFamily: fonts.semibold, fontSize: 14 }}>{t('intro.more')} {more ? '⌃' : '⌄'}</Text>
          </Pressable>
          {more ? (
            <RoleCards codeHint={t('start.codeHow')} only={['code', 'coach', 'studio']}
              onPick={k => { if (k === 'me') toQuick(); else update(d => { d.biz = k; }); }}
              onCode={c => { setStartCode(c); toQuick(); }} />
          ) : null}
        </Stack>
      </Screen>
    );
  }

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between', paddingVertical: 10 }}><Logo /></Row>
      <Stack gap={18} style={{ paddingTop: 20 }}>
        <H2>{t('quick.t')}</H2>
        <Stack gap={10}>{GOALS.map(g => <Chip key={g} block label={t(`goal.${g}` as Key)} sub={t(`goal.${g}.s` as Key)} on={goal === g} onPress={() => setGoal(g)} />)}</Stack>
        <Bold style={{ marginTop: 6 }}>{t('quick.place')}</Bold>
        <Chips>{STYLES.map(g => <Chip key={g} label={t(`style.${g}` as Key)} on={style === g} onPress={() => setStyle(g)} />)}</Chips>
        <Field label={t('quick.name')} value={name} onChangeText={setName} placeholder={t('step.name.ph')} autoComplete="given-name" maxLength={30} />
        <Button label={t('quick.go')} disabled={!goal || !style} onPress={go} />
        <Small style={{ textAlign: 'center' }}>{t('quick.later')}</Small>
        <View style={{ alignItems: 'center' }}><LinkButton label={t('back')} onPress={() => setPhase('intro')} /></View>
      </Stack>
    </Screen>
  );
}

export function Logo() {
  return <Text style={{ fontFamily: fonts.display, fontSize: 24, letterSpacing: 1.5, color: colors.text }}>ODD<Text style={{ color: colors.accent }}>O</Text></Text>;
}

function LangPill({ l, onPick }: { l: Lang; onPick: () => void }) {
  const on = getLang() === l;
  return (
    <Pressable onPress={() => { setLang(l); onPick(); }} style={{ borderWidth: 1, borderColor: on ? colors.accent : colors.line, borderRadius: 999, paddingVertical: 4, paddingHorizontal: 10 }}>
      <Text style={{ color: on ? colors.accent : colors.muted, fontFamily: fonts.heavy, fontSize: 12 }}>{l.toUpperCase()}</Text>
    </Pressable>
  );
}

// A small, static picture of what a day in ODDO looks like, so the start screen shows the app instead of only describing it.
function DayPreview() {
  const done = 2, all = 3;
  return (
    <View style={{ backgroundColor: colors.surface, borderRadius: 24, borderWidth: 1, borderColor: colors.line, padding: 18, gap: 14 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={{ color: colors.accent, fontFamily: fonts.heavy, fontSize: 12, letterSpacing: 1.5 }}>{t('intro.pv.day')}</Text>
        <Text style={{ color: colors.text, fontFamily: fonts.bold, fontSize: 13 }}>🔥 12</Text>
      </Row>
      <Row style={{ gap: 16, alignItems: 'center' }}>
        <View style={{ width: 74, height: 74, borderRadius: 37, borderWidth: 7, borderColor: colors.accent, borderLeftColor: colors.surface2, borderBottomColor: colors.surface2, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '45deg' }] }}>
          <Text style={{ color: colors.text, fontFamily: fonts.display, fontSize: 22, transform: [{ rotate: '-45deg' }] }}>{done}/{all}</Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: colors.text, fontFamily: fonts.display, fontSize: 30 }}>{fmt(1240)}</Text>
          <Small>{t('intro.pv.left')}</Small>
        </View>
      </Row>
      <Stack gap={8}>
        {(['intro.pv.a', 'intro.pv.b', 'intro.pv.c'] as Key[]).map((k, i) => (
          <Row key={k} style={{ gap: 10, backgroundColor: colors.surface2, borderRadius: 14, paddingVertical: 10, paddingHorizontal: 12 }}>
            <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: i < 2 ? colors.accent : 'transparent', borderWidth: i < 2 ? 0 : 2, borderColor: colors.dim, alignItems: 'center', justifyContent: 'center' }}>
              {i < 2 ? <Text style={{ color: colors.ink, fontFamily: fonts.heavy, fontSize: 12 }}>✓</Text> : null}
            </View>
            <Text style={{ flex: 1, color: i < 2 ? colors.muted : colors.text, fontFamily: fonts.medium, fontSize: 14, textDecorationLine: i < 2 ? 'line-through' : 'none' }}>{t(k)}</Text>
          </Row>
        ))}
      </Stack>
    </View>
  );
}
