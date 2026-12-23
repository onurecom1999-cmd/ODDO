import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, Text, View } from 'react-native';
import { AiError, fridgeRecipes, FridgeRecipe } from '../ai';
import { fmt, getLang, LOCALE, t } from '../i18n';
import { dayKey, dayStatus } from '../logic/day';
import { pickPhoto, shrink } from '../media';
import { dayLog, useApp } from '../state';
import { colors, fonts } from '../theme';
import { Bold, Button, Card, Chip, Chips, Eyebrow, H2, Muted, Row, Sheet, Small, Stack, useToast } from '../ui/kit';

type Hunger = 's' | 'm' | 'l';
const KCAL: Record<Hunger, number> = { s: 400, m: 600, l: 850 };

function errorText(e: unknown) {
  const c = e instanceof AiError ? e.code : 'failed';
  return c === 'no_food' ? t('fridge.none') : c === 'upgrade' ? t('fridge.upgrade') : c === 'limit' ? t('fridge.limit') : t(`food.err.${c}` as any);
}

// Photo of the fridge -> 3 meals that can be cooked from what is in it, sized to how hungry you are. Log one with a tap.
export function FridgeSheet({ onClose, onBack, onPro }: { onClose: () => void; onBack: () => void; onPro?: () => void }) {
  const { S, update } = useApp();
  const toast = useToast();
  const lang = getLang();
  const [hunger, setHunger] = useState<Hunger>('m');
  const [photo, setPhoto] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [seen, setSeen] = useState<string[]>([]);
  const [list, setList] = useState<FridgeRecipe[]>([]);
  const [open, setOpen] = useState<FridgeRecipe | null>(null);
  const left = S.plan ? (() => { const st = dayStatus(S, dayKey()); return st.allowed - st.t.kcal; })() : null;
  const kcal = KCAL[hunger];

  const shoot = async (from: 'camera' | 'library') => {
    const picked = await pickPhoto(from);
    if (!picked) return;
    setError(''); setList([]); setSeen([]);
    const img = await shrink(picked, 1400, 0.85);
    setPhoto(img); setLoading(true);
    try {
      const r = await fridgeRecipes(img, lang, kcal, S.profile?.goal || '');
      setSeen(r.seen); setList(r.recipes);
    } catch (e) { setError(errorText(e)); }
    setLoading(false);
  };

  const eat = (r: FridgeRecipe) => {
    const time = new Date().toLocaleTimeString(LOCALE[lang], { hour: '2-digit', minute: '2-digit' });
    update(d => { dayLog(d).meals.push({ name: r.name, kcal: r.kcal, protein: r.protein, carbs: r.carbs, fat: r.fat, est: true, time }); });
    const after = left == null ? null : left - r.kcal;
    onClose();
    toast(after == null ? t('rec.added') : after >= 0 ? t('food.addedLeft', { n: fmt(after) }) : t('food.addedOver', { n: fmt(-after) }));
  };

  if (open) {
    const r = open;
    return (
      <Sheet visible title={r.name} onClose={() => setOpen(null)} footer={<Button label={t('rec.eat', { n: fmt(r.kcal) })} onPress={() => eat(r)} />}>
        <Stack gap={18}>
          <Row style={{ gap: 10 }}>
            <Stat value={fmt(r.kcal)} label={t('kcal')} />
            <Stat value={`${fmt(r.protein)} g`} label={t('rec.protein')} />
            {r.mins ? <Stat value={`${r.mins}`} label={t('rec.min')} /> : null}
          </Row>
          {left != null ? <Small>{r.kcal <= left ? t('rec.fitsYes', { n: fmt(left - r.kcal) }) : t('rec.fitsNo', { n: fmt(r.kcal - left) })}</Small> : null}
          <Stack gap={8}>
            <Eyebrow>{t('fridge.uses')}</Eyebrow>
            <Card style={{ gap: 8 }}>
              {r.uses.map((u, i) => (
                <Row key={i} style={{ justifyContent: 'space-between' }}>
                  <Text style={{ color: colors.text, fontFamily: fonts.body, fontSize: 16, flex: 1 }}>{u.name}</Text>
                  <Small>{u.g ? `${u.g} g` : ''}</Small>
                </Row>
              ))}
            </Card>
            {r.extra.length ? <Small>{t('fridge.extra', { list: r.extra.join(', ') })}</Small> : null}
          </Stack>
          <Stack gap={8}>
            <Eyebrow>{t('rec.steps')}</Eyebrow>
            {r.steps.map((s, i) => (
              <Row key={i} style={{ alignItems: 'flex-start', gap: 12 }}>
                <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: colors.ink, fontFamily: fonts.bold }}>{i + 1}</Text>
                </View>
                <Text style={{ color: colors.text, fontFamily: fonts.body, fontSize: 16, lineHeight: 23, flex: 1, paddingTop: 2 }}>{s}</Text>
              </Row>
            ))}
          </Stack>
          <Small>{t('fridge.note')}</Small>
        </Stack>
      </Sheet>
    );
  }

  return (
    <Sheet visible title={t('fridge.title')} onClose={onClose}>
      <Stack gap={14}>
        {!photo ? (
          <>
            <Muted>{t('fridge.intro')}</Muted>
            <Bold>{t('fridge.hungry')}</Bold>
            <Chips>
              {(['s', 'm', 'l'] as Hunger[]).map(h => <Chip key={h} label={t(`fridge.h.${h}` as any)} sub={`~${fmt(KCAL[h])} ${t('kcal')}`} on={hunger === h} onPress={() => setHunger(h)} />)}
            </Chips>
            {left != null && left > 0 && left < kcal ? <Small>{t('fridge.left', { n: fmt(left) })}</Small> : null}
            <Button label={t('fridge.shoot')} onPress={() => shoot('camera')} />
            <Button variant="ghost" label={t('food.fromGallery')} onPress={() => shoot('library')} />
            <Button variant="ghost" small label={t('fridge.back')} onPress={onBack} />
          </>
        ) : null}
        {photo ? <Image source={{ uri: photo }} style={{ width: '100%', height: list.length ? 140 : 260, borderRadius: 16, backgroundColor: colors.surface2 }} resizeMode="cover" accessibilityLabel={t('fridge.title')} /> : null}
        {loading ? <Row style={{ paddingVertical: 12 }}><ActivityIndicator color={colors.accent} /><Muted>{t('fridge.reading')}</Muted></Row> : null}
        {error ? <Muted>{error}</Muted> : null}
        {error === t('fridge.upgrade') && onPro ? <Button variant="ghost" small label={t('pro.cta')} onPress={onPro} /> : null}
        {list.length && !loading ? (
          <Stack gap={12}>
            {seen.length ? <Small>{t('fridge.seen', { list: seen.join(', ') })}</Small> : null}
            <H2>{t('fridge.ideas', { n: list.length })}</H2>
            {list.map((r, i) => (
              <Pressable key={i} accessibilityRole="button" testID={`fridge-${i}`} onPress={() => setOpen(r)}>
                {({ pressed }) => (
                  <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12, opacity: pressed ? 0.7 : 1 }}>
                    <View style={{ flex: 1, gap: 4 }}>
                      <Bold style={{ fontSize: 17 }}>{r.name}</Bold>
                      <Small>{`${fmt(r.kcal)} ${t('kcal')} · ${fmt(r.protein)} g ${t('rec.protein')}${r.mins ? ` · ${r.mins} ${t('rec.min')}` : ''}`}</Small>
                    </View>
                    <Text style={{ color: colors.dim, fontSize: 24 }}>›</Text>
                  </Card>
                )}
              </Pressable>
            ))}
          </Stack>
        ) : null}
        {photo && !loading ? <Button variant="ghost" small label={t('fridge.again')} onPress={() => { setPhoto(''); setList([]); setError(''); }} /> : null}
      </Stack>
    </Sheet>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <Card style={{ flex: 1, alignItems: 'center', gap: 2, paddingVertical: 12 }}>
      <Text style={{ fontFamily: fonts.display, fontSize: 26, color: colors.text }}>{value}</Text>
      <Small>{label}</Small>
    </Card>
  );
}
