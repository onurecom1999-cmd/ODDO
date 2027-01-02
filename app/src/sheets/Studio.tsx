import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Animated, Linking, Pressable, Share, Text, View } from 'react-native';
import { getLang, Key, LOCALE, t } from '../i18n';
import {
  addClass, bookClass, checkin, CheckinResult, classes, clearPendingStudioCode, createStudio, crowdLevel, daysLeft, deleteClass, extend,
  joinStudio, leaveStudio, Member, members, myPass, MyStudio, myStudios, Overview, overview, pendingStudioCode, removeMember, RunStudio,
  setMemberUntil, StudioClass, StudioError, studioHome, studioInvite, unbookClass,
} from '../studio';
import { useApp } from '../state';
import { colors, fonts } from '../theme';
import { Body, Bold, Button, Card, Chip, Chips, Eyebrow, Field, H2, LinkButton, Muted, Row, Sheet, Small, Stack, useToast } from '../ui/kit';
import { EarningsCard } from './Partner';
import { QR } from '../ui/QR';
import { Scanner } from '../ui/Scanner';
import { CoachError, joinCoach } from '../coach';
import { CASH, INVITE_RE, redeemInvite } from '../partner';
import { CoachSheet } from './Coach';
import { Avatar, MEN, QrIcon, useLoop, WelcomeFlash, WOMEN } from '../ui/studioBits';

const errText = (e: unknown) => t(`studio.err.${e instanceof StudioError ? e.code : 'failed'}` as Key);
const fmtDate = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString(LOCALE[getLang()], { day: 'numeric', month: 'short', year: 'numeric' });
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString(LOCALE[getLang()], { hour: '2-digit', minute: '2-digit' });
const fmtDay = (iso: string) => {
  const d = new Date(iso), now = new Date();
  const diff = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86400000);
  return diff === 0 ? t('studio.today') : diff === 1 ? t('studio.tomorrow') : d.toLocaleDateString(LOCALE[getLang()], { weekday: 'short', day: 'numeric', month: 'short' });
};
const crowdColor = { low: colors.accent, mid: colors.warn, high: colors.bad };

