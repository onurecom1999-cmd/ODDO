import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Switch, Text, View } from 'react-native';
import * as C from '../community';
import { getLang, Key, LOCALE, t } from '../i18n';
import { trophyInfo } from '../logic/social';
import { rankKey } from '../logic/level';
import { useApp } from '../state';
import { colors, fonts } from '../theme';
import { Bold, Button, Card, Field, H2, Muted, Row, Sheet, Small, Stack, useToast } from '../ui/kit';

export function errText(e: unknown) {
  const c = e instanceof C.CommunityError ? e.code : 'failed';
  return c === 'offline' ? t('com.offline') : t(`com.err.${c}` as Key);
}
export function ago(iso: string) {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 2) return t('com.ago.now');
  if (m < 60) return t('com.ago.min', { n: m });
  if (m < 60 * 24) return t('com.ago.h', { n: Math.round(m / 60) });
  return t('com.ago.d', { n: Math.round(m / 1440) });
}
export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const hue = [...name].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: `hsl(${hue}, 70%, 70%)`, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontFamily: fonts.heavy, color: colors.ink, fontSize: size * 0.42 }}>{(name[0] || '?').toLocaleUpperCase(LOCALE[getLang()])}</Text>
    </View>
  );
}
export const rankName = (level?: number) => (level ? `${t('lvl.level', { n: level })} · ${t(`lvl.r.${rankKey(level)}` as Key)}` : '');

// A medal for a trophy: the goal's sign on a lime disc.
const SIGN: Record<string, string> = { train12: '🏋', km50: '👟', perfect15: '🔥', year: '★' };
export function Medal({ id, size = 56 }: { id: string; size?: number }) {
  const i = trophyInfo(id);
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: colors.surface2 }}>
      <Text style={{ fontSize: size * 0.42 }}>{SIGN[i.goal || 'year'] || '★'}</Text>
    </View>
  );
}

// Follow button that knows about following back.
export function FollowButton({ user, on, back, onChange }: { user: string; on: boolean; back?: boolean; onChange?: (on: boolean) => void }) {
  const toast = useToast();
  const [f, setF] = useState(on);
  useEffect(() => setF(on), [on]);
  const tap = async () => {
    const next = !f; setF(next);
    try { await C.follow(user, next); onChange?.(next); } catch (e) { setF(!next); toast(errText(e)); }
  };
  return <Button small variant={f ? 'ghost' : 'accent'} label={f ? t('feed.following') : back ? t('feed.followBack') : t('feed.follow')} onPress={tap} />;
}

// ---------- a person ----------
export function ProfileSheet({ user, onClose, renderPosts }: { user: string; onClose: () => void; renderPosts: (user: string) => React.ReactNode }) {
  const toast = useToast();
  const [p, setP] = useState<C.ProfileCard | null | undefined>(undefined);
  const [me, setMe] = useState<string | null>(null);
  const load = useCallback(() => { C.me().then(setMe); C.profileCard(user).then(setP, e => { toast(errText(e)); setP(null); }); }, [user, toast]);
  useEffect(load, [load]);
  return (
    <Sheet visible title={p?.name || '…'} onClose={onClose}>
      {p === undefined ? <ActivityIndicator color={colors.accent} /> : p === null ? <Muted>{t('feed.noProfile')}</Muted> : (
        <Stack gap={18}>
          <Row style={{ gap: 14 }}>
            <Avatar name={p.name} size={64} />
            <View style={{ flex: 1, gap: 2 }}>
              <H2 style={{ fontSize: 26 }}>{p.id === me ? t('com.you') : p.name}</H2>
              <Small style={{ color: colors.accent }}>{rankName(p.level)}</Small>
              {p.follows_me && p.id !== me ? <Small>{t('feed.followsYou')}</Small> : null}
            </View>
          </Row>
          <Row style={{ justifyContent: 'space-around' }}>
            <Num v={p.streak} l={t('feed.streak')} />
            <Num v={p.followers} l={t('feed.followers')} />
            <Num v={p.following} l={t('feed.followingN')} />
            <Num v={p.trophies.length} l={t('feed.trophies')} />
          </Row>
          {p.id !== me ? <FollowButton user={p.id} on={p.i_follow} back={p.follows_me} onChange={load} /> : null}
          {p.id !== me && p.i_follow && !p.follows_me ? <Small>{t('feed.oneWay')}</Small> : null}
          {p.trophies.length ? (
            <Stack gap={10}>
              <Bold>{t('feed.trophyCase')}</Bold>
              <Row style={{ gap: 10, flexWrap: 'wrap' }}>{[...p.trophies].reverse().slice(0, 12).map(id => <Medal key={id} id={id} size={48} />)}</Row>
            </Stack>
          ) : null}
          {renderPosts(p.id)}
        </Stack>
      )}
    </Sheet>
  );
}
function Num({ v, l }: { v: number; l: string }) {
  return <View style={{ alignItems: 'center' }}><Text style={{ fontFamily: fonts.display, fontSize: 26, color: colors.text }}>{v}</Text><Small>{l}</Small></View>;
}

