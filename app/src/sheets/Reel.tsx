// The reel maker: template -> clips -> texts -> one tap -> finished 9:16 video to share.
import { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, Share, Text, View, useWindowDimensions } from 'react-native';
import { fmt, Key, t } from '../i18n';
import { dayKey, dayNumber, isTrainingDay, peekLog, sessionFor, totals } from '../logic/day';
import { exName, sessionTitle } from '../logic/names';
import { canSave, fromStored, pickMedia, ReelPlayer, ReelRenderer, saveReel, shareReel } from '../reel/device';
import { words } from '../reel/words';
import { Audience, buildSpec, ReelTemplate, seconds, templateById } from '../reel/templates';
import type { ReelMedia, ReelResult, ReelSpec } from '../reel/types';
import { myStudios, studioHome } from '../studio';
import { useApp } from '../state';
import { colors, fonts } from '../theme';
import { Icon } from '../ui/icons';
import { Bar, Body, Bold, Button, Card, Chip, Eyebrow, Field, LinkButton, Muted, Row, Sheet, Small, Stack, useToast } from '../ui/kit';
import { useInvite } from './Earn';

const MAX = 10;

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

export function ReelSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const { S } = useApp();
  const tpl = templateById(id);
  const toast = useToast();
  const code = useInvite();
  const vars = useReelVars();
  const { width } = useWindowDimensions();
  const pw = Math.min(260, width - 120);
  const [media, setMedia] = useState<ReelMedia[]>([]);
  const [lines, setLines] = useState<Record<string, string>>(() => defaults(tpl, vars));
  const [touched, setTouched] = useState(false);
  // Names that arrive later (studio from the server) fill in as long as the person has not typed yet.
  useEffect(() => { if (!touched) setLines(defaults(tpl, vars)); }, [vars.studio, vars.session]); // eslint-disable-line react-hooks/exhaustive-deps
  const aud: Audience = tpl.audience;
  const [endOn, setEndOn] = useState(true);
  const [endTitle, setEndTitle] = useState(aud === 'me' ? 'ODDO' : aud === 'studio' ? vars.studio : vars.name || 'Coach');
  const [endSub, setEndSub] = useState(t(`reel.end.${aud}.sub` as Key));
  const [endCode, setEndCode] = useState('');
  useEffect(() => { if (aud === 'me' && code && !endCode) setEndCode(code); }, [code]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (aud === 'studio' && vars.studio) setEndTitle(v => (v === t('reel.studio') ? vars.studio : v)); }, [vars.studio]); // eslint-disable-line react-hooks/exhaustive-deps
  const [phase, setPhase] = useState<'edit' | 'render' | 'done'>('edit');
  const [spec, setSpec] = useState<ReelSpec | null>(null);
  const [p, setP] = useState(0);
  const [result, setResult] = useState<ReelResult | null>(null);
  const photos = (S.progress || []).filter(x => x.img).map(x => x.img!) ;

  const add = async () => {
    const got = await pickMedia(MAX - media.length);
    if (got.length) setMedia(m => [...m, ...got].slice(0, MAX));
  };
  const useProgress = () => {
    const list = photos.length > 4 ? [photos[0], ...photos.slice(-3)] : photos;
    setMedia(list.map(fromStored));
  };
  const make = () => {
    if (!media.length) return;
    const end = endOn ? { title: endTitle.trim() || 'ODDO', sub: endSub.trim(), code: endCode.trim() || undefined, foot: t('reel.end.foot') } : undefined;
    setSpec(buildSpec(tpl, media, lines, end, true));
    setP(0);
    setResult(null);
    setPhase('render');
  };
  const caption = `${fill(t(`reel.${tpl.id}.caption` as Key), vars)}${aud === 'me' && endCode ? `\n\n${t('creator.codeLine', { code: endCode })}` : ''}\n\n#gym #fitness #dayone #oddo`;
  const fileName = `oddo-reel-${tpl.id}`;

  return (
    <Sheet visible title={t('reels.title')} onClose={onClose}>
      <Stack gap={16}>
        <Text style={{ fontFamily: fonts.display, fontSize: 40, lineHeight: 42, color: colors.text, textTransform: 'uppercase' }}>{t(`reel.${tpl.id}.name` as Key)}</Text>
        <Muted>{t(`reel.${tpl.id}.sub` as Key)} · {t('reels.meta', { n: tpl.beats.length, s: seconds(tpl) })}</Muted>

        {phase === 'render' && spec ? (
          <Stack gap={14}>
            <ReelRenderer spec={spec} media={media} width={pw} onProgress={setP}
              onDone={r => { setResult(r); setPhase('done'); }}
              onError={() => { toast(t('reel.failed')); setPhase('edit'); }} />
            <Bold style={{ textAlign: 'center' }}>{t('reel.making', { p: Math.round(p * 100) })}</Bold>
            <Bar pct={p * 100} />
            <Small style={{ textAlign: 'center' }}>{t('reel.makingSub')}</Small>
          </Stack>
        ) : phase === 'done' && result ? (
          <Stack gap={14}>
            <Text style={{ fontFamily: fonts.display, fontSize: 28, color: colors.accent, textTransform: 'uppercase', textAlign: 'center' }}>{t('reel.done')}</Text>
            <ReelPlayer uri={result.uri} width={pw} />
            <Button label={t('reel.share')} onPress={async () => { const r = await shareReel(result, fileName, caption).catch(() => 'cancelled' as const); if (r === 'saved') toast(t('reel.saved')); }} />
            {canSave ? <Button variant="ghost" label={t('reel.save')} onPress={() => { saveReel(result, fileName); toast(t('reel.saved')); }} /> : null}
            <Card style={{ borderColor: colors.accent, gap: 6 }}>
              <Body>{t('reel.soundTip')}</Body>
            </Card>
            <Card style={{ gap: 8 }}>
              <Eyebrow>{t('reel.caption')}</Eyebrow>
              <Body>{caption}</Body>
              <Button small variant="ghost" label={t('reel.shareCaption')} onPress={() => Share.share({ message: caption }).catch(() => {})} />
            </Card>
            <View style={{ alignItems: 'center' }}><LinkButton label={t('reel.again')} onPress={() => setPhase('edit')} /></View>
          </Stack>
        ) : (
          <Stack gap={16}>
            <Eyebrow>{t('reel.clips')}</Eyebrow>
            {media.length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {media.map((m, i) => (
                  <View key={`${m.uri}-${i}`} style={{ width: 70, height: 110, borderRadius: 12, backgroundColor: colors.surface2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
                    {m.kind === 'image' ? <Image source={{ uri: m.uri }} style={{ position: 'absolute', width: '100%', height: '100%' }} /> : <Icon name="video" size={26} color={colors.accent} />}
                    <Text style={{ position: 'absolute', bottom: 6, left: 6, color: colors.text, fontFamily: fonts.heavy, fontSize: 11 }}>{i + 1}{m.kind === 'video' && m.seconds ? ` · ${Math.round(m.seconds)}s` : ''}</Text>
                    <Pressable accessibilityRole="button" accessibilityLabel={t('remove')} hitSlop={8} onPress={() => setMedia(l => l.filter((_, j) => j !== i))}
                      style={{ position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.7)', alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={{ color: colors.text, fontSize: 14, lineHeight: 16 }}>×</Text>
                    </Pressable>
                  </View>
                ))}
                {media.length < MAX ? (
                  <Pressable accessibilityRole="button" onPress={add} style={{ width: 70, height: 110, borderRadius: 12, borderWidth: 1, borderColor: colors.line, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ color: colors.accent, fontSize: 28 }}>+</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : (
              <Pressable accessibilityRole="button" onPress={add} testID="reel-pick"
                style={{ borderWidth: 2, borderColor: colors.accent, borderStyle: 'dashed', borderRadius: 20, paddingVertical: 28, alignItems: 'center', gap: 8 }}>
                <Icon name="video" size={34} color={colors.accent} />
                <Text style={{ color: colors.text, fontFamily: fonts.heavy, fontSize: 17 }}>{t('reel.pick')}</Text>
              </Pressable>
            )}
            <Small>{media.length && media.length < tpl.min ? t('reel.fewHint', { n: tpl.min }) : t('reel.pickSub', { n: tpl.min })}</Small>
            {tpl.data === 'progress' && photos.length >= 2 && !media.length ? <Button small variant="ghost" label={t('reel.progressPhotos')} onPress={useProgress} /> : null}

            <Button label={t('reel.make')} disabled={!media.length} onPress={make} />

            <Eyebrow style={{ marginTop: 6 }}>{t('reel.texts')}</Eyebrow>
            <Small>{t('reel.textsSub')}</Small>
            {tpl.lines.map((l, i) => (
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
            <Small>{t('reels.free')}</Small>
          </Stack>
        )}
      </Stack>
    </Sheet>
  );
}

// A template as a small 9:16 poster: its hook in the reel's own look.
export function TemplateTile({ tpl, vars, onPress, w }: { tpl: ReelTemplate; vars: Record<string, string>; onPress: () => void; w: number }) {
  const first = tpl.lines[0];
  const ws = useMemo(() => words(fill(t(`reel.${tpl.id}.${first.id}` as Key), vars)), [tpl.id, vars.day, vars.session, vars.studio]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Pressable accessibilityRole="button" onPress={onPress} testID={`reel-tpl-${tpl.id}`}
      style={({ pressed }) => [{ width: w, gap: 8 }, pressed && { transform: [{ scale: 0.98 }] }]}>
      <View style={{ width: w, height: Math.round(w * 1.42), borderRadius: 18, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.line, padding: 12, justifyContent: 'space-between', overflow: 'hidden' }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ backgroundColor: colors.accent, borderRadius: 999, paddingVertical: 3, paddingHorizontal: 8 }}>
            <Text style={{ color: colors.ink, fontFamily: fonts.heavy, fontSize: 10 }}>{seconds(tpl)} s</Text>
          </View>
          <Text style={{ color: colors.text, fontFamily: fonts.display, fontSize: 12, opacity: 0.7 }}>ODDO</Text>
        </Row>
        <Text style={{ fontFamily: fonts.display, fontSize: first.style === 'counter' ? 40 : 24, lineHeight: first.style === 'counter' ? 44 : 27, color: first.style === 'counter' ? colors.accent : colors.text, textTransform: 'uppercase' }}>
          {ws.map((w, i) => w.map((r, j) => <Text key={`${i}-${j}`} style={r.hi ? { color: colors.accent } : null}>{r.s}{j === w.length - 1 && i < ws.length - 1 ? ' ' : ''}</Text>))}
        </Text>
        <Row style={{ gap: 3 }}>
          {tpl.beats.map((b, i) => <View key={i} style={{ flex: b, height: 4, borderRadius: 2, backgroundColor: i % 2 ? colors.dim : colors.accent }} />)}
        </Row>
      </View>
      <View>
        <Bold>{t(`reel.${tpl.id}.name` as Key)}</Bold>
        <Small numberOfLines={2}>{t(`reel.${tpl.id}.sub` as Key)}</Small>
      </View>
    </Pressable>
  );
}
