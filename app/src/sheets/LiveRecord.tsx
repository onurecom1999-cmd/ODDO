import AsyncStorage from '@react-native-async-storage/async-storage';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GpsStatus, guessSpot, lastSpot, Point, rememberSpot, roughSpot, thin, track, Tracker } from '../gps';
import { fmt, getLang, Key, LOCALE, t } from '../i18n';
import { CARDIO, cardioKcal, DISTANCE } from '../logic/day';
import { bodyWeight } from '../logic/strength';
import type { Cardio, CardioType } from '../logic/types';
import { dayLog, useApp } from '../state';
import { colors, fonts } from '../theme';
import { RouteMap } from '../ui/RouteMap';
import { RunPhoto } from '../ui/RunPhoto';
import { RunShare, setRunPhoto } from '../ui/RunShare';
import { pickWatchPhoto } from './Watch';
import { Button, Chip, LinkButton, Row, ToastHost, useToast } from '../ui/kit';

const comma = (n: number, d = 2) => n.toLocaleString(LOCALE[getLang()], { minimumFractionDigits: d, maximumFractionDigits: d });
const clock = (s: number) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`;
};
// Minutes per km as m:ss, or a dash while too little is known.
const paceOf = (secs: number, km: number) => {
  if (km < 0.05 || !secs) return '–:––';
  const p = secs / km / 60;
  let m = Math.floor(p), s = Math.round((p - m) * 60);
  if (s === 60) { m++; s = 0; }
  return m > 59 ? '–:––' : `${m}:${String(s).padStart(2, '0')}`;
};

// The sport last recorded, preselected next time.
const LAST = 'oddo-last-live';
const LIVE_TYPES: CardioType[] = DISTANCE.filter(x => x !== 'swim');

// Full-screen recording like Strava: map on top, the numbers that matter below, big buttons.
// It opens ready (map, GPS warming up, sport to pick); the clock starts only with START.
export function LiveRecord({ type: initialType, onClose, onManual, onWatch }: { type?: CardioType; onClose: () => void; onManual?: (type: CardioType, min?: number) => void; onWatch?: (type: CardioType) => void }) {
  const { S, update } = useApp();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { height: screenH } = useWindowDimensions();
  const [phase, setPhase] = useState<'ready' | 'on' | 'paused' | 'done'>('ready');
  const [type, setType] = useState<CardioType>(initialType && LIVE_TYPES.includes(initialType) ? initialType : 'run');
  const [route, setRoute] = useState<Point[]>([]);
  const [here, setHere] = useState<Point | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [status, setStatus] = useState<GpsStatus>('search');
  const [km, setKm] = useState(0);
  const [speed, setSpeed] = useState<number | null>(null);
  const [secs, setSecs] = useState(0);
  const [asking, setAsking] = useState(false);
  const [photo, setPhoto] = useState<string | undefined>();
  // The saved activity: the share images open right after saving, like Strava.
  const [saved, setSaved] = useState<Cardio | null>(null);
  // Where the map looks before the first fix: the time zone's city, then the last known or a rough position.
  const [spot, setSpot] = useState(guessSpot);
  const remembered = useRef(false);
  const tracker = useRef<Tracker | null>(null);
  // Distance and route from before the last pause; a new GPS session continues them.
  const base = useRef({ km: 0, route: [] as Point[] });
  // Time comes from the clock, not from counting ticks: timers stop while the phone is locked.
  const acc = useRef(0);

  const start = async (then: 'on' | null = 'on') => {
    setStatus(s => (s === 'good' || s === 'weak' ? s : 'search'));
    const tr = await track(u => {
      setKm(base.current.km + u.km);
      setRoute([...base.current.route, ...u.route]);
      if (u.here) setHere(u.here);
      setAccuracy(u.accuracy);
      setSpeed(u.speed);
      setStatus(u.status);
      if (u.here && u.status === 'good' && !remembered.current) { remembered.current = true; rememberSpot(u.here); }
    });
    if (!tr) { setStatus('denied'); return; }
    tracker.current = tr;
    if (then) setPhase(then);
  };
  // START: the GPS already runs for the map; the route and distance begin from here.
  const go = async () => {
    tracker.current?.stop(); tracker.current = null;
    base.current = { km: 0, route: [] }; setKm(0); setRoute([]);
    AsyncStorage.setItem(LAST, type).catch(() => {});
    setPhase('on');
    await start(null);
  };
  const stopGps = () => { tracker.current?.stop(); tracker.current = null; base.current = { km, route }; setSpeed(null); };

  useEffect(() => {
    let live = true;
    lastSpot().then(p => { if (p && live) setSpot(s => (s.zoom < 15 ? { at: p, zoom: 15 } : s)); });
    roughSpot().then(p => { if (p && live) setSpot({ at: p, zoom: 15 }); });
    if (!initialType) AsyncStorage.getItem(LAST).then(v => { if (live && v && LIVE_TYPES.includes(v as CardioType)) setType(v as CardioType); }).catch(() => {});
    start(null);
    activateKeepAwakeAsync('live-record').catch(() => {});
    return () => { live = false; tracker.current?.stop(); deactivateKeepAwake('live-record').catch(() => {}); };
  }, []);
  useEffect(() => {
    if (phase !== 'on') return;
    const since = Date.now();
    const id = setInterval(() => setSecs(acc.current + Math.floor((Date.now() - since) / 1000)), 1000);
    return () => { clearInterval(id); acc.current += Math.floor((Date.now() - since) / 1000); };
  }, [phase]);

  const pause = () => { stopGps(); setPhase('paused'); };
  const resume = () => { start(); };
  const finish = () => { stopGps(); setPhase('done'); };
  const kcal = km ? cardioKcal(type, km, bodyWeight(S)) : 0;
  const avgKmh = secs > 0 ? km / (secs / 3600) : 0;
  const nowKmh = speed != null ? speed * 3.6 : null;
  const pacey = CARDIO[type].pace;

  const save = () => {
    // No distance (GPS never got a fix, e.g. on a treadmill): keep the time and let them type the km.
    if (km < 0.01) {
      if (onManual && secs >= 60) { toast(t('live.noKm')); onManual(type, Math.round(secs / 60)); return; }
      toast(t('live.tooShort')); return;
    }
    const entry: Cardio = { at: new Date().toISOString(), type, km: Math.round(km * 100) / 100, min: Math.max(1, Math.round(secs / 60)), sec: secs, kcal, ...(route.length > 1 ? { route: thin(route) } : {}), ...(photo ? { img: photo } : {}) };
    update(d => {
      const l = dayLog(d);
      l.cardio.push(entry);
      l.walk = true;
    });
    setSaved(entry);
  };

  // Run and walk lead with pace, the ride with speed.
  const tiles: [string, string, string][] = pacey
    ? [[t('live.time'), clock(secs), ''], [t('live.avgPace'), paceOf(secs, km), '/km'], [t('live.speedNow'), nowKmh != null ? comma(nowKmh, 1) : '–', 'km/h']]
    : [[t('live.time'), clock(secs), ''], [t('live.avgSpeed'), comma(avgKmh, 1), 'km/h'], [t('live.speedNow'), nowKmh != null ? comma(nowKmh, 1) : '–', 'km/h']];
  const tiles2: [string, string, string][] = [
    [pacey ? t('live.avgSpeed') : t('live.avgPace'), pacey ? comma(avgKmh, 1) : paceOf(secs, km), pacey ? 'km/h' : '/km'],
    [t('live.kcal'), fmt(kcal), 'kcal'],
    [t('live.gps'), accuracy != null && status !== 'denied' ? `±${Math.round(accuracy)}` : '–', accuracy != null && status !== 'denied' ? 'm' : ''],
  ];

  const pill = { search: [colors.warn, t('live.gpsSearch')], good: [colors.accent, t('live.gpsGood')], weak: [colors.warn, t('live.gpsWeak')], denied: [colors.bad, t('live.gpsDenied')] }[status];
  // The map gives way so the numbers and the big Pause button fit on the screen without scrolling
  // (Safari's bars leave an iPhone about 660 px).
  const short = screenH < 760;
  const mapH = Math.max(170, Math.min(phase === 'done' ? 300 : 360, screenH - insets.top - insets.bottom - (short ? 450 : 500)));

  return (
    <Modal visible animationType="slide" onRequestClose={() => (phase === 'done' || phase === 'ready' ? onClose() : setAsking(true))}>
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <ScrollView bounces={false} contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
          <View style={{ height: mapH + insets.top, backgroundColor: colors.surface2 }}>
            <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, top: 0 }}>
              <RouteMap points={route} here={phase === 'done' ? null : here} accuracy={accuracy} live={phase === 'on' || phase === 'ready'} height={mapH + insets.top} round={0} center={spot.at} zoom={spot.zoom} />
            </View>
            {here || route.length || phase === 'done' ? null : (
              <View style={{ position: 'absolute', left: 0, right: 0, bottom: 24, top: 0, alignItems: 'center', justifyContent: 'center', padding: 24, paddingTop: insets.top + 56 }}>
                <View style={{ alignItems: 'center', gap: 10, padding: 20, borderRadius: 22, backgroundColor: 'rgba(11,11,10,0.86)', maxWidth: 420 }}>
                  <Text style={{ fontFamily: fonts.display, fontSize: 26, color: colors.text, textTransform: 'uppercase', textAlign: 'center' }}>{status === 'denied' ? t('live.gpsDenied') : t('live.gpsSearch')}</Text>
                  <Text style={{ fontFamily: fonts.medium, color: colors.muted, textAlign: 'center', lineHeight: 21 }}>{status === 'denied' ? t('live.deniedHelp') : t('live.searchHelp')}</Text>
                  {status === 'denied' && onManual ? <LinkButton label={t('act.manual')} onPress={() => onManual(type)} style={{ marginTop: 8 }} /> : null}
                </View>
              </View>
            )}
            <Row style={{ position: 'absolute', top: insets.top + 12, left: 16, right: 16, justifyContent: 'space-between' }}>
              <Pressable onPress={() => (phase === 'done' || phase === 'ready' ? onClose() : setAsking(true))} hitSlop={10} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(11,11,10,0.8)', alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: colors.text, fontSize: 24, lineHeight: 26 }}>×</Text>
              </Pressable>
              {phase !== 'done' ? (
                <Row style={{ gap: 8, backgroundColor: 'rgba(11,11,10,0.85)', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20 }}>
                  <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: pill[0] }} />
                  <Text style={{ fontFamily: fonts.bold, color: colors.text, fontSize: 13 }}>{pill[1]}</Text>
                </Row>
              ) : null}
            </Row>
          </View>

          <View style={{ marginTop: -24, borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: colors.bg, paddingTop: 20, paddingHorizontal: 20, gap: 18 }}>
            <Row style={{ justifyContent: 'center', gap: 8 }}>
              {phase === 'on' ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.bad }} /> : null}
              <Text style={{ fontFamily: fonts.bold, fontSize: 12, letterSpacing: 2, color: phase === 'on' ? colors.text : colors.muted, textTransform: 'uppercase' }}>
                {phase === 'ready' ? t('live.ready') : `${t(`cardio.${type}` as Key)} · ${t(phase === 'on' ? 'live.recording' : phase === 'paused' ? 'live.paused' : 'live.done')}`}
              </Text>
            </Row>
            {phase === 'ready' ? (
              <Row style={{ gap: 6 }}>{LIVE_TYPES.map(x => <Chip key={x} label={t(`cardio.${x}` as Key)} on={type === x} onPress={() => setType(x)} style={{ flex: 1, alignItems: 'center', paddingHorizontal: 4 }} />)}</Row>
            ) : null}
            {phase === 'ready' ? null : <View style={{ alignItems: 'center' }}>
              <Text style={{ fontFamily: fonts.display, fontSize: short ? 76 : 96, lineHeight: short ? 84 : 104, color: colors.text }}>{comma(km)}</Text>
              <Text style={{ fontFamily: fonts.bold, fontSize: 13, letterSpacing: 2, color: colors.muted }}>{t('live.km')}</Text>
            </View>}
            {phase === 'ready' ? null : phase === 'done' ? (
              <Grid big items={[tiles[0], tiles[1], tiles2[1]]} />
            ) : (
              <>
                <Grid items={tiles} big />
                <Grid items={tiles2} />
              </>
            )}
            {phase === 'done' ? <Grid items={[tiles2[0]]} /> : null}

            {phase !== 'done' ? null : (
              <View style={{ gap: 12 }}>
                <RunPhoto value={photo} onChange={setPhoto} />
                <Button label={t('live.save')} onPress={save} />
                <LinkButton label={t('live.discard')} onPress={() => setAsking(true)} style={{ alignSelf: 'center', color: colors.dim }} />
              </View>
            )}
            {asking ? (
              <View style={{ gap: 10, padding: 16, borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line }}>
                <Text style={{ fontFamily: fonts.bold, color: colors.text, fontSize: 15 }}>{t('live.discardAsk')}</Text>
                <Row style={{ gap: 10 }}>
                  <Button small variant="ghost" style={{ flex: 1 }} label={t('plan.cancel')} onPress={() => setAsking(false)} />
                  <Button small style={{ flex: 1 }} label={t('live.discardYes')} onPress={onClose} />
                </Row>
              </View>
            ) : null}
            {phase === 'ready' ? <Text style={{ fontFamily: fonts.medium, fontSize: 13, color: colors.muted, textAlign: 'center', lineHeight: 19 }}>{t(status === 'good' ? 'live.readyGood' : 'live.readyWait')}</Text> : null}
            {phase !== 'done' ? <Text style={{ fontFamily: fonts.medium, fontSize: 12, color: colors.dim, textAlign: 'center' }}>{t('live.keepOpen')}</Text> : null}
            {/* Already ran without ODDO (watch, treadmill, Strava): a photo of the result instead of recording. */}
            {onWatch && km < 0.05 && phase !== 'done' ? (
              <Pressable testID="live-photo" accessibilityRole="button" onPress={async () => { if (await pickWatchPhoto()) { tracker.current?.stop(); onWatch(type); } }} style={{ padding: 14, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, gap: 2 }}>
                <Text style={{ fontFamily: fonts.bold, color: colors.text, fontSize: 15 }}>{t('act.photoTitle')}</Text>
                <Text style={{ fontFamily: fonts.medium, color: colors.muted, fontSize: 13 }}>{t('act.photoSub')}</Text>
                <Text style={{ fontFamily: fonts.bold, color: colors.accent, fontSize: 14, marginTop: 6 }}>{t('act.photoButton')}</Text>
              </Pressable>
            ) : null}
          </View>
        </ScrollView>
        {/* Pause / Weiter / Beenden stay at the bottom edge, so they are never scrolled away or behind the browser bar. */}
        {phase !== 'done' ? (
          <View style={{ paddingTop: 12, paddingBottom: insets.bottom + 12, backgroundColor: colors.bg, borderTopWidth: 1, borderColor: colors.line }}>
            {phase === 'ready' ? (
              <View style={{ alignItems: 'center' }}>
                <Round label={t('start')} onPress={go} />
              </View>
            ) : phase === 'on' ? (
              <View style={{ alignItems: 'center' }}>
                <Round label={t('cardio.pause')} onPress={pause} />
              </View>
            ) : (
              <Row style={{ justifyContent: 'center', gap: 28 }}>
                <Round label={t('cardio.resume')} onPress={resume} />
                <Round label={t('cardio.stop')} onPress={finish} ghost />
              </Row>
            )}
          </View>
        ) : null}
        {saved ? <RunShare c={saved} saved onClose={onClose} onPhoto={img => update(d => setRunPhoto(d, saved, img))} /> : null}
        <ToastHost />
      </View>
    </Modal>
  );
}

function Grid({ items, big }: { items: [string, string, string][]; big?: boolean }) {
  return (
    <Row style={{ borderRadius: 18, backgroundColor: big ? colors.surface : 'transparent', borderWidth: 1, borderColor: colors.line }}>
      {items.map(([label, value, unit], i) => (
        <View key={label} style={{ flex: 1, alignItems: 'center', paddingVertical: big ? 14 : 10, borderLeftWidth: i ? 1 : 0, borderColor: colors.line }}>
          <Text style={{ fontFamily: fonts.display, fontSize: big ? 30 : 22, color: colors.text }}>
            {value}{unit ? <Text style={{ fontFamily: fonts.bold, fontSize: big ? 13 : 11, color: colors.muted }}> {unit}</Text> : null}
          </Text>
          <Text style={{ fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1, color: colors.muted, textTransform: 'uppercase', marginTop: 2 }}>{label}</Text>
        </View>
      ))}
    </Row>
  );
}

function Round({ label, onPress, ghost }: { label: string; onPress: () => void; ghost?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={{ width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center', backgroundColor: ghost ? 'transparent' : colors.accent, borderWidth: 2, borderColor: ghost ? colors.text : colors.accent }}>
      <Text style={{ fontFamily: fonts.display, fontSize: 20, color: ghost ? colors.text : colors.ink, textTransform: 'uppercase' }}>{label}</Text>
    </Pressable>
  );
}
