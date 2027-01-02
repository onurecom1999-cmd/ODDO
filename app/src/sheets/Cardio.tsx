import { useState } from 'react';
import { View } from 'react-native';
import type { Point } from '../gps';
import { fmt, t, Key } from '../i18n';
import { cardioKcal, DISTANCE, pace } from '../logic/day';
import { bodyWeight } from '../logic/strength';
import type { Cardio, CardioType } from '../logic/types';
import { dayLog, useApp } from '../state';
import { RouteMap } from '../ui/RouteMap';
import { RunPhoto } from '../ui/RunPhoto';
import { RunShare, setRunPhoto } from '../ui/RunShare';
import { pickWatchPhoto } from './Watch';
import { Button, Chip, Chips, Field, Row, Sheet, Small, Stack, Stat, useToast } from '../ui/kit';

const TYPES = DISTANCE;
const num = (v: string) => { const n = Number(v.replace(',', '.')); return n > 0 ? n : 0; };

export function CardioSheet({ onClose, initialType = 'run', initialMin, onLive, onWatch }: { onClose: () => void; initialType?: CardioType; initialMin?: number; onLive: (type: CardioType) => void; onWatch: (type: CardioType) => void }) {
  const { S, update } = useApp();
  const toast = useToast();
  const [type, setType] = useState<CardioType>(TYPES.includes(initialType) ? initialType : 'run');
  const [km, setKm] = useState('');
  const [min, setMin] = useState(initialMin ? String(initialMin) : '');
  const [photo, setPhoto] = useState<string | undefined>();
  const [saved, setSaved] = useState<Cardio | null>(null);
  const k = num(km), m = num(min);
  const p = pace({ type, km: k, min: m });
  const kcal = k ? cardioKcal(type, k, bodyWeight(S)) : 0;

  const save = () => {
    if (!k || !m) { toast(t('cardio.need')); return; }
    const entry: Cardio = { at: new Date().toISOString(), type, km: Math.round(k * 100) / 100, min: Math.round(m), kcal, ...(photo ? { img: photo } : {}) };
    update(d => { const l = dayLog(d); l.cardio.push(entry); l.walk = true; });
    toast(t('cardio.saved', { n: Math.round(kcal / 2 / 10) * 10 }));
    // Like after a live run: straight to the story image.
    setSaved(entry);
  };

  if (saved) return <RunShare c={saved} saved onClose={onClose} onPhoto={img => update(d => setRunPhoto(d, saved, img))} />;
  return (
    <Sheet visible title={t('cardio.title')} onClose={onClose}>
      <Stack gap={16}>
        <Row style={{ gap: 6 }}>{TYPES.map(x => <Chip key={x} label={t(`cardio.${x}` as Key)} on={type === x} onPress={() => setType(x)} style={{ flex: 1, alignItems: 'center', paddingHorizontal: 4 }} />)}</Row>
        {type === 'swim' ? null : <Button variant="ghost" label={t('cardio.gpsStart')} onPress={() => onLive(type)} />}
        <Button variant="ghost" label={t('act.photoButton')} onPress={async () => { if (await pickWatchPhoto()) onWatch(type); }} />
        <Row style={{ gap: 12 }}>
          <Field label={t('cardio.km')} value={km} onChangeText={setKm} keyboardType="decimal-pad" placeholder="5" />
          <Field label={t('cardio.min')} value={min} onChangeText={setMin} keyboardType="number-pad" placeholder="30" />
        </Row>
        <View>
          <Stat first label={p?.unit === 'km/h' ? t('cardio.speed') : t('cardio.pace')} value={p ? `${p.value} ${p.unit}` : '–'} />
          <Stat label={t('cardio.burn')} value={kcal ? `${fmt(kcal)} kcal` : '–'} />
        </View>
        <RunPhoto value={photo} onChange={setPhoto} />
        <Small>{t('cardio.note')}</Small>
        <Button label={t('cardio.save')} onPress={save} />
      </Stack>
    </Sheet>
  );
}

// The route on a street map (shared to followers only through auto-share, start and end trimmed).
export function Route({ points, height = 160 }: { points: Point[]; height?: number }) {
  return <RouteMap points={points} height={height} />;
}