// Joins a studio from an invite link once the person is set up.
export function useStudioSync(onJoined: () => void) {
  const { S } = useApp();
  const toast = useToast();
  useEffect(() => {
    if (S.example) return;
    const code = pendingStudioCode();
    if (!code) return;
    joinStudio(code).then(s => { toast(t('studio.joined', { name: s.name })); onJoined(); }, e => toast(errText(e))).finally(clearPendingStudioCode);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}

// A code typed on the start screen: a studio's, a trainer's (6 characters) or a friend's invite (7), so try them in turn.
const ANY = 'oddo.anyCode';
export function setStartCode(code: string) { try { globalThis.localStorage?.setItem(ANY, code.trim().toUpperCase()); } catch {} }
// An invite link (?r=ABC2345) is kept the same way, so the friend joins once set up.
try {
  const r = new URLSearchParams((globalThis as { location?: { search?: string } }).location?.search || '').get('r')?.toUpperCase();
  if (r && INVITE_RE.test(r)) setStartCode(r);
} catch {}
export type Joined = { kind: 'studio' | 'coach' | 'friend'; name: string };
// Joins the studio, trainer or friend behind a code. Throws 'unknown' when nobody has it.
export async function joinAnyCode(code: string): Promise<Joined> {
  if (INVITE_RE.test(code)) {
    try { const f = await redeemInvite(code); return { kind: 'friend', name: f.name }; }
    catch (e) { throw e instanceof Error && e.message === 'code not found' ? new Error('unknown') : e; }
  }
  try { const s = await joinStudio(code); return { kind: 'studio', name: s.name }; }
  catch (e) { if (!(e instanceof StudioError) || e.code !== 'not_found') throw e; }
  try { const c = await joinCoach(code); return { kind: 'coach', name: c.name }; }
  catch (e) { throw e instanceof CoachError && e.code === 'not_found' ? new Error('unknown') : e; }
}
const FRIEND_ERR: Record<string, Key> = { 'own code': 'friend.err.own', 'already referred': 'friend.err.referred', 'already paying': 'friend.err.paying' };
// A friend's code that can never work for this person (own code, already invited, already paying).
const friendFinal = (e: unknown) => e instanceof Error && e.message in FRIEND_ERR;
export const anyCodeError = (e: unknown) => (e instanceof Error && e.message === 'unknown' ? t('start.codeUnknown')
  : friendFinal(e) ? t(FRIEND_ERR[(e as Error).message]) : e instanceof CoachError ? t(`coach.err.${e.code}` as Key) : errText(e));
export const joinedText = (r: Joined) => t(r.kind === 'studio' ? 'studio.joined' : r.kind === 'coach' ? 'coach.joined' : 'friend.joined', { name: r.name || t('friend.someone') });

export function useStartCode(onStudio: () => void, onCoach: () => Promise<unknown>) {
  const { S } = useApp();
  const toast = useToast();
  useEffect(() => {
    if (S.example) return;
    let code: string | null = null;
    try { code = globalThis.localStorage?.getItem(ANY) ?? null; } catch {}
    if (!code) return;
    joinAnyCode(code).then(async r => {
      toast(joinedText(r));
      if (r.kind === 'studio') onStudio(); else if (r.kind === 'coach') await onCoach();
      try { globalThis.localStorage?.removeItem(ANY); } catch {}
    }, e => {
      toast(anyCodeError(e));
      if ((e instanceof Error && e.message === 'unknown') || friendFinal(e)) try { globalThis.localStorage?.removeItem(ANY); } catch {}
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}

// ---------- the member's side ----------

// On Today: the membership card, how busy the gym is and the next classes, like the studio's own app.
export function StudioCard({ refresh }: { refresh: number }) {
  const { S } = useApp();
  const toast = useToast();
  const [list, setList] = useState<MyStudio[]>([]);
  const [pass, setPass] = useState<MyStudio | null>(null);
  const [inside, setInside] = useState<MyStudio | null>(null);
  const load = useCallback(() => studioHome().then(setList, () => {}), []);
  useEffect(() => { if (!S.example) load(); }, [load, refresh, S.example]);
  if (!list.length) return null;
  const name = S.profile?.name?.trim() || t('studio.member');
  const toggle = async (c: StudioClass) => {
    try { if (c.mine) { await unbookClass(c.id); toast(t('studio.unbooked')); } else { await bookClass(c.id); toast(t('studio.booked', { title: c.title })); } load(); }
    catch (e) { toast(errText(e)); }
  };
  return (
    <>
      {list.map(s => (
        <View key={s.id} style={{ gap: 12 }}>
          <MemberCard s={s} name={name} onCheckin={() => setPass(s)} />
          <CrowdCard s={s} />
          {s.classes.length ? <ClassList s={s} onToggle={toggle} /> : null}
        </View>
      ))}
      {pass ? <PassSheet studio={pass} onClose={() => { setPass(null); load(); }} onCheckedIn={() => { setInside(pass); setPass(null); load(); }} /> : null}
      <WelcomeFlash visible={!!inside} name={name} title={t('studio.inTitle')} line={t('studio.welcome', { n: name.split(' ')[0] })}
        sub={inside ? t('studio.welcomeSub', { name: inside.name }) : undefined} onDone={() => setInside(null)} />
    </>
  );
}

// The lime membership card: who, until when, and the one button that matters at the door.
function MemberCard({ s, name, onCheckin }: { s: MyStudio; name: string; onCheckin: () => void }) {
  const shine = useLoop(3200);
  const left = s.member_until ? daysLeft(s.member_until) : null;
  const expired = left != null && left < 0;
  const span = s.member_until && s.joined_at ? (Date.parse(s.member_until + 'T23:59:59') - Date.parse(s.joined_at)) / 86400000 : 0;
  const share = left != null && span > 0 ? Math.min(1, Math.max(0.03, left / span)) : null;
  const bg = expired ? colors.bad : colors.accent;
  return (
    <View testID="studio-card" style={{ backgroundColor: bg, borderRadius: 26, padding: 20, gap: 16, overflow: 'hidden' }}>
      <View style={{ position: 'absolute', right: -50, top: -50, width: 190, height: 190, borderRadius: 95, borderWidth: 30, borderColor: 'rgba(11,11,10,0.07)' }} />
      {expired ? null : <Animated.View pointerEvents="none" style={{ position: 'absolute', top: -60, bottom: -60, width: 70, backgroundColor: 'rgba(255,255,255,0.35)',
        transform: [{ rotate: '20deg' }, { translateX: shine.interpolate({ inputRange: [0, 1], outputRange: [-160, 620] }) }] }} />}
      <Row style={{ justifyContent: 'space-between', gap: 10 }}>
        <Text numberOfLines={1} style={{ flex: 1, fontFamily: fonts.heavy, fontSize: 13, letterSpacing: 1, color: colors.ink, textTransform: 'uppercase' }}>{s.name}</Text>
        <Row style={{ gap: 6, backgroundColor: colors.ink, borderRadius: 999, paddingVertical: 5, paddingHorizontal: 10 }}>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: bg }} />
          <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: bg }}>{t(expired ? 'studio.expired' : 'studio.active')}</Text>
        </Row>
      </Row>
      <Row style={{ gap: 14 }}>
        <Avatar name={name} size={76} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: 'rgba(11,11,10,0.6)', textTransform: 'uppercase', letterSpacing: 1 }}>{t('studio.member')}</Text>
          <Text numberOfLines={2} style={{ fontFamily: fonts.display, fontSize: 30, lineHeight: 34, color: colors.ink, textTransform: 'uppercase' }}>{name}</Text>
        </View>
      </Row>
      {left != null ? (
        <View style={{ gap: 8 }}>
          <Row style={{ alignItems: 'flex-end', justifyContent: 'space-between', gap: 10 }}>
            <Text style={{ fontFamily: fonts.semibold, fontSize: 14, color: colors.ink, flex: 1 }}>
              {expired ? t('studio.expiredHint') : t('studio.validUntil', { date: fmtDate(s.member_until!) })}
            </Text>
            {expired ? null : <Text style={{ fontFamily: fonts.display, fontSize: 40, lineHeight: 44, color: colors.ink }}>{left} <Text style={{ fontSize: 16 }}>{t(left === 1 ? 'studio.dayWord' : 'studio.daysWord').toUpperCase()}</Text></Text>}
          </Row>
          {share != null && !expired ? (
            <View style={{ height: 6, borderRadius: 3, backgroundColor: 'rgba(11,11,10,0.15)', overflow: 'hidden' }}>
              <View style={{ width: `${share * 100}%`, height: 6, backgroundColor: colors.ink }} />
            </View>
          ) : null}
        </View>
      ) : <Text style={{ fontFamily: fonts.semibold, fontSize: 14, color: colors.ink }}>{t('studio.memberOpen')}</Text>}
      <Pressable accessibilityRole="button" testID="studio-checkin" onPress={onCheckin}
        style={({ pressed }) => ({ flexDirection: 'row', gap: 10, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.ink, borderRadius: 16, paddingVertical: 15, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
        <QrIcon size={22} color={bg} />
        <Text style={{ fontFamily: fonts.display, fontSize: 20, letterSpacing: 1, color: bg, textTransform: 'uppercase' }}>{t('studio.checkin')}</Text>
      </Pressable>
      {s.last_visit ? <Text style={{ fontFamily: fonts.semibold, fontSize: 12, color: 'rgba(11,11,10,0.6)', textAlign: 'center' }}>{t('studio.lastVisit', { d: `${fmtDay(s.last_visit)}, ${fmtTime(s.last_visit)}` })}</Text> : null}
    </View>
  );
}

// How full the gym is right now, with women and men once enough people are in to keep it anonymous.
function CrowdCard({ s }: { s: MyStudio }) {
  const lvl = crowdLevel(s.crowd, s.capacity);
  const c = crowdColor[lvl];
  const cap = Math.max(1, s.capacity);
  const f = s.crowd_f ?? 0, m = s.crowd_m ?? 0;
  const split = s.crowd >= 5 && f + m > 0;
  return (
    <Card style={{ gap: 12 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row style={{ gap: 8 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c }} />
          <Text style={{ fontFamily: fonts.heavy, fontSize: 16, color: colors.text }}>{t('studio.crowdNow')}</Text>
        </Row>
        <View style={{ backgroundColor: c, borderRadius: 999, paddingVertical: 4, paddingHorizontal: 10 }}>
          <Text style={{ fontFamily: fonts.heavy, fontSize: 12, color: colors.ink, textTransform: 'capitalize' }}>{t(`studio.crowd.${lvl}` as Key)}</Text>
        </View>
      </Row>
      <Row style={{ alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <View>
          <Text style={{ fontFamily: fonts.display, fontSize: 48, lineHeight: 52, color: colors.text }}>{s.crowd}<Text style={{ fontSize: 20, color: colors.dim }}> / {s.capacity}</Text></Text>
          <Small>{t('studio.inNow')}</Small>
        </View>
        {split ? (
          <Row style={{ gap: 16, paddingBottom: 4 }}>
            <View style={{ alignItems: 'center' }}>
              <Text style={{ fontFamily: fonts.display, fontSize: 26, color: WOMEN }}>♀ {f}</Text>
              <Text style={{ fontFamily: fonts.semibold, fontSize: 11, color: colors.muted }}>{t('studio.women')}</Text>
            </View>
            <View style={{ alignItems: 'center' }}>
              <Text style={{ fontFamily: fonts.display, fontSize: 26, color: MEN }}>♂ {m}</Text>
              <Text style={{ fontFamily: fonts.semibold, fontSize: 11, color: colors.muted }}>{t('studio.men')}</Text>
            </View>
          </Row>
        ) : null}
      </Row>
      <View style={{ height: 12, borderRadius: 6, backgroundColor: colors.surface2, overflow: 'hidden', flexDirection: 'row' }}>
        {split ? (
          <>
            <View style={{ width: `${(f / cap) * 100}%`, backgroundColor: WOMEN }} />
            <View style={{ width: `${(m / cap) * 100}%`, backgroundColor: MEN }} />
            <View style={{ width: `${(Math.max(0, s.crowd - f - m) / cap) * 100}%`, backgroundColor: colors.muted }} />
          </>
        ) : <View style={{ width: `${Math.min(100, Math.max(3, (s.crowd / cap) * 100))}%`, backgroundColor: c }} />}
      </View>
      <Small>{t('studio.pctFull', { p: Math.round((s.crowd / cap) * 100) })}</Small>
    </Card>
  );
}

// The next classes, booked with one tap.
function ClassList({ s, onToggle }: { s: MyStudio; onToggle: (c: StudioClass) => void }) {
  return (
    <Card style={{ gap: 4 }}>
      <Text style={{ fontFamily: fonts.heavy, fontSize: 16, color: colors.text, marginBottom: 4 }}>{t('studio.classes')}</Text>
      {s.classes.slice(0, 3).map((c, i) => {
        const full = c.booked >= c.capacity && !c.mine;
        return (
          <Row key={c.id} style={{ gap: 12, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: colors.line }}>
            <View style={{ width: 58 }}>
              <Text style={{ fontFamily: fonts.display, fontSize: 20, color: colors.text }}>{fmtTime(c.starts_at)}</Text>
              <Small style={{ fontSize: 11 }}>{fmtDay(c.starts_at)}</Small>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: colors.text }}>{c.title}</Text>
              <Small>{[c.trainer, `${c.minutes} min`, full ? t('studio.full') : t('studio.spots', { n: Math.max(0, c.capacity - c.booked) })].filter(Boolean).join(' · ')}</Small>
            </View>
            <Pressable accessibilityRole="button" disabled={full} onPress={() => onToggle(c)}
              style={{ paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: c.mine ? colors.accent : colors.line, backgroundColor: c.mine ? colors.accent : 'transparent', opacity: full ? 0.4 : 1 }}>
              <Text style={{ fontFamily: fonts.heavy, fontSize: 13, color: c.mine ? colors.ink : colors.text }}>{c.mine ? t('studio.bookedShort') : full ? t('studio.full') : t('studio.book')}</Text>
            </Pressable>
          </Row>
        );
      })}
    </Card>
  );
}

// The member's check-in code: QR plus digits, renewed every 2 minutes.
// While it is open we watch for the desk's scan, so the member sees "you're in" on their own phone.
export function PassSheet({ studio, onClose, onCheckedIn }: { studio: MyStudio; onClose: () => void; onCheckedIn?: () => void }) {
  const toast = useToast();
  const [p, setP] = useState<{ code: string; expires_at: string } | null>(null);
  const [now, setNow] = useState(Date.now());
  const load = useCallback(() => myPass().then(setP, e => toast(errText(e))), [toast]);
  useEffect(() => { load(); const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, [load]);
  const secs = p ? Math.max(0, Math.round((Date.parse(p.expires_at) - now) / 1000)) : 0;
  useEffect(() => { if (p && secs === 0) load(); }, [p, secs, load]);
  useEffect(() => {
    if (!onCheckedIn) return;
    const before = studio.last_visit ? Date.parse(studio.last_visit) : 0;
    const id = setInterval(() => {
      studioHome().then(l => {
        const v = l.find(x => x.id === studio.id)?.last_visit;
        if (v && Date.parse(v) > before) { clearInterval(id); onCheckedIn(); }
      }, () => {});
    }, 3000);
    return () => clearInterval(id);
  }, [studio.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Sheet visible title={studio.name} onClose={onClose}>
      <Stack gap={18} style={{ alignItems: 'center', paddingTop: 10 }}>
        <H2 style={{ textAlign: 'center' }}>{t('studio.passTitle')}</H2>
        {p ? (
          <View testID="studio-pass" style={{ padding: 14, backgroundColor: '#ffffff', borderRadius: 20 }}>
            <QR value={`ODDO:${p.code}`} size={240} />
          </View>
        ) : <ActivityIndicator color={colors.accent} />}
        {p ? <Text selectable style={{ fontFamily: fonts.display, fontSize: 44, letterSpacing: 8, color: colors.text }}>{p.code.slice(0, 3)} {p.code.slice(3)}</Text> : null}
        <Muted style={{ textAlign: 'center' }}>{t('studio.passSub', { s: secs })}</Muted>
      </Stack>
    </Sheet>
  );
}

// In the settings: join a studio with its code, or leave one.
export function MyStudioSection({ onChange }: { onChange: () => void }) {
  const { S } = useApp();
  const toast = useToast();
  const [list, setList] = useState<MyStudio[] | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => studioHome().then(setList, () => setList([])), []);
  useEffect(() => { if (!S.example) load(); }, [load, S.example]);
  if (S.example) return <Muted>{t('coach.exampleOff')}</Muted>;
  const join = async () => {
    if (!/^[A-Za-z0-9]{6}$/.test(code.trim())) { toast(t('coach.codeShape')); return; }
    setBusy(true);
    try { const s = await joinStudio(code); setCode(''); toast(t('studio.joined', { name: s.name })); await load(); onChange(); } catch (e) { toast(errText(e)); }
    setBusy(false);
  };
  return (
    <Stack gap={10}>
      {(list ?? []).map(s => (
        <Row key={s.id} style={{ justifyContent: 'space-between', gap: 10 }}>
          <Body style={{ flex: 1 }}>{s.name}</Body>
          <LinkButton label={t('studio.leave')} style={{ color: colors.dim }} onPress={async () => { try { await leaveStudio(s.id); await load(); onChange(); } catch (e) { toast(errText(e)); } }} />
        </Row>
      ))}
      <Field label={t('studio.code')} value={code} onChangeText={v => setCode(v.toUpperCase())} autoCapitalize="characters" maxLength={6} />
      <Button small label={busy ? '…' : t('studio.join')} disabled={busy} onPress={join} />
    </Stack>
  );
}

// ---------- the business side ----------

// One entry for trainers and studios.
export function BusinessSheet({ onClose, initial }: { onClose: () => void; initial?: 'coach' | 'studio' }) {
  const [area, setArea] = useState<'pick' | 'coach' | 'studio'>(initial ?? 'pick');
  const back = () => (initial ? onClose() : setArea('pick'));
  if (area === 'coach') return <CoachSheet onClose={back} />;
  if (area === 'studio') return <StudioAdminSheet onClose={back} />;
  return (
    <Sheet visible title={t('biz.title')} onClose={onClose}>
      <H2>{t('biz.headline')}</H2>
      <Muted>{t('biz.sub')}</Muted>
      <Pressable accessibilityRole="button" onPress={() => setArea('studio')}>
        <Card style={{ gap: 6, borderColor: colors.accent }}>
          <Eyebrow>{t('biz.studio')}</Eyebrow>
          <Bold style={{ fontSize: 17 }}>{t('biz.studioT')}</Bold>
          <Small>{t('biz.studioS')}</Small>
        </Card>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => setArea('coach')}>
        <Card style={{ gap: 6 }}>
          <Eyebrow>{t('biz.coach')}</Eyebrow>
          <Bold style={{ fontSize: 17 }}>{t('biz.coachT')}</Bold>
          <Small>{t('biz.coachS')}</Small>
        </Card>
      </Pressable>
    </Sheet>
  );
}

type Tab = 'overview' | 'checkin' | 'members' | 'classes';

export function StudioAdminSheet({ onClose }: { onClose: () => void }) {
  const { S, update } = useApp();
  const toast = useToast();
  const [list, setList] = useState<RunStudio[] | null | undefined>(undefined);
  const [cur, setCur] = useState<RunStudio | null>(null);
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [cap, setCap] = useState('100');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try { const l = await myStudios(); setList(l); setCur(c => l.find(x => x.id === c?.id) ?? l[0] ?? null); } catch (e) { setList(null); toast(errText(e)); }
  }, [toast]);
  useEffect(() => { if (!S.example) load(); }, [load, S.example]);
  const create = async () => {
    if (!name.trim()) { toast(t('studio.nameNeeded')); return; }
    setBusy(true);
    try { await createStudio(name, city, Math.max(1, Math.min(5000, Number(cap) || 100))); update(d => { d.biz = d.biz || 'studio'; }); await load(); } catch (e) { toast(errText(e)); }
    setBusy(false);
  };

  return (
    <Sheet visible title={cur ? cur.name : t('biz.studio')} onClose={onClose}>
      {S.example ? <Muted>{t('coach.exampleOff')}</Muted> : list === undefined ? <ActivityIndicator color={colors.accent} /> : !cur ? (
        <Stack gap={16}>
          <H2>{t('studio.introTitle')}</H2>
          <Stack gap={10}>
            {(['studio.intro1', 'studio.intro2', 'studio.intro3', CASH ? 'studio.intro4' : 'invite.studio4'] as Key[]).map(k => (
              <Row key={k} style={{ gap: 10, alignItems: 'flex-start' }}>
                <Text style={{ color: colors.accent, fontFamily: fonts.heavy, fontSize: 16 }}>✓</Text>
                <Body style={{ flex: 1 }}>{t(k)}</Body>
              </Row>
            ))}
          </Stack>
          <Field label={t('studio.name')} value={name} onChangeText={setName} maxLength={60} placeholder="Sporium Fitness Girne" />
          <Row style={{ gap: 12 }}>
            <View style={{ flex: 2 }}><Field label={t('studio.city')} value={city} onChangeText={setCity} maxLength={40} placeholder="Girne" /></View>
            <View style={{ flex: 1 }}><Field label={t('studio.capacity')} value={cap} onChangeText={setCap} keyboardType="number-pad" /></View>
          </Row>
          <Button label={busy ? '…' : t('studio.create')} disabled={busy} onPress={create} />
          <Small style={{ textAlign: 'center' }}>{t(CASH ? 'studio.freeNow' : 'invite.studioFree')}</Small>
        </Stack>
      ) : (
        <Stack gap={16}>
          {list && list.length > 1 ? <Chips>{list.map(s => <Chip key={s.id} label={s.name} on={s.id === cur.id} onPress={() => setCur(s)} />)}</Chips> : null}
          <StudioRun s={cur} />
        </Stack>
      )}
    </Sheet>
  );
}

// The four tabs a studio runs on: overview, check-in, members, classes.
export function StudioRun({ s }: { s: RunStudio }) {
  const [tab, setTab] = useState<Tab>('overview');
  return (
    <Stack gap={16}>
      <View style={{ flexDirection: 'row', backgroundColor: colors.surface, borderRadius: 999, padding: 4, borderWidth: 1, borderColor: colors.line }}>
        {(['overview', 'checkin', 'members', 'classes'] as Tab[]).map(k => (
          <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: tab === k }} onPress={() => setTab(k)}
            style={{ flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 999, backgroundColor: tab === k ? colors.accent : 'transparent' }}>
            <Text numberOfLines={1} style={{ fontFamily: fonts.bold, fontSize: 12, color: tab === k ? colors.ink : colors.muted }}>{t(`studio.tab.${k}` as Key)}</Text>
          </Pressable>
        ))}
      </View>
      {tab === 'overview' ? <OverviewTab s={s} /> : tab === 'checkin' ? <CheckinTab s={s} /> : tab === 'members' ? <MembersTab s={s} /> : <ClassesTab s={s} />}
    </Stack>
  );
}

function Tile({ label, value, tone }: { label: string; value: string | number; tone?: string }) {
  return (
    <View style={{ flex: 1, minWidth: '30%', backgroundColor: colors.surface, borderRadius: 16, borderWidth: 1, borderColor: colors.line, padding: 14, gap: 4 }}>
      <Text style={{ fontFamily: fonts.display, fontSize: 30, color: tone ?? colors.text }}>{value}</Text>
      <Small style={{ fontSize: 12 }}>{label}</Small>
    </View>
  );
}

function OverviewTab({ s }: { s: RunStudio }) {
  const toast = useToast();
  const [o, setO] = useState<Overview | null>(null);
  useEffect(() => { overview(s.id).then(setO, e => toast(errText(e))); }, [s.id, toast]);
  const text = t('studio.inviteText', { name: s.name, code: s.code, url: studioInvite(s.code) });
  const lvl = o ? crowdLevel(o.crowd, s.capacity) : 'low';
  return (
    <Stack gap={14}>
      {o ? (
        <>
          <Card style={{ gap: 8 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Eyebrow>{t('studio.crowdNow')}</Eyebrow>
              <Small><Text style={{ color: crowdColor[lvl], fontFamily: fonts.bold }}>{t(`studio.crowd.${lvl}` as Key)}</Text></Small>
            </Row>
            <Text style={{ fontFamily: fonts.display, fontSize: 44, color: colors.text }}>{o.crowd} <Text style={{ fontSize: 20, color: colors.muted }}>/ {s.capacity}</Text></Text>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.surface2, overflow: 'hidden' }}>
              <View style={{ width: `${Math.min(100, Math.max(2, (o.crowd / s.capacity) * 100))}%`, height: 8, backgroundColor: crowdColor[lvl] }} />
            </View>
          </Card>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <Tile label={t('studio.kpiToday')} value={o.today} />
            <Tile label={t('studio.kpiWeek')} value={o.week} />
            <Tile label={t('studio.kpiMembers')} value={o.members} />
            <Tile label={t('studio.kpiExpiring')} value={o.expiring} tone={o.expiring ? colors.warn : undefined} />
            <Tile label={t('studio.kpiExpired')} value={o.expired} tone={o.expired ? colors.bad : undefined} />
          </View>
          {o.recent.length ? (
            <Card style={{ gap: 0, paddingVertical: 6 }}>
              <Eyebrow style={{ paddingVertical: 8 }}>{t('studio.recent')}</Eyebrow>
              {o.recent.map((r, i) => (
                <Row key={i} style={{ justifyContent: 'space-between', paddingVertical: 9, borderTopWidth: 1, borderTopColor: colors.line }}>
                  <Body>{r.name}</Body><Small>{fmtTime(r.at)}</Small>
                </Row>
              ))}
            </Card>
          ) : null}
        </>
      ) : <ActivityIndicator color={colors.accent} />}
      <Card style={{ gap: 10, borderColor: colors.accent }}>
        <Eyebrow>{t('studio.joinCode')}</Eyebrow>
        <Text selectable testID="studio-code" style={{ fontFamily: fonts.display, fontSize: 36, letterSpacing: 4, color: colors.accent }}>{s.code}</Text>
        <Small>{t('studio.joinCodeSub')}</Small>
        <Row style={{ gap: 10 }}>
          <Button small label={t('coach.inviteWa')} style={{ flex: 1 }} onPress={() => Linking.openURL(`https://wa.me/?text=${encodeURIComponent(text)}`)} />
          <Button small variant="ghost" label={t('coach.share')} style={{ flex: 1 }} onPress={() => Share.share({ message: text }).catch(() => {})} />
        </Row>
      </Card>
      {s.role === 'admin' && CASH ? <EarningsCard /> : null}
    </Stack>
  );
}

function CheckinTab({ s }: { s: RunStudio }) {
  const toast = useToast();
  const [code, setCode] = useState('');
  const [res, setRes] = useState<CheckinResult | null>(null);
  const [busy, setBusy] = useState(false);
  const go = useCallback(async (c: string) => {
    const digits = c.replace(/\D/g, '');
    if (digits.length !== 6) { toast(t('studio.codeDigits')); return; }
    setBusy(true);
    try { setRes(await checkin(s.id, digits)); setCode(''); } catch (e) { toast(errText(e)); }
    setBusy(false);
  }, [s.id, toast]);
  const renew = async (months: number) => {
    if (!res?.user_id) return;
    try { await setMemberUntil(s.id, res.user_id, extend(res.member_until ?? null, months)); toast(t('studio.extended')); setRes(null); } catch (e) { toast(errText(e)); }
  };
  const tone = !res ? colors.line : res.status === 'ok' ? colors.accent : res.status === 'already' ? colors.warn : colors.bad;
  return (
    <Stack gap={14}>
      <Muted>{t('studio.checkinSub')}</Muted>
      <Scanner onCode={go} label={t('studio.scan')} />
      <Row style={{ gap: 10, alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}><Field label={t('studio.codeDigitsLabel')} value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={7} placeholder="123 456" onSubmitEditing={() => go(code)} /></View>
        <Button small label={busy ? '…' : t('studio.checkinBtn')} disabled={busy} onPress={() => go(code)} />
      </Row>
      {res ? (
        <Card style={{ gap: 8, borderColor: tone, borderWidth: 2 }}>
          <Text style={{ fontFamily: fonts.display, fontSize: 28, color: tone, textTransform: 'uppercase' }}>{t(`studio.res.${res.status}` as Key)}</Text>
          {res.name ? <Bold style={{ fontSize: 18 }}>{res.name}</Bold> : null}
          {res.member_until ? <Small>{t('studio.memberUntilShort', { date: fmtDate(res.member_until) })}</Small> : null}
          {res.status === 'expired' ? (
            <Row style={{ gap: 8 }}>
              {[1, 3, 12].map(m => <Button key={m} small variant="ghost" style={{ flex: 1 }} label={t('studio.plusMonths', { n: m })} onPress={() => renew(m)} />)}
            </Row>
          ) : null}
        </Card>
      ) : null}
    </Stack>
  );
}

function MembersTab({ s }: { s: RunStudio }) {
  const toast = useToast();
  const [list, setList] = useState<Member[] | null>(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const load = useCallback(() => members(s.id).then(setList, e => { setList([]); toast(errText(e)); }), [s.id, toast]);
  useEffect(() => { load(); }, [load]);
  const set = async (m: Member, until: string | null) => { try { await setMemberUntil(s.id, m.user_id, until); toast(t('studio.extended')); load(); } catch (e) { toast(errText(e)); } };
  if (!list) return <ActivityIndicator color={colors.accent} />;
  const shown = list.filter(m => !q.trim() || m.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Stack gap={12}>
      <Field value={q} onChangeText={setQ} placeholder={t('studio.search')} />
      {!list.length ? <Card style={{ gap: 6 }}><Bold>{t('studio.noMembers')}</Bold><Muted>{t('studio.noMembersSub')}</Muted></Card> : (
        <Card style={{ paddingVertical: 4 }}>
          {shown.map((m, i) => {
            const left = m.member_until ? daysLeft(m.member_until) : null;
            const quiet = m.last_visit ? Math.floor((Date.now() - Date.parse(m.last_visit)) / 86400000) : null;
            const dot = quiet == null ? colors.dim : quiet <= 3 ? colors.accent : quiet <= 10 ? colors.warn : colors.bad;
            return (
              <View key={m.user_id} style={{ borderTopWidth: i ? 1 : 0, borderTopColor: colors.line }}>
                <Pressable accessibilityRole="button" onPress={() => setOpen(open === m.user_id ? null : m.user_id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }}>
                  <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: dot }} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Bold>{m.name || t('coach.noName')}</Bold>
                    <Small>{quiet == null ? t('studio.neverVisited') : quiet === 0 ? t('studio.visitedToday') : t('studio.visitedAgo', { n: quiet })} · {t('studio.visits30', { n: m.visits_30 })}</Small>
                  </View>
                  <Small style={{ color: left == null ? colors.muted : left < 0 ? colors.bad : left <= 7 ? colors.warn : colors.muted }}>
                    {left == null ? t('studio.noEnd') : left < 0 ? t('studio.expiredShort') : t('studio.untilShort', { date: fmtDate(m.member_until!) })}
                  </Small>
                </Pressable>
                {open === m.user_id ? (
                  <Stack gap={8} style={{ paddingBottom: 12 }}>
                    <Small>{t('studio.extendHint')}</Small>
                    <Row style={{ gap: 8 }}>
                      {[1, 3, 12].map(n => <Button key={n} small variant="ghost" style={{ flex: 1 }} label={t('studio.plusMonths', { n })} onPress={() => set(m, extend(m.member_until, n))} />)}
                    </Row>
                    <Row style={{ justifyContent: 'space-between' }}>
                      <LinkButton label={t('studio.noEndSet')} style={{ color: colors.muted }} onPress={() => set(m, null)} />
                      <LinkButton label={t('studio.removeMember')} style={{ color: colors.bad }} onPress={async () => { try { await removeMember(s.id, m.user_id); load(); } catch (e) { toast(errText(e)); } }} />
                    </Row>
                  </Stack>
                ) : null}
              </View>
            );
          })}
        </Card>
      )}
    </Stack>
  );
}

const DAYS = [0, 1, 2, 3, 4, 5, 6];
function ClassesTab({ s }: { s: RunStudio }) {
  const toast = useToast();
  const [list, setList] = useState<StudioClass[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [trainer, setTrainer] = useState('');
  // 18:00 today is often already over when a studio sets up a class in the evening, so start on tomorrow then.
  const [day, setDay] = useState(() => (new Date().getHours() >= 17 ? 1 : 0));
  const [time, setTime] = useState('18:00');
  const [minutes, setMinutes] = useState('60');
  const [cap, setCap] = useState('15');
  const load = useCallback(() => classes(s.id).then(setList, e => { setList([]); toast(errText(e)); }), [s.id, toast]);
  useEffect(() => { load(); }, [load]);
  const add = async () => {
    const m = /^(\d{1,2})[:.](\d{2})$/.exec(time.trim());
    if (!title.trim() || !m || Number(m[1]) > 23 || Number(m[2]) > 59) { toast(t('studio.classInvalid')); return; }
    const d = new Date(); d.setDate(d.getDate() + day); d.setHours(Number(m[1]), Number(m[2]), 0, 0);
    if (d.getTime() < Date.now()) { toast(t('studio.classPast')); return; }
    try {
      await addClass(s.id, { title: title.trim().slice(0, 60), trainer: trainer.trim().slice(0, 40), starts: d, minutes: Math.max(10, Math.min(240, Number(minutes) || 60)), capacity: Math.max(1, Math.min(500, Number(cap) || 15)) });
      setAdding(false); setTitle(''); load(); toast(t('studio.classAdded'));
    } catch (e) { toast(errText(e)); }
  };
  const dayLabel = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return n === 0 ? t('studio.today') : n === 1 ? t('studio.tomorrow') : d.toLocaleDateString(LOCALE[getLang()], { weekday: 'short', day: 'numeric' }); };
  return (
    <Stack gap={12}>
      {adding ? (
        <Card style={{ gap: 12 }}>
          <Field label={t('studio.classTitle')} value={title} onChangeText={setTitle} maxLength={60} placeholder="Spinning" />
          <Field label={t('studio.classTrainer')} value={trainer} onChangeText={setTrainer} maxLength={40} />
          <Chips>{DAYS.map(n => <Chip key={n} label={dayLabel(n)} on={day === n} onPress={() => setDay(n)} />)}</Chips>
          <Row style={{ gap: 10 }}>
            <View style={{ flex: 1 }}><Field label={t('studio.classTime')} value={time} onChangeText={setTime} maxLength={5} /></View>
            <View style={{ flex: 1 }}><Field label={t('studio.classMinutes')} value={minutes} onChangeText={setMinutes} keyboardType="number-pad" /></View>
            <View style={{ flex: 1 }}><Field label={t('studio.classCap')} value={cap} onChangeText={setCap} keyboardType="number-pad" /></View>
          </Row>
          <Button small label={t('studio.classSave')} onPress={add} />
          <Button small variant="ghost" label={t('plan.cancel')} onPress={() => setAdding(false)} />
        </Card>
      ) : <Button small label={t('studio.classAdd')} onPress={() => setAdding(true)} />}
      {list == null ? <ActivityIndicator color={colors.accent} /> : !list.length ? <Muted>{t('studio.noClasses')}</Muted> : (
        <Card style={{ paddingVertical: 4 }}>
          {list.map((c, i) => (
            <View key={c.id} style={{ flexDirection: 'row', gap: 12, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: colors.line }}>
              <View style={{ width: 62 }}><Bold>{fmtTime(c.starts_at)}</Bold><Small style={{ fontSize: 11 }}>{fmtDay(c.starts_at)}</Small></View>
              <View style={{ flex: 1, gap: 2 }}>
                <Bold>{c.title}</Bold>
                <Small>{[c.trainer, `${c.minutes} min`].filter(Boolean).join(' · ')}</Small>
                <Small style={{ color: c.booked >= c.capacity ? colors.warn : colors.muted }}>{t('studio.bookedOf', { n: c.booked, max: c.capacity })}{c.names?.length ? `: ${c.names.join(', ')}` : ''}</Small>
              </View>
              <Pressable hitSlop={10} accessibilityLabel={t('remove')} onPress={async () => { try { await deleteClass(c.id); load(); } catch (e) { toast(errText(e)); } }}>
                <Text style={{ color: colors.dim, fontSize: 20 }}>×</Text>
              </Pressable>
            </View>
          ))}
        </Card>
      )}
    </Stack>
  );
}
