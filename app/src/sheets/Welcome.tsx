// The guided start: right after the first sign-in, ODDO shows itself one thing at a time.
// Short screens (Today, food, training, activity, reels, progress, then the Pro things: 6-week picture and the offer), each with a small picture of the real
// screen, one sentence and where to find it. Then, if the plan still runs on estimates, the body details.
// Skippable at any time, and it can be opened again from Settings ("So funktioniert ODDO").
import { useState } from 'react';
import { Image, Modal, Platform, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Key, t } from '../i18n';
import { useTier } from '../pro';
import { SITE } from '../site';
import { useApp } from '../state';
import { colors, fonts } from '../theme';
import { Icon, IconName } from '../ui/icons';
import { Button, LinkButton, Muted } from '../ui/kit';

type Step = { id: string; tab: IconName; pro?: 'pro' | 'first' };
const BASE: Step[] = [
  { id: 'today', tab: 'today' }, { id: 'food', tab: 'today' }, { id: 'train', tab: 'today' },
  { id: 'move', tab: 'move' }, { id: 'reels', tab: 'reels', pro: 'first' }, { id: 'me', tab: 'me' },
  { id: 'future', tab: 'today', pro: 'pro' }, { id: 'pro', tab: 'star', pro: 'pro' },
];

function ProBadge({ label }: { label: string }) {
  return (
    <View style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.accent, borderRadius: 999, paddingVertical: 5, paddingHorizontal: 10 }}>
      <Icon name="star" size={13} color={colors.ink} />
      <Text style={{ ...tiny, color: colors.ink }}>{label}</Text>
    </View>
  );
}

const box = { backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1, borderRadius: 18, padding: 14 } as const;
const tiny = { fontFamily: fonts.heavy, fontSize: 10, letterSpacing: 1.6, textTransform: 'uppercase' } as const;

function Check({ on, label, sub }: { on?: boolean; label: string; sub?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7 }}>
      <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: on ? colors.accent : colors.dim, backgroundColor: on ? colors.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
        {on ? <Text style={{ color: colors.ink, fontFamily: fonts.heavy, fontSize: 13 }}>✓</Text> : null}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: colors.text, fontFamily: fonts.bold, fontSize: 14 }}>{label}</Text>
        {sub ? <Text style={{ color: colors.muted, fontFamily: fonts.body, fontSize: 12 }}>{sub}</Text> : null}
      </View>
    </View>
  );
}

function Option({ icon, label, hot }: { icon: IconName; label: string; hot?: boolean }) {
  return (
    <View style={{ ...box, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderColor: hot ? colors.accent : colors.line }}>
      <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: hot ? colors.accent : colors.surface2, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={18} color={hot ? colors.ink : colors.text} />
      </View>
      <Text style={{ color: colors.text, fontFamily: fonts.bold, fontSize: 15 }}>{label}</Text>
    </View>
  );
}

