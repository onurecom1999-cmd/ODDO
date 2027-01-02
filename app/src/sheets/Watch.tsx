import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Platform, View } from 'react-native';
import { AiError, readWatch, WatchWorkout } from '../ai';
import { fmt, getLang, Key, LOCALE, t } from '../i18n';
import { addDays, cardioKcal, countsAsTraining, dayKey, DISTANCE, fromKey, isTrainingDay, minutesKcal } from '../logic/day';
import { bodyWeight } from '../logic/strength';
import type { Cardio, CardioType } from '../logic/types';
import { RunShare, setRunPhoto } from '../ui/RunShare';
import { pickPhoto, Picked, shrink } from '../media';
import { dayLog, useApp } from '../state';
import { colors } from '../theme';
import { Icon } from '../ui/icons';
import { Bold, Button, Chip, Chips, Eyebrow, Field, H2, Muted, Row, Sheet, Small, Stack, Stat, useToast } from '../ui/kit';

const TYPES: CardioType[] = ['gym', 'run', 'bike', 'walk', 'hiit', 'swim', 'other'];
// An empty workout to fill in by hand, when the photo could not be read or the AI is not reachable.
const BLANK: WatchWorkout = { type: 'run', name: '', min: 0, km: 0, kcal: 0, total: false, hr: 0, date: '', start: '', confidence: '' };
const num = (v: string) => { const n = Number(v.replace(',', '.')); return n > 0 ? n : 0; };

function errorText(e: unknown) {
  const c = e instanceof AiError ? e.code : 'failed';
  return c === 'no_food' ? t('watch.none') : t(`food.err.${c}` as any);
}

// A photo picked before the sheet opens (straight from the Run button), so the browser's picker opens on the tap itself.
let pending: Picked | null = null;
export function handWatchPhoto(p: Picked) { pending = p; }
// In the browser the picker must open on the tap itself, so the photo is picked before the sheet opens
// (the phone then offers camera, library or files). The phone app opens the sheet, which has both buttons.
// False when cancelled.
export async function pickWatchPhoto(): Promise<boolean> {
  if (Platform.OS !== 'web') return true;
  const p = await pickPhoto('library');
  if (p) handWatchPhoto(p);
  return !!p;
}

