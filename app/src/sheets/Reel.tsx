// The reel maker: template -> clips -> texts -> one tap -> finished 9:16 video to share.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Platform, Pressable, ScrollView, Share, Text, View, useWindowDimensions } from 'react-native';
import { AiError, aiJson } from '../ai';
import { fmt, getLang, Key, t } from '../i18n';
import { dayKey, dayNumber, isTrainingDay, peekLog, sessionFor, totals } from '../logic/day';
import { exName, sessionTitle } from '../logic/names';
import { canSave, fromStored, musicUrl, pickMedia, ReelPlayer, ReelRenderer, ReelStage, sampleUrl, saveReel, shareReel, StageHandle, TilePreview } from '../reel/device';
import { TRACKS, trackById } from '../reel/music';
import { samplesFor } from '../reel/samples';
import { words } from '../reel/words';
import { Audience, autoFill, buildSpec, Fill, ReelTemplate, seconds, slotTimes, templateById, TEMPLATES } from '../reel/templates';
import type { ClipInfo, ReelMedia, ReelResult, ReelSpec } from '../reel/types';
import { startTrial, useTier } from '../pro';
import { countReel, reelAccess, reelWho } from '../reel/access';
import { pickPhoto, shrink } from '../media';
import { SITE } from '../site';
import { myStudios, studioHome } from '../studio';
import { useApp } from '../state';
import { colors, fonts } from '../theme';
import { Icon } from '../ui/icons';
import { Badge, Bar, Body, Bold, Button, Card, Chip, Eyebrow, Field, LinkButton, Muted, Row, Sheet, Small, Stack, useToast } from '../ui/kit';
import { useInvite } from './Earn';

const MAX = 12;

// What the app knows that a reel can show: the day, today's workout and numbers, the person's and studio's names.
export function useReelVars() {
  const { S } = useApp();
  const [studio, setStudio] = useState('');
  useEffect(() => {
    if (S.example) return;
    const own = S.biz === 'studio' ? myStudios().then(l => l?.[0]?.name || '') : Promise.resolve('');
    own.then(n => n || studioHome().then(h => h[0]?.name || '')).then(n => { if (n) setStudio(n); }).catch(() => {});
  }, [S.example, S.biz]);
  const key = dayKey();
  const day = S.plan ? dayNumber(S, key) : 1;
  const vars: Record<string, string> = { day: String(day), name: S.profile?.name || '', studio: studio || t('reel.studio') };
  if (S.plan) {
    const { session } = sessionFor(S, key);
    vars.session = sessionTitle(session);
    session.exercises.slice(0, 4).forEach((e, i) => { vars[`ex${i + 1}`] = `${exName(e)} · ${e.sets}×${e.reps}`; });
    const l = peekLog(S, key), tot = totals(l);
    vars.kcal = fmt(tot.kcal);
    vars.protein = fmt(tot.protein);
    vars.train = l.trained || l.cardio.length ? t('reel.trained') : isTrainingDay(S) ? vars.session : t('reel.notTrained');
  }
  return vars;
}