// ---------- people ----------
export function PersonRow({ p, onOpen, onFollow }: { p: C.Person; onOpen: (id: string) => void; onFollow?: () => void }) {
  return (
    <Row style={{ gap: 12, paddingVertical: 6 }}>
      <Pressable onPress={() => onOpen(p.user_id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
        <Avatar name={p.name} />
        <View style={{ flex: 1 }}>
          <Bold>{p.name}</Bold>
          <Small>{[p.why && p.why !== 'other' ? t(`feed.why.${p.why}` as Key) : '', rankName(p.level)].filter(Boolean).join(' · ')}</Small>
        </View>
      </Pressable>
      <FollowButton user={p.user_id} on={false} back={p.why === 'follows_you'} onChange={onFollow} />
    </Row>
  );
}

// People you probably know (they follow you, your groups, your gym) and a name search.
export function PeopleSheet({ onClose, onOpen, onInvite }: { onClose: () => void; onOpen: (id: string) => void; onInvite: () => void }) {
  const [q, setQ] = useState('');
  const [list, setList] = useState<C.Person[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    const id = setTimeout(() => { setErr(''); C.people(q.trim()).then(setList, e => setErr(errText(e))); }, q ? 500 : 0);
    return () => clearTimeout(id);
  }, [q]);
  return (
    <Sheet visible title={t('feed.people')} onClose={onClose}>
      <Stack gap={14}>
        <Field value={q} onChangeText={setQ} placeholder={t('feed.searchPh')} autoCorrect={false} />
        {err ? <Muted>{err}</Muted> : !list ? <ActivityIndicator color={colors.accent} /> : list.length ? list.map(p => <PersonRow key={p.user_id} p={p} onOpen={onOpen} />)
          : <Muted>{q.trim().length >= 2 ? t('feed.nobody') : t('feed.noSuggest')}</Muted>}
        <Button variant="ghost" label={t('feed.invite')} onPress={onInvite} />
      </Stack>
    </Sheet>
  );
}

export function LikersSheet({ post, onClose, onOpen }: { post: string; onClose: () => void; onOpen: (id: string) => void }) {
  const toast = useToast();
  const [list, setList] = useState<C.Person[] | null>(null);
  useEffect(() => { C.likers(post).then(setList, e => toast(errText(e))); }, [post, toast]);
  return (
    <Sheet visible title={t('com.respect')} onClose={onClose}>
      <Stack gap={6}>
        {!list ? <ActivityIndicator color={colors.accent} /> : list.length ? list.map(p => (
          <Pressable key={p.user_id} onPress={() => onOpen(p.user_id)}>
            <Row style={{ gap: 12, paddingVertical: 6 }}><Avatar name={p.name} /><View style={{ flex: 1 }}><Bold>{p.name}</Bold><Small>{rankName(p.level)}</Small></View></Row>
          </Pressable>
        )) : <Muted>{t('feed.noRespect')}</Muted>}
      </Stack>
    </Sheet>
  );
}

// ---------- what happened ----------
export function useAlerts() {
  const { S } = useApp();
  const [list, setList] = useState<C.Alert[] | null>(null);
  const load = useCallback(() => { C.alerts().then(setList, () => setList([])); }, []);
  useEffect(load, [load]);
  const seen = S.social?.alertsSeen || 0;
  const fresh = (list || []).filter(a => new Date(a.at).getTime() > seen).length;
  return { list, fresh, load };
}
export function AlertsSheet({ list, onClose, onOpen }: { list: C.Alert[]; onClose: () => void; onOpen: (id: string) => void }) {
  const { S, update } = useApp();
  const seen = S.social?.alertsSeen || 0;
  useEffect(() => {
    const newest = Math.max(0, ...list.map(a => new Date(a.at).getTime()));
    if (newest > seen) update(d => { d.social = { ...d.social, alertsSeen: newest }; });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Sheet visible title={t('feed.alerts')} onClose={onClose}>
      <Stack gap={4}>
        {list.length ? list.map((a, i) => (
          <Pressable key={i} onPress={() => onOpen(a.user_id)}>
            <Row style={{ gap: 12, paddingVertical: 8, opacity: new Date(a.at).getTime() > seen ? 1 : 0.7 }}>
              <Avatar name={a.name} size={32} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: fonts.body, color: colors.text, fontSize: 15 }}><Text style={{ fontFamily: fonts.bold }}>{a.name}</Text> {t(`feed.al.${a.kind}` as Key)}{a.body ? `: „${a.body}“` : ''}</Text>
                <Small>{ago(a.at)}</Small>
              </View>
              {new Date(a.at).getTime() > seen ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent }} /> : null}
            </Row>
          </Pressable>
        )) : <Muted>{t('feed.noAlerts')}</Muted>}
      </Stack>
    </Sheet>
  );
}

// ---------- privacy ----------
export function SocialSettingsSheet({ onClose }: { onClose: () => void }) {
  const { S, update } = useApp();
  const auto = S.social?.auto !== false, boards = !S.social?.boardsOff;
  const set = (k: 'auto' | 'boardsOff', v: boolean) => update(d => { d.social = { ...d.social, [k]: v }; });
  return (
    <Sheet visible title={t('feed.privacy')} onClose={onClose}>
      <Stack gap={16}>
        <Toggle title={t('feed.autoT')} sub={t('feed.autoSub')} on={auto} onChange={v => set('auto', v)} />
        <Toggle title={t('feed.boardsT')} sub={t('feed.boardsSub')} on={boards} onChange={v => set('boardsOff', !v)} />
        <Card><Small style={{ color: colors.text }}>{t('feed.never')}</Small></Card>
      </Stack>
    </Sheet>
  );
}
function Toggle({ title, sub, on, onChange }: { title: string; sub: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <Card>
      <Row style={{ gap: 12 }}>
        <View style={{ flex: 1, gap: 4 }}><Bold>{title}</Bold><Small>{sub}</Small></View>
        <Switch value={on} onValueChange={onChange} trackColor={{ true: colors.accent, false: colors.surface2 }} thumbColor={colors.text} />
      </Row>
    </Card>
  );
}