// Log a workout from a photo of the watch or a screenshot of its app: no typing, the watch's own numbers.
// `type` is what they were about to record (e.g. run), used until the photo says otherwise.
export function WatchSheet({ onClose, onPro, type }: { onClose: () => void; onPro?: () => void; type?: CardioType }) {
  const { S, update } = useApp();
  const toast = useToast();
  const [photo, setPhoto] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [w, setW] = useState<WatchWorkout | null>(null);
  const [saved, setSaved] = useState<Cardio | null>(null);
  const [f, setF] = useState({ type: (type || 'gym') as CardioType, min: '', km: '', kcal: '', day: dayKey() });

  const today = dayKey();
  // The last 7 days, so a workout from yesterday or the weekend lands on its own day.
  const days = Array.from({ length: 7 }, (_, i) => dayKey(addDays(new Date(), -i)));
  const dayLabel = (k: string) => k === today ? t('watch.today') : k === days[1] ? t('watch.yesterday') : fromKey(k).toLocaleDateString(LOCALE[getLang()], { weekday: 'short', day: 'numeric', month: 'short' });

  const read = async (from: 'camera' | 'library') => {
    const picked = await pickPhoto(from);
    if (picked) await analyse(picked);
  };
  useEffect(() => {
    const p = pending; pending = null;
    if (p) analyse(p);
  }, []);

  const analyse = async (picked: Picked) => {
    setError(''); setW(null);
    const img = await shrink(picked, 1400, 0.85);
    setPhoto(img); setLoading(true);
    try {
      const r = await readWatch(img, getLang(), today);
      setW(r);
      setF({ type: r.type, min: r.min ? String(r.min) : '', km: r.km ? String(r.km).replace('.', getLang() === 'en' ? '.' : ',') : '', kcal: r.kcal ? String(r.kcal) : '', day: days.includes(r.date) ? r.date : today });
    } catch (e) {
      // Never a dead end: the form opens empty, so the values from the watch can be typed in.
      setError(errorText(e)); setW(BLANK); setF({ type: type || 'run', min: '', km: '', kcal: '', day: today });
    }
    setLoading(false);
  };

  const min = Math.round(num(f.min)), km = DISTANCE.includes(f.type) ? Math.round(num(f.km) * 100) / 100 : 0;
  const weight = bodyWeight(S);
  // The watch's calories when it shows them, else our estimate.
  const kcal = Math.round(num(f.kcal)) || (km ? cardioKcal(f.type, km, weight) : min ? minutesKcal(f.type, min, weight) : 0);
  const training = countsAsTraining({ type: f.type, km, min, kcal }) && !!S.plan && isTrainingDay(S, fromKey(f.day));

  const save = () => {
    if (!min) { toast(t('watch.needMin')); return; }
    const log = S.log[f.day];
    if (log?.cardio.some(c => c.watch && c.min === min && c.kcal === kcal)) { toast(t('watch.dupe')); return; }
    const at = w?.start && f.day === (w.date || today) ? new Date(`${f.day}T${w.start.padStart(5, '0')}:00`) : f.day === today ? new Date() : fromKey(f.day);
    const entry: Cardio = { at: at.toISOString(), type: f.type, km, min, kcal, watch: true, ...(w?.name ? { name: w.name } : {}), ...(w?.hr ? { hr: w.hr } : {}) };
    update(d => {
      const l = dayLog(d, f.day);
      l.cardio.push(entry);
      l.walk = true;
    });
    // A run, ride or walk with km goes straight to the story image, like after a live run.
    if (km) setSaved(entry); else onClose();
    const n = Math.round(kcal / 2 / 10) * 10;
    toast(training && f.day === today ? t('watch.savedTrain', { n }) : f.day === today ? t('cardio.saved', { n }) : t('watch.savedDay', { day: dayLabel(f.day) }));
  };

  if (saved) return <RunShare c={saved} saved onClose={onClose} onPhoto={img => update(d => setRunPhoto(d, saved, img))} />;
  return (
    <Sheet visible title={t('watch.title')} onClose={onClose}>
      {!w && !loading ? (
        <Stack gap={14}>
          <Row style={{ gap: 12, alignItems: 'flex-start' }}>
            <Icon name="watch" size={34} color={colors.accent} />
            <Muted style={{ flex: 1 }}>{t('watch.intro')}</Muted>
          </Row>
          <Button label={t('watch.pickShot')} onPress={() => read('library')} />
          <Button variant="ghost" label={t('watch.takePhoto')} onPress={() => read('camera')} />
          <Small>{t('watch.tip')}</Small>
          <Button variant="ghost" small label={t('watch.manual')} onPress={() => { setError(''); setW(BLANK); }} />
        </Stack>
      ) : null}
      {photo ? <Image source={{ uri: photo }} style={{ width: '100%', height: w ? 140 : 260, borderRadius: 16, backgroundColor: colors.surface2 }} resizeMode="contain" accessibilityLabel={t('watch.title')} /> : null}
      {loading ? <Row style={{ paddingVertical: 12 }}><ActivityIndicator color={colors.accent} /><Muted>{t('watch.reading')}</Muted></Row> : null}
      {error ? <Muted>{error}</Muted> : null}
      {error === t('food.err.upgrade') && onPro ? <Button variant="ghost" small label={t('pro.cta')} onPress={onPro} /> : null}
      {w && !loading ? (
        <Stack gap={14}>
          {w.confidence || w.name ? <View style={{ gap: 4 }}>
            <Eyebrow>{t('watch.recognised')}{['high', 'medium', 'low'].includes(w.confidence) ? ` · ${t(`food.conf.${w.confidence}` as Key)}` : ''}</Eyebrow>
            <H2>{w.name || t(`cardio.${f.type}` as Key)}</H2>
          </View> : null}
          <Chips>{TYPES.map(x => <Chip key={x} label={t(`cardio.${x}` as Key)} on={f.type === x} onPress={() => setF({ ...f, type: x })} />)}</Chips>
          <Row style={{ gap: 12, alignItems: 'flex-start' }}>
            <Field label={t('cardio.min')} value={f.min} onChangeText={v => setF({ ...f, min: v })} keyboardType="number-pad" placeholder="45" />
            {DISTANCE.includes(f.type) ? <Field label={t('cardio.km')} value={f.km} onChangeText={v => setF({ ...f, km: v })} keyboardType="decimal-pad" placeholder="5" /> : null}
            <Field label={t('watch.kcal')} value={f.kcal} onChangeText={v => setF({ ...f, kcal: v })} keyboardType="number-pad" placeholder={kcal ? String(kcal) : '300'} />
          </Row>
          {w.total ? <Small>{t('watch.total')}</Small> : null}
          {!num(f.kcal) && kcal ? <Small>{t('watch.estimated', { n: fmt(kcal) })}</Small> : null}
          {w.hr ? <View><Stat first label={t('watch.hr')} value={`${w.hr} bpm`} /></View> : null}
          <View style={{ gap: 8 }}>
            <Bold>{t('watch.when')}</Bold>
            <Chips>{days.slice(0, f.day === today || f.day === days[1] ? 2 : 7).map(k => <Chip key={k} label={dayLabel(k)} on={f.day === k} onPress={() => setF({ ...f, day: k })} />)}</Chips>
          </View>
          <Small>{training ? t('watch.countsTrain') : t('cardio.note')}</Small>
          <Button label={t('watch.save')} onPress={save} />
          <Button variant="ghost" small label={t('watch.again')} onPress={() => { setW(null); setPhoto(''); setError(''); }} />
        </Stack>
      ) : null}
    </Sheet>
  );
}