const fill = (s: string, vars: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');

function defaults(tpl: ReelTemplate, vars: Record<string, string>) {
  const out: Record<string, string> = {};
  for (const l of tpl.lines) out[l.id] = fill(t(`reel.${tpl.id}.${l.id}` as Key), vars);
  return out;
}

// What the person can do here (src/reel/access.ts): everything with Pro or on the first reel; later Free previews
// every template but saves only the free ones, with the template's own music, 1 reel a week.

export function ReelSheet({ id, onClose, onOpen }: { id: string; onClose: () => void; onOpen?: (sheet: string) => void }) {
  const { S, update } = useApp();
  const [tplId, setTplId] = useState(id);
  const tpl = templateById(tplId);
  const toast = useToast();
  const code = useInvite();
  const vars = useReelVars();
  const [tier, setTier] = useTier();
  const acc = reelAccess(S, tier);
  const pro = acc.full;
  const [wasFirst, setWasFirst] = useState(false);
  const { width } = useWindowDimensions();
  const pw = Math.min(300, width - 100);
  const stage = useRef<StageHandle>(null);
  const [media, setMedia] = useState<ReelMedia[]>([]);
  const [infos, setInfos] = useState<ClipInfo[]>([]);
  const [fillPlan, setFillPlan] = useState<Fill>([]);
  const [seed, setSeed] = useState(0);
  const [checking, setChecking] = useState<number | null>(null);
  const [track, setTrack] = useState(tpl.track);
  const [music, setMusic] = useState(true);
  const [sound, setSound] = useState(false);
  const [slotSel, setSlotSel] = useState<number | null>(null);
  const [lines, setLines] = useState<Record<string, string>>(() => defaults(tpl, vars));
  const [touched, setTouched] = useState(false);
  // Text on the video is optional (Onur 2026-12-30): a reel starts without text until people switch it on.
  const [textOn, setTextOn] = useState(false);
  const [wish, setWish] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiNote, setAiNote] = useState('');
  const [aiCaption, setAiCaption] = useState('');
  useEffect(() => { if (!touched) setLines(defaults(tpl, vars)); }, [vars.studio, vars.session, tplId]); // eslint-disable-line react-hooks/exhaustive-deps
  const aud: Audience = tpl.audience;
  const who = reelWho(S) ?? 'me';
  // Whose end card: ODDO + invite code for gym/lifestyle, the studio or the trainer for the business templates.
  const endKind = aud === 'biz' ? (who === 'me' ? 'studio' : who) : 'me';
  const [endOn, setEndOn] = useState(true);
  const [endTitle, setEndTitle] = useState(endKind === 'me' ? 'ODDO' : endKind === 'studio' ? vars.studio : vars.name || 'Coach');
  const [endSub, setEndSub] = useState(t(`reel.end.${endKind}.sub` as Key));
  const [endCode, setEndCode] = useState('');
  useEffect(() => { if (endKind === 'me' && code && !endCode) setEndCode(code); }, [code]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (endKind === 'studio' && vars.studio) setEndTitle(v => (v === t('reel.studio') ? vars.studio : v)); }, [vars.studio]); // eslint-disable-line react-hooks/exhaustive-deps
  const [phase, setPhase] = useState<'edit' | 'render' | 'done' | 'limit'>('edit');
  const [trialBusy, setTrialBusy] = useState(false);
  const [spec, setSpec] = useState<ReelSpec | null>(null);
  const [p, setP] = useState(0);
  const [result, setResult] = useState<ReelResult | null>(null);
  const photos = (S.progress || []).filter(x => x.img).map(x => x.img!);
  const times = useMemo(() => slotTimes(tpl, track), [tplId, track]); // eslint-disable-line react-hooks/exhaustive-deps

  // Without own clips the preview plays ODDO's sample pictures, so the template shows how it moves.
  const demo = useMemo(() => demoMedia(tpl), [tplId]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = media.length ? media : demo;
  const plan = media.length && fillPlan.length === tpl.slots.length ? fillPlan : demoFill(tpl);
  const end = endOn ? { title: endTitle.trim() || 'ODDO', sub: endSub.trim(), code: endCode.trim() || undefined, foot: t('reel.end.foot') } : undefined;
  const shownLines = textOn ? lines : {};
  const makeSpec = () => buildSpec(tpl, shown, plan, shownLines, end, acc.mark, { track, music, url: musicUrl, logo: acc.logo });
  const specKey = JSON.stringify([tplId, track, music, plan, shownLines, end, shown.map(m => m.uri), acc.mark, acc.logo]);
  useEffect(() => {
    if (phase !== 'edit' || checking !== null) return;
    const h = setTimeout(() => stage.current?.play(makeSpec(), shown), 250);
    return () => clearTimeout(h);
  }, [specKey, phase, checking]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => stage.current?.stop(), []);

  const refill = (list: ReelMedia[], inf: ClipInfo[], s = seed, tr = track) => setFillPlan(autoFill(tpl, inf, tr, s));
  const add = async () => {
    const got = await pickMedia(MAX - media.length);
    if (!got.length) return;
    const list = [...media, ...got].slice(0, MAX);
    setMedia(list);
    stage.current?.stop();
    setChecking(0);
    try {
      const more = await stage.current!.analyze(got, x => setChecking(x));
      const inf = [...infos, ...more].slice(0, MAX);
      setInfos(inf);
      refill(list, inf);
    } catch {
      const inf = list.map(m => ({ seconds: m.seconds || 0, video: m.kind === 'video', samples: [{ t: 0, motion: 0.05, light: 0.5, sharp: 0.05 }] }));
      setInfos(inf);
      refill(list, inf);
    }
    setChecking(null);
  };
  const removeClip = (i: number) => {
    const list = media.filter((_, j) => j !== i), inf = infos.filter((_, j) => j !== i);
    setMedia(list); setInfos(inf);
    if (list.length) refill(list, inf); else setFillPlan([]);
    setSlotSel(null);
  };
  const useProgress = async () => {
    const list = (photos.length > 4 ? [photos[0], ...photos.slice(-3)] : photos).map(fromStored);
    setMedia(list);
    setChecking(0);
    const inf = await stage.current!.analyze(list, x => setChecking(x)).catch(() => list.map(() => ({ seconds: 0, video: false, samples: [{ t: 0, motion: 0, light: 0.5, sharp: 0.05 }] })));
    setInfos(inf);
    // Progress photos stay in time order: first photo first, newest last.
    setFillPlan(tpl.slots.map((_, i) => ({ media: Math.min(list.length - 1, Math.floor((i * list.length) / tpl.slots.length)), start: 0 })));
    setChecking(null);
  };
  const shuffle = () => { const s = seed + 1; setSeed(s); if (infos.length) refill(media, infos, s); };
  const pickTrack = (id: string) => {
    if (!pro && id !== tpl.track) { toast(t('reel.proMusic')); onOpen?.('pro'); return; }
    setTrack(id); setMusic(true);
    if (infos.length) refill(media, infos, seed, id);
  };
  const changeTemplate = (nid: string) => {
    const n = templateById(nid);
    setTplId(nid); setTrack(n.track); setSlotSel(null); setAiNote('');
    if (infos.length) setFillPlan(autoFill(n, infos, n.track, seed));
  };
  const putClip = (slot: number, m: number) => {
    const next = [...plan];
    const inf = infos[m];
    const len = times.slots[slot].dur * (tpl.slots[slot].speed ?? 1);
    const start = inf?.video ? Math.max(0, Math.min(inf.seconds - len - 0.05, autoFill({ ...tpl, slots: [tpl.slots[slot]] }, [inf], track, seed)[0]?.start ?? 0)) : 0;
    next[slot] = { media: m, start };
    setFillPlan(next);
    setSlotSel(null);
  };
  const director = async () => {
    if (!pro) { toast(t('reel.aiPro')); onOpen?.('pro'); return; }
    if (!wish.trim() || !media.length) return;
    setAiBusy(true); setAiNote('');
    try {
      const list = TEMPLATES.filter(x => x.audience === aud);
      const r = await aiJson<any>('reelcut', {
        prompt: wish.trim(), lang: getLang(), template: tplId,
        templates: list.map(x => ({ id: x.id, name: t(`reel.${x.id}.name` as Key), slots: x.slots.map(s => ({ beats: s.b, need: s.need, slow: s.speed === 0.5 || undefined })), lines: x.lines.map(l => ({ id: l.id, style: l.style, slots: [l.a, l.b] })) })),
        tracks: TRACKS.map(x => ({ id: x.id, genre: x.genre, bpm: x.bpm })),
        clips: infos.map(c => ({ video: c.video, seconds: c.seconds, motion: c.samples.map(s => Math.round(Math.min(1, s.motion * 12) * 100) / 100), thumbs: (c.thumbs || []).slice(0, 2) })),
      });
      const n = templateById(TEMPLATES.some(x => x.id === r?.template && x.audience === aud) ? r.template : tplId);
      const tr = TRACKS.some(x => x.id === r?.track) ? r.track : n.track;
      const auto = autoFill(n, infos, tr, seed);
      const slots: Fill = n.slots.map((s, i) => {
        const g = r?.slots?.[i];
        const m = Number(g?.clip);
        if (!Number.isInteger(m) || m < 0 || m >= media.length) return auto[i];
        const inf = infos[m];
        const len = slotTimes(n, tr).slots[i].dur * (s.speed ?? 1);
        return { media: m, start: inf?.video ? Math.max(0, Math.min(inf.seconds - len - 0.05, Number(g?.start) || 0)) : 0 };
      });
      setTplId(n.id); setTrack(tr); setFillPlan(slots); setMusic(true);
      if (r?.texts && typeof r.texts === 'object') {
        const base = defaults(n, vars);
        for (const l of n.lines) if (typeof r.texts[l.id] === 'string' && r.texts[l.id].trim()) base[l.id] = String(r.texts[l.id]).slice(0, 80);
        setLines(base); setTouched(true); setTextOn(true);
      }
      setAiCaption(typeof r?.caption === 'string' ? r.caption.slice(0, 600) : '');
      setAiNote(typeof r?.note === 'string' ? r.note.slice(0, 200) : t('reel.aiDone'));
    } catch (e) {
      if (e instanceof AiError && e.code === 'upgrade') { toast(t('reel.aiPro')); onOpen?.('pro'); }
      else toast(e instanceof AiError && e.code === 'limit' ? t('reel.aiLimit') : t('reel.aiFail'));
    }
    setAiBusy(false);
  };
  // 7 days Pro without a card. If the free week was used already, the plans open instead.
  const trial = async () => {
    setTrialBusy(true);
    const until = await startTrial().catch(() => null);
    setTrialBusy(false);
    if (until && new Date(until).getTime() > Date.now()) { setTier('pro'); toast(t('reel.trialOn')); setWasFirst(false); if (phase === 'limit') setPhase('edit'); }
    else onOpen?.('pro');
  };
  const pickLogo = async () => {
    const p = await pickPhoto('library');
    if (!p) return;
    const logo = await shrink(p, 320, 0.9, true).catch(() => '');
    if (logo) update(d => { d.reels = { ...(d.reels || {}), logo }; });
  };
  const make = () => {
    if (!media.length) return;
    if (!acc.canMake) { stage.current?.stop(); setPhase('limit'); return; }
    if (tpl.pro && !pro) { toast(t('reel.proTpl')); onOpen?.('pro'); return; }
    setWasFirst(acc.first);
    stage.current?.stop();
    setSpec(makeSpec());
    setP(0);
    setResult(null);
    setPhase('render');
  };
  const caption = `${aiCaption || fill(t(`reel.${tpl.id}.caption` as Key), vars)}${endKind === 'me' && endCode ? `\n\n${t('creator.codeLine', { code: endCode })}` : ''}${aiCaption ? '' : '\n\n#gym #fitness #dayone #oddo'}`;
  const fileName = `oddo-reel-${tpl.id}`;
  const thumbOf = (m: number) => infos[m]?.thumb || (media[m]?.kind === 'image' ? media[m].uri : undefined);
  const others = TEMPLATES.filter(x => x.audience === aud);
  const tr = trackById(track);

  return (
    <Sheet visible title={t('reels.title')} onClose={onClose}>
      <Stack gap={16}>
        <View style={{ gap: 4 }}>
          <Row style={{ gap: 8 }}>
            <Text style={{ flex: 1, fontFamily: fonts.display, fontSize: 38, lineHeight: 40, color: colors.text, textTransform: 'uppercase' }}>{t(`reel.${tpl.id}.name` as Key)}</Text>
            {tpl.pro ? <Badge label="PRO" accent /> : null}
          </Row>
          <Muted>{t(`reel.${tpl.id}.sub` as Key)} · {t('reels.meta', { n: tpl.slots.length, s: Math.round(times.seconds) })}</Muted>
        </View>

        {phase === 'render' && spec ? (
          <Stack gap={14}>
            <ReelRenderer spec={spec} media={media} width={pw} onProgress={setP}
              onDone={r => { setResult(r); setPhase('done'); update(d => countReel(d, wasFirst, acc.pro)); }}
              onError={() => { toast(t('reel.failed')); setPhase('edit'); }} />
            <Bold style={{ textAlign: 'center' }}>{t('reel.making', { p: Math.round(p * 100) })}</Bold>
            <Bar pct={p * 100} />
            <Small style={{ textAlign: 'center' }}>{t('reel.makingSub')}</Small>
          </Stack>
        ) : phase === 'limit' ? (
          <Stack gap={14}>
            <Text style={{ fontFamily: fonts.display, fontSize: 30, lineHeight: 32, color: colors.text, textTransform: 'uppercase', textAlign: 'center' }}>{t('reel.limitTitle')}</Text>
            <Body style={{ textAlign: 'center' }}>{t('reel.limitSub')}</Body>
            <ReelOffer busy={trialBusy} onTrial={trial} plain />
            <View style={{ alignItems: 'center' }}><LinkButton label={t('back')} onPress={() => setPhase('edit')} /></View>
          </Stack>
        ) : phase === 'done' && result ? (
          <Stack gap={14}>
            <Text style={{ fontFamily: fonts.display, fontSize: 28, color: colors.accent, textTransform: 'uppercase', textAlign: 'center' }}>{t('reel.done')}</Text>
            <ReelPlayer uri={result.uri} width={pw} />
            <Button label={t('reel.share')} onPress={async () => { const r = await shareReel(result, fileName, caption).catch(() => 'cancelled' as const); if (r === 'saved') toast(t('reel.saved')); }} />
            {canSave ? <Button variant="ghost" label={t('reel.save')} onPress={() => { saveReel(result, fileName); toast(t('reel.saved')); }} /> : null}
            {wasFirst && !acc.pro ? <ReelOffer busy={trialBusy} onTrial={trial} onLater={() => setWasFirst(false)} /> : null}
            {!wasFirst && !acc.pro ? (
              <Pressable accessibilityRole="button" onPress={() => onOpen?.('pro')}>
                <Card style={{ gap: 4 }}><Bold>{t('reel.upsell')}</Bold><Small>{t('reel.upsellSub')}</Small></Card>
              </Pressable>
            ) : null}
            <Card style={{ gap: 6 }}><Body>{music ? t('reel.musicTip') : t('reel.soundTip')}</Body></Card>
            <Card style={{ gap: 8 }}>
              <Eyebrow>{t('reel.caption')}</Eyebrow>
              <Body>{caption}</Body>
              <Button small variant="ghost" label={t('reel.shareCaption')} onPress={() => Share.share({ message: caption }).catch(() => {})} />
            </Card>
            <View style={{ alignItems: 'center' }}><LinkButton label={t('reel.again')} onPress={() => setPhase('edit')} /></View>
          </Stack>
        ) : (
          <Stack gap={16}>
            <View>
              <ReelStage ref={stage} width={pw} sound={sound} />
              {checking !== null ? (
                <View style={{ position: 'absolute', left: (width - 32 - pw) / 2 > 0 ? undefined : 0, alignSelf: 'center', width: pw, height: Math.round((pw * 16) / 9), borderRadius: 18, backgroundColor: 'rgba(0,0,0,0.78)', alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 }}>
                  <Text style={{ color: colors.accent, fontFamily: fonts.display, fontSize: 26, textAlign: 'center', textTransform: 'uppercase' }}>{t('reel.checking')}</Text>
                  <View style={{ width: '80%' }}><Bar pct={checking * 100} /></View>
                  <Small style={{ textAlign: 'center' }}>{t('reel.checkingSub')}</Small>
                </View>
              ) : !media.length ? (
                <View pointerEvents="none" style={{ position: 'absolute', top: 12, alignSelf: 'center', backgroundColor: 'rgba(0,0,0,0.65)', borderRadius: 999, paddingVertical: 5, paddingHorizontal: 12 }}>
                  <Text style={{ color: colors.text, fontFamily: fonts.heavy, fontSize: 12 }}>{t('reel.sample')}</Text>
                </View>
              ) : null}
            </View>
            <Row style={{ justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Chip label={sound ? t('reel.soundOn') : t('reel.soundOff')} on={sound} onPress={() => setSound(v => !v)} />
              {media.length ? <Chip label={t('reel.shuffle')} onPress={shuffle} /> : null}
            </Row>

            {!media.length ? (
              <Pressable accessibilityRole="button" onPress={add} testID="reel-pick"
                style={{ borderWidth: 2, borderColor: colors.accent, borderStyle: 'dashed', borderRadius: 20, paddingVertical: 22, alignItems: 'center', gap: 6 }}>
                <Icon name="video" size={30} color={colors.accent} />
                <Text style={{ color: colors.text, fontFamily: fonts.heavy, fontSize: 17 }}>{t('reel.pick')}</Text>
                <Small style={{ textAlign: 'center', paddingHorizontal: 16 }}>{t('reel.pickSub2', { n: tpl.slots.length })}</Small>
              </Pressable>
            ) : null}
            {tpl.data === 'progress' && photos.length >= 2 && !media.length ? <Button small variant="ghost" label={t('reel.progressPhotos')} onPress={useProgress} /> : null}

            {media.length && checking === null ? (
              <Stack gap={8}>
                <Eyebrow>{t('reel.slots')}</Eyebrow>
                <Small>{slotSel === null ? t('reel.slotsSub') : t('reel.slotPick', { n: slotSel + 1 })}</Small>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 2 }}>
                  {tpl.slots.map((s, i) => {
                    const f = plan[i];
                    const th = f ? thumbOf(f.media) : undefined;
                    return (
                      <Pressable key={i} accessibilityRole="button" onPress={() => setSlotSel(slotSel === i ? null : i)} testID={`reel-slot-${i}`}
                        style={{ width: 52, height: 92, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.surface2, borderWidth: 2, borderColor: slotSel === i ? colors.accent : s.need === 'hero' ? colors.dim : 'transparent' }}>
                        {th ? <Image source={{ uri: th }} style={{ position: 'absolute', width: '100%', height: '100%' }} /> : null}
                        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', paddingVertical: 2 }}>
                          <Text style={{ color: colors.text, fontFamily: fonts.heavy, fontSize: 10, textAlign: 'center' }}>{times.slots[i].dur.toFixed(1)}s{s.speed === 0.5 ? ' 🐢' : ''}</Text>
                        </View>
                        <Text style={{ position: 'absolute', top: 3, left: 5, color: colors.accent, fontFamily: fonts.heavy, fontSize: 10 }}>{i + 1}</Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
                <Eyebrow style={{ marginTop: 6 }}>{t('reel.clips')} · {media.length}</Eyebrow>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
                  {media.map((m, i) => {
                    const th = thumbOf(i);
                    return (
                      <Pressable key={`${m.uri}-${i}`} accessibilityRole="button" onPress={() => (slotSel !== null ? putClip(slotSel, i) : null)}
                        style={{ width: 64, height: 110, borderRadius: 12, backgroundColor: colors.surface2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: slotSel !== null ? colors.accent : 'transparent' }}>
                        {th ? <Image source={{ uri: th }} style={{ position: 'absolute', width: '100%', height: '100%' }} /> : <Icon name="video" size={24} color={colors.accent} />}
                        <Text style={{ position: 'absolute', bottom: 5, left: 6, color: colors.text, fontFamily: fonts.heavy, fontSize: 11 }}>{i + 1}{m.kind === 'video' && infos[i]?.seconds ? ` · ${Math.round(infos[i].seconds)}s` : ''}</Text>
                        <Pressable accessibilityRole="button" accessibilityLabel={t('remove')} hitSlop={8} onPress={() => removeClip(i)}
                          style={{ position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.7)', alignItems: 'center', justifyContent: 'center' }}>
                          <Text style={{ color: colors.text, fontSize: 14, lineHeight: 16 }}>×</Text>
                        </Pressable>
                      </Pressable>
                    );
                  })}
                  {media.length < MAX ? (
                    <Pressable accessibilityRole="button" onPress={add} style={{ width: 64, height: 110, borderRadius: 12, borderWidth: 1, borderColor: colors.line, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={{ color: colors.accent, fontSize: 28 }}>+</Text>
                    </Pressable>
                  ) : null}
                </ScrollView>
                {media.length < Math.min(tpl.min, 3) ? <Small>{t('reel.fewHint', { n: tpl.min })}</Small> : null}
              </Stack>
            ) : null}

            {acc.first ? <Small style={{ textAlign: 'center', color: colors.accent }}>{t('reel.firstFree')}</Small> : null}
            <Button label={!acc.canMake ? t('reel.makeWeek') : tpl.pro && !pro ? t('reel.makePro') : t('reel.make')} disabled={!media.length || checking !== null} onPress={make} />

            {/* AI director */}
            <Card style={{ gap: 10, borderColor: colors.accent }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Bold>{t('reel.ai')}</Bold>
                <Badge label="PRO" accent />
              </Row>
              <Small>{t('reel.aiSub')}</Small>
              <Field value={wish} onChangeText={setWish} placeholder={t(`reel.aiPh.${endKind}` as Key)} multiline maxLength={400} />
              <Button small label={aiBusy ? t('reel.aiBusy') : pro ? t('reel.aiGo') : t('reel.aiUnlock')} disabled={aiBusy || (pro && (!wish.trim() || !media.length))} onPress={director} />
              {pro && !media.length ? <Small>{t('reel.aiNeedClips')}</Small> : null}
              {aiNote ? <Body style={{ color: colors.accent }}>{aiNote}</Body> : null}
            </Card>

            <Eyebrow style={{ marginTop: 4 }}>{t('reel.music')}</Eyebrow>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              <Chip label={t('reel.noMusic')} on={!music} onPress={() => setMusic(v => !v)} />
              {TRACKS.map(x => (
                <Chip key={x.id} label={`${x.title}${!pro && x.id !== tpl.track ? ' 🔒' : ''}`} sub={`${x.genre} · ${x.bpm} BPM`} on={music && track === x.id} onPress={() => pickTrack(x.id)} />
              ))}
            </ScrollView>
            <Small>{music ? t('reel.musicNow', { t: tr.title }) : t('reel.soundTip')}</Small>

            <Eyebrow style={{ marginTop: 4 }}>{t('reel.other')}</Eyebrow>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {others.map(x => <Chip key={x.id} label={`${t(`reel.${x.id}.name` as Key)}${x.pro ? ' · PRO' : ''}`} on={x.id === tplId} onPress={() => changeTemplate(x.id)} />)}
            </ScrollView>

            <Eyebrow style={{ marginTop: 4 }}>{t('reel.texts')}</Eyebrow>
            <Chip label={t('reel.textOn')} on={textOn} onPress={() => setTextOn(v => !v)} />
            {textOn ? <Small>{t('reel.textsSub')}</Small> : <Small>{t('reel.textOff')}</Small>}
            {textOn && tpl.lines.map((l, i) => (
              <Field key={l.id} label={`${i + 1}`} value={lines[l.id] ?? ''} maxLength={80}
                onChangeText={v => { setTouched(true); setLines(x => ({ ...x, [l.id]: v })); }} />
            ))}
            <Eyebrow style={{ marginTop: 6 }}>{t('reel.end')}</Eyebrow>
            <Chip label={t('reel.endOn')} on={endOn} onPress={() => setEndOn(v => !v)} />
            {endOn ? (
              <Stack gap={10}>
                <Field label={t('reel.endTitle')} value={endTitle} onChangeText={setEndTitle} maxLength={30} />
                <Field label={t('reel.endSub')} value={endSub} onChangeText={setEndSub} maxLength={60} />
                <Field label={t('reel.endCode')} value={endCode} onChangeText={setEndCode} maxLength={16} autoCapitalize="characters" />
              </Stack>
            ) : null}
            <Eyebrow style={{ marginTop: 6 }}>{t('reel.logo')}</Eyebrow>
            {tier === 'ultimate' ? (
              <Row style={{ gap: 12 }}>
                {S.reels?.logo ? <Image source={{ uri: S.reels.logo }} style={{ width: 56, height: 56, borderRadius: 10, backgroundColor: colors.surface2 }} resizeMode="contain" /> : null}
                <Button small variant="ghost" label={S.reels?.logo ? t('reel.logoChange') : t('reel.logoPick')} onPress={pickLogo} />
                {S.reels?.logo ? <LinkButton label={t('remove')} onPress={() => update(d => { if (d.reels) delete d.reels.logo; })} /> : null}
              </Row>
            ) : (
              <Pressable accessibilityRole="button" onPress={() => onOpen?.('pro')}>
                <Row style={{ gap: 8 }}><Badge label="Ultimate" accent /><Small style={{ flex: 1 }}>{t('reel.logoUlt')}</Small></Row>
              </Pressable>
            )}
            <Small>{acc.pro ? t('reel.planPro') : acc.first ? t('reel.planFirst') : acc.weekUsed ? t('reel.planUsed') : t('reel.planFree')}</Small>
          </Stack>
        )}
      </Stack>
    </Sheet>
  );
}

// Shown right after the first reel (and when this week's free reel is used): the Pro week, no card.
function ReelOffer({ busy, onTrial, onLater, plain }: { busy: boolean; onTrial: () => void; onLater?: () => void; plain?: boolean }) {
  return (
    <Card style={{ gap: 10, borderColor: colors.accent, borderWidth: 2 }}>
      {!plain ? <Text style={{ fontFamily: fonts.display, fontSize: 24, lineHeight: 27, color: colors.accent, textTransform: 'uppercase' }}>{t('reel.offerTitle')}</Text> : null}
      <Body>{t('reel.offerSub')}</Body>
      <Stack gap={4}>
        {(['o1', 'o2', 'o3', 'o4'] as const).map(k => <Row key={k} style={{ gap: 8 }}><Text style={{ color: colors.accent, fontFamily: fonts.heavy, fontSize: 14 }}>✓</Text><Small style={{ flex: 1 }}>{t(`reel.offer.${k}` as Key)}</Small></Row>)}
      </Stack>
      <Button label={busy ? '…' : t('reel.offerGo')} disabled={busy} onPress={onTrial} />
      <Small style={{ textAlign: 'center' }}>{t('reel.offerFine')}</Small>
      {onLater ? <View style={{ alignItems: 'center' }}><LinkButton label={t('reel.offerLater')} onPress={onLater} /></View> : null}
    </Card>
  );
}

// The template's own sample clips, until people add theirs.
const demoMedia = (tpl: ReelTemplate): ReelMedia[] => samplesFor(tpl.id).map(f => ({ uri: sampleUrl(`/app/reels/clips/${f}.mp4`), kind: 'video' as const, seconds: 5 }));
const demoFill = (tpl: ReelTemplate): Fill => autoFill(tpl, samplesFor(tpl.id).map(() => ({ seconds: 5, video: true, samples: [0.5, 1.5, 2.5, 3.5, 4.5].map(t => ({ t, motion: 0.05, light: 0.5, sharp: 0.08 })) })), tpl.track, 1);

// A template as a small 9:16 poster: its hook in the reel's own look, its rhythm as a bar, its music.
export function TemplateTile({ tpl, vars, onPress, w, locked }: { tpl: ReelTemplate; vars: Record<string, string>; onPress: () => void; w: number; locked?: boolean }) {
  const first = tpl.lines[0];
  const ws = useMemo(() => words(fill(t(`reel.${tpl.id}.${first.id}` as Key), vars)), [tpl.id, vars.day, vars.session, vars.studio]); // eslint-disable-line react-hooks/exhaustive-deps
  const tr = trackById(tpl.track);
  return (
    <Pressable accessibilityRole="button" onPress={onPress} testID={`reel-tpl-${tpl.id}`}
      style={({ pressed }) => [{ width: w, gap: 8 }, pressed && { transform: [{ scale: 0.98 }] }]}>
      <View style={{ width: w, height: Math.round(w * 1.5), borderRadius: 18, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' }}>
        <TilePreview id={tpl.id} />
        <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.25)' }} />
        <View style={{ flex: 1, padding: 12, justifyContent: 'space-between' }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ backgroundColor: colors.accent, borderRadius: 999, paddingVertical: 3, paddingHorizontal: 8 }}>
              <Text style={{ color: colors.ink, fontFamily: fonts.heavy, fontSize: 10 }}>{seconds(tpl)} s · {tpl.slots.length}</Text>
            </View>
            {tpl.pro ? <Text style={{ color: colors.ink, backgroundColor: colors.text, fontFamily: fonts.heavy, fontSize: 10, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, overflow: 'hidden' }}>{locked ? '🔒 PRO' : 'PRO'}</Text> : <Text style={{ color: colors.text, fontFamily: fonts.display, fontSize: 12, opacity: 0.8 }}>ODDO</Text>}
          </Row>
          <Text style={{ fontFamily: fonts.display, fontSize: first.style === 'counter' ? 40 : 23, lineHeight: first.style === 'counter' ? 44 : 26, color: first.style === 'counter' ? colors.accent : colors.text, textTransform: 'uppercase', textShadowColor: 'rgba(0,0,0,0.7)', textShadowRadius: 8 }}>
            {ws.map((wd, i) => wd.map((r, j) => <Text key={`${i}-${j}`} style={r.hi ? { color: colors.accent } : null}>{r.s}{j === wd.length - 1 && i < ws.length - 1 ? ' ' : ''}</Text>))}
          </Text>
          <View style={{ gap: 6 }}>
            <Text style={{ color: colors.text, fontFamily: fonts.heavy, fontSize: 10 }}>♪ {tr.title} · {tr.bpm} BPM</Text>
            <Row style={{ gap: 2 }}>
              {tpl.slots.map((s, i) => <View key={i} style={{ flex: s.b, height: 5, borderRadius: 2, backgroundColor: s.need === 'hero' ? colors.accent : i % 2 ? colors.dim : colors.text }} />)}
            </Row>
          </View>
        </View>
      </View>
      <View>
        <Bold>{t(`reel.${tpl.id}.name` as Key)}</Bold>
        <Small numberOfLines={2}>{t(`reel.${tpl.id}.sub` as Key)}</Small>
      </View>
    </Pressable>
  );
}