// A small picture of the real screen, drawn with the app's own parts.
function Picture({ id }: { id: string }) {
  if (id === 'today') return (
    <View style={{ gap: 10 }}>
      <View style={{ backgroundColor: colors.accent, borderRadius: 18, padding: 16, gap: 6 }}>
        <Text style={{ ...tiny, color: colors.ink }}>{t('guide.p.next')}</Text>
        <Text style={{ fontFamily: fonts.display, fontSize: 26, color: colors.ink, textTransform: 'uppercase' }}>{t('guide.p.workout')}</Text>
        <View style={{ backgroundColor: colors.ink, borderRadius: 999, paddingVertical: 10, alignItems: 'center' }}>
          <Text style={{ color: colors.accent, fontFamily: fonts.bold, fontSize: 14 }}>{t('guide.p.start')}</Text>
        </View>
      </View>
      <View style={box}>
        <Check on label={t('guide.p.water')} />
        <Check on label={t('guide.p.meals')} />
        <Check label={t('guide.p.protein')} sub={t('guide.p.auto')} />
      </View>
    </View>
  );
  if (id === 'food') return (
    <View style={{ gap: 8 }}>
      <Option icon="food" label={t('guide.p.photo')} hot />
      <Option icon="code" label={t('guide.p.barcode')} />
      <Option icon="search" label={t('guide.p.search')} />
      <View style={{ ...box, borderColor: colors.accent, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ color: colors.text, fontFamily: fonts.bold, fontSize: 14 }}>{t('guide.p.dish')}</Text>
        <Text style={{ color: colors.accent, fontFamily: fonts.heavy, fontSize: 13 }}>700 kcal · 35 g</Text>
      </View>
    </View>
  );
  if (id === 'train') return (
    <View style={{ gap: 10 }}>
      <View style={box}>
        <Text style={{ color: colors.text, fontFamily: fonts.bold, fontSize: 16, marginBottom: 8 }}>{t('guide.p.bench')}</Text>
        {[0, 1, 2].map(i => (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 }}>
            <Text style={{ ...tiny, color: colors.muted, width: 46 }}>{t('guide.p.set')} {i + 1}</Text>
            {['50 kg', '10'].map(v => (
              <View key={v} style={{ flex: 1, backgroundColor: colors.surface2, borderRadius: 10, paddingVertical: 8, alignItems: 'center' }}>
                <Text style={{ color: colors.text, fontFamily: fonts.semibold, fontSize: 14 }}>{v}</Text>
              </View>
            ))}
            <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: i < 2 ? colors.accent : colors.surface2, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: i < 2 ? colors.ink : colors.dim, fontFamily: fonts.heavy }}>✓</Text>
            </View>
          </View>
        ))}
      </View>
      <View style={{ backgroundColor: colors.accent, borderRadius: 16, padding: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View>
          <Text style={{ ...tiny, color: colors.ink }}>{t('train.rest')}</Text>
          <Text style={{ fontFamily: fonts.display, fontSize: 26, color: colors.ink }}>1:30</Text>
        </View>
        <Text style={{ color: colors.ink, fontFamily: fonts.bold, fontSize: 13 }}>{t('guide.p.restAuto')}</Text>
      </View>
    </View>
  );
  if (id === 'move') return (
    <View style={{ ...box, alignItems: 'center', gap: 14, paddingVertical: 22 }}>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {(['run', 'bike', 'walk'] as const).map((x, i) => (
          <View key={x} style={{ paddingVertical: 7, paddingHorizontal: 12, borderRadius: 999, backgroundColor: i === 0 ? colors.accent : colors.surface2 }}>
            <Text style={{ color: i === 0 ? colors.ink : colors.text, fontFamily: fonts.bold, fontSize: 13 }}>{t(`cardio.${x}` as Key)}</Text>
          </View>
        ))}
      </View>
      <View style={{ width: 112, height: 112, borderRadius: 56, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontFamily: fonts.display, fontSize: 24, color: colors.ink, textTransform: 'uppercase' }}>{t('act.record')}</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon name="watch" size={18} color={colors.accent} />
        <Text style={{ color: colors.muted, fontFamily: fonts.medium, fontSize: 13 }}>{t('guide.p.watch')}</Text>
      </View>
    </View>
  );
  if (id === 'reels') return (
    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
      <View style={{ flex: 1, gap: 8 }}>
        {[1, 2, 3].map(i => (
          <View key={i} style={{ ...box, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Icon name="video" size={16} color={colors.accent} />
            <Text style={{ color: colors.text, fontFamily: fonts.bold, fontSize: 13 }}>{t('guide.p.clip')} {i}</Text>
          </View>
        ))}
      </View>
      <Text style={{ color: colors.accent, fontFamily: fonts.heavy, fontSize: 22 }}>→</Text>
      <View style={{ width: 128, height: 228, borderRadius: 16, overflow: 'hidden', backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.accent }}>
        <Image source={{ uri: `${Platform.OS === 'web' ? '' : SITE}/app/reels/dayone.jpg` }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
      </View>
    </View>
  );
  if (id === 'future') return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      {[0, 1].map(k => (
        <View key={k} style={{ flex: 1, gap: 6 }}>
          <View style={{ aspectRatio: 3 / 4, borderRadius: 16, overflow: 'hidden', backgroundColor: k ? colors.accent : colors.surface2, borderWidth: 1, borderColor: k ? colors.accent : colors.line, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="me" size={k ? 96 : 84} color={k ? colors.ink : colors.dim} width={k ? 2.6 : 1.6} />
            {k ? (
              <View style={{ position: 'absolute', bottom: 10, left: 10, right: 10, backgroundColor: colors.ink, borderRadius: 999, paddingVertical: 6, alignItems: 'center' }}>
                <Text style={{ color: colors.accent, fontFamily: fonts.heavy, fontSize: 13 }}>{t('guide.p.kg')}</Text>
              </View>
            ) : null}
          </View>
          <Text style={{ color: colors.text, fontFamily: fonts.bold, fontSize: 13, textAlign: 'center' }}>{t(k ? 'fc.six' : 'fc.now')}</Text>
        </View>
      ))}
    </View>
  );
  if (id === 'pro') return (
    <View style={{ ...box, borderColor: colors.accent, gap: 12 }}>
      {(['p1', 'p2', 'p3', 'p4', 'p5'] as const).map((k, n) => (
        <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 30, height: 30, borderRadius: 10, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={(['today', 'reels', 'coach', 'list', 'food'] as IconName[])[n]} size={16} color={colors.accent} />
          </View>
          <Text style={{ flex: 1, color: colors.text, fontFamily: fonts.bold, fontSize: 14 }}>{t(`guide.pro.${k}` as Key)}</Text>
        </View>
      ))}
    </View>
  );
  return (
    <View style={{ ...box, borderColor: colors.accent, gap: 10 }}>
      <Text style={{ ...tiny, color: colors.accent }}>Day One</Text>
      <Text style={{ fontFamily: fonts.display, fontSize: 34, color: colors.text }}>Level 3</Text>
      {[['guide.p.strength', 0.7], ['guide.p.food', 0.5], ['guide.p.discipline', 0.85]].map(([k, v]) => (
        <View key={k as string} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text style={{ color: colors.text, fontFamily: fonts.bold, fontSize: 13, width: 92 }}>{t(k as Key)}</Text>
          <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.surface2 }}>
            <View style={{ width: `${(v as number) * 100}%`, height: 6, borderRadius: 3, backgroundColor: colors.accent }} />
          </View>
        </View>
      ))}
    </View>
  );
}

export function WelcomeSheet({ onClose, onBody, onPro }: { onClose: () => void; onBody: () => void; onPro: () => void }) {
  const { S } = useApp();
  const [tier] = useTier();
  // Paying members don't need the sales pitch: they only see what the Pro things are, not the offer screen.
  const STEPS = tier === 'free' ? BASE : BASE.filter(x => x.id !== 'pro');
  const insets = useSafeAreaInsets();
  const estimated = !!S.profile?.estimated && !S.example;
  const [i, setI] = useState(0);
  const last = i === STEPS.length; // the closing screen
  const step = STEPS[i];
  const next = () => setI(n => n + 1);
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top + 14, paddingBottom: insets.bottom + 18 }}>
        <View style={{ width: '100%', maxWidth: 480, alignSelf: 'center', flex: 1, paddingHorizontal: 20 }}>
          {/* Progress: one bar per screen, and a way out. */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ flex: 1, flexDirection: 'row', gap: 5 }}>
              {[...STEPS, null].map((_, k) => <View key={k} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: k <= i ? colors.accent : colors.surface2 }} />)}
            </View>
            {last ? null : <Pressable accessibilityRole="button" onPress={onClose} hitSlop={12}><Text style={{ color: colors.muted, fontFamily: fonts.bold, fontSize: 14 }}>{t('guide.skip')}</Text></Pressable>}
          </View>

          {last ? (
            <View style={{ flex: 1, justifyContent: 'center', gap: 16 }}>
              <Text style={{ fontFamily: fonts.display, fontSize: 46, lineHeight: 48, color: colors.text, textTransform: 'uppercase' }}>{t('guide.end.t')}</Text>
              <Muted>{t(estimated ? 'welcome.body.s' : 'guide.end.s')}</Muted>
            </View>
          ) : (
            <View style={{ flex: 1, justifyContent: 'center', gap: 22 }}>
              <Picture id={step.id} />
              <View style={{ gap: 10 }}>
                {step.pro ? <ProBadge label={t(step.pro === 'first' ? 'guide.badge.first' : tier === 'free' ? 'guide.badge.pro' : 'guide.badge.yours')} /> : null}
                <Text style={{ fontFamily: fonts.display, fontSize: 36, lineHeight: 38, color: colors.text, textTransform: 'uppercase' }}>{t(`guide.${step.id}.t` as Key)}</Text>
                <Text style={{ color: colors.muted, fontFamily: fonts.body, fontSize: 16, lineHeight: 23 }}>{t(`guide.${step.id}.s` as Key)}</Text>
                {step.id === 'pro' ? null : <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', backgroundColor: colors.surface2, borderRadius: 999, paddingVertical: 7, paddingHorizontal: 12 }}>
                  <Icon name={step.tab} size={16} color={colors.accent} />
                  <Text style={{ color: colors.text, fontFamily: fonts.bold, fontSize: 13 }}>{t(`guide.${step.id}.where` as Key)}</Text>
                </View>}
              </View>
            </View>
          )}

          <View style={{ gap: 10 }}>
            {last ? (
              estimated ? (
                <>
                  <Button label={t('welcome.body.cta')} onPress={onBody} />
                  <LinkButton label={t('welcome.later')} onPress={onClose} style={{ alignSelf: 'center' }} />
                </>
              ) : <Button label={t('tour.go')} onPress={onClose} />
            ) : (
              step.id === 'pro' ? (
                <>
                  <Button label={t('guide.pro.cta')} onPress={onPro} />
                  <LinkButton label={t('guide.pro.later')} onPress={next} style={{ alignSelf: 'center' }} />
                </>
              ) : <>
                <Button label={t('guide.next')} onPress={next} />
                {i > 0 ? <LinkButton label={t('back')} onPress={() => setI(n => n - 1)} style={{ alignSelf: 'center' }} /> : <View style={{ height: 22 }} />}
              </>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}
