import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import * as C from '../community';
import { getLang, Key, LOCALE, t } from '../i18n';
import { trophyInfo } from '../logic/social';
import { pickPhoto, shrink } from '../media';
import { rankKey } from '../logic/level';
import { registerPush } from '../push';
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
export function Avatar({ name, size = 36, url }: { name: string; size?: number; url?: string | null }) {
  if (url) return <Image source={{ uri: url }} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.surface2 }} />;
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
    try { await C.follow(user, next); onChange?.(next); if (next) registerPush(true); } catch (e) { setF(!next); toast(errText(e)); }
  };
  return <Button small variant={f ? 'ghost' : 'accent'} label={f ? t('feed.following') : back ? t('feed.followBack') : t('feed.follow')} onPress={tap} />;
}

// ---------- a person ----------
export function ProfileSheet({ user, onClose, renderPosts, onMessage }: { user: string; onClose: () => void; renderPosts: (user: string) => React.ReactNode; onMessage?: (id: string, name: string) => void }) {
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
            <Avatar name={p.name} size={72} url={p.avatar} />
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
          {p.id !== me ? (
            <Row style={{ gap: 10 }}>
              <View style={{ flex: 1 }}><FollowButton user={p.id} on={p.i_follow} back={p.follows_me} onChange={load} /></View>
              {p.close && onMessage ? <View style={{ flex: 1 }}><Button small variant="ghost" label={t('dm.write')} onPress={() => onMessage(p.id, p.name)} /></View> : null}
            </Row>
          ) : null}
          {p.id !== me && p.private && !p.close ? <Small>{t('feed.isPrivate')}</Small> : null}
          {p.id !== me ? <SafetyRow user={p.id} onBlocked={onClose} /> : null}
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
        <Avatar name={p.name} url={p.avatar} />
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
            <Row style={{ gap: 12, paddingVertical: 6 }}><Avatar name={p.name} url={p.avatar} /><View style={{ flex: 1 }}><Bold>{p.name}</Bold><Small>{rankName(p.level)}</Small></View></Row>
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
              <Avatar name={a.name} size={32} url={a.avatar} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: fonts.body, color: colors.text, fontSize: 15 }}><Text style={{ fontFamily: fonts.bold }}>{a.name}</Text> {t(`feed.al.${a.kind}` as Key)}{a.body ? `: „${a.body}“` : ''}</Text>
                <Small>{ago(a.at)}</Small>
              </View>
              {a.kind === 'follow' && a.i_follow === false ? <FollowButton user={a.user_id} on={false} back /> : null}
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
  const priv = !!S.social?.private;
  const set = (k: 'auto' | 'boardsOff' | 'private', v: boolean) => update(d => { d.social = { ...d.social, [k]: v }; });
  return (
    <Sheet visible title={t('feed.privacy')} onClose={onClose}>
      <Stack gap={16}>
        <Toggle title={t('feed.autoT')} sub={t('feed.autoSub')} on={auto} onChange={v => set('auto', v)} />
        <Toggle title={t('feed.boardsT')} sub={t('feed.boardsSub')} on={boards} onChange={v => set('boardsOff', !v)} />
        <Toggle title={t('feed.privateT')} sub={t('feed.privateSub')} on={priv} onChange={v => set('private', v)} />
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

// ---------- direct messages ----------
export function MessagesSheet({ onClose, onChat }: { onClose: () => void; onChat: (id: string, name: string, avatar?: string | null) => void }) {
  const [list, setList] = useState<C.DmThread[] | null>(null);
  const [err, setErr] = useState('');
  const [friends, setFriends] = useState<{ user_id: string; name: string; avatar: string | null }[]>([]);
  useEffect(() => { C.dmThreads().then(setList, e => setErr(errText(e))); C.dmFriends().then(setFriends, () => {}); }, []);
  // Friends without a conversation yet: one tap starts one, no detour over the profile.
  const fresh = friends.filter(f => !(list || []).some(x => x.user_id === f.user_id));
  return (
    <Sheet visible title={t('dm.title')} onClose={onClose}>
      <Stack gap={4}>
        {err ? <Muted>{err}</Muted> : !list ? <ActivityIndicator color={colors.accent} /> : list.length ? list.map(x => (
          <Pressable key={x.user_id} onPress={() => onChat(x.user_id, x.name, x.avatar)}>
            <Row style={{ gap: 12, paddingVertical: 10 }}>
              <Avatar name={x.name} url={x.avatar} size={44} />
              <View style={{ flex: 1 }}>
                <Row style={{ justifyContent: 'space-between' }}><Bold>{x.name}</Bold><Small>{ago(x.at)}</Small></Row>
                <Text numberOfLines={1} style={{ fontFamily: x.unread ? fonts.bold : fonts.body, color: x.unread ? colors.text : colors.muted, fontSize: 14 }}>{x.mine ? `${t('com.you')}: ` : ''}{x.body}</Text>
              </View>
              {x.unread ? <View style={{ minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontFamily: fonts.heavy, fontSize: 11, color: colors.ink }}>{x.unread}</Text></View> : null}
            </Row>
          </Pressable>
        )) : fresh.length ? null : <Muted>{t('dm.empty')}</Muted>}
        {list && fresh.length ? (
          <View style={{ gap: 8, marginTop: list.length ? 12 : 0 }}>
            <Small>{t('dm.new')}</Small>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14 }}>
              {fresh.map(f => (
                <Pressable key={f.user_id} accessibilityRole="button" accessibilityLabel={f.name} onPress={() => onChat(f.user_id, f.name, f.avatar)} style={{ alignItems: 'center', width: 64, gap: 4 }}>
                  <Avatar name={f.name} url={f.avatar} size={48} />
                  <Small numberOfLines={1}>{f.name}</Small>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}
      </Stack>
    </Sheet>
  );
}

// Report and block, on every profile and chat (required for apps with user content).
function SafetyRow({ user, lastDm, onBlocked }: { user: string; lastDm?: number; onBlocked: () => void }) {
  const toast = useToast();
  const [done, setDone] = useState(false);
  const run = async (f: () => Promise<void>, msg: string, after?: () => void) => {
    try { await f(); toast(msg); after?.(); } catch (e) { toast(errText(e)); }
  };
  return (
    <Row style={{ gap: 8, justifyContent: 'center' }}>
      <Button small variant="ghost" label={t('com.report')} disabled={done} onPress={() => run(() => C.reportUser(user, '', lastDm), t('com.reported'), () => setDone(true))} />
      <Button small variant="ghost" label={t('com.block')} onPress={() => run(() => C.block(user), t('com.blocked'), onBlocked)} />
    </Row>
  );
}
export function ChatSheet({ user, name, avatar, onClose }: { user: string; name: string; avatar?: string | null; onClose: () => void }) {
  const toast = useToast();
  const [me, setMe] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<C.Dm[] | null>(null);
  const [text, setText] = useState('');
  const load = useCallback(() => { C.dmMessages(user).then(setMsgs, () => {}); }, [user]);
  useEffect(() => {
    C.me().then(setMe); load();
    // New messages while the chat is open, paused when the tab is hidden.
    const id = setInterval(() => { if (typeof document === 'undefined' || !document.hidden) load(); }, 6000);
    return () => clearInterval(id);
  }, [load]);
  const send = async (body = text) => {
    if (!body.trim()) return;
    setText('');
    try { await C.dmSend(user, body); load(); } catch (e) { setText(body); toast(e instanceof C.CommunityError && e.code === 'not_found' ? t('dm.notFriends') : errText(e)); }
  };
  return (
    <Sheet visible title={name} onClose={onClose}>
      <Stack gap={10}>
        <Row style={{ gap: 10, marginBottom: 6 }}><Avatar name={name} url={avatar} size={40} /><Small>{t('dm.lead')}</Small></Row>
        {!msgs ? <ActivityIndicator color={colors.accent} /> : msgs.length ? msgs.map(m => (
          <View key={m.id} style={{ alignSelf: m.sender === me ? 'flex-end' : 'flex-start', maxWidth: '85%', backgroundColor: m.sender === me ? colors.accent : colors.surface2, borderRadius: 14, paddingVertical: 8, paddingHorizontal: 12 }}>
            <Text style={{ fontFamily: fonts.body, fontSize: 15, color: m.sender === me ? colors.ink : colors.text }}>{m.body}</Text>
            <Text style={{ fontFamily: fonts.body, fontSize: 11, color: m.sender === me ? colors.ink : colors.muted, opacity: 0.7, marginTop: 2 }}>{ago(m.created_at)}{m.sender === me && m.read_at ? ` · ${t('dm.read')}` : ''}</Text>
          </View>
        )) : <Muted>{t('dm.first', { name })}</Muted>}
        {msgs && !msgs.length ? <Row style={{ gap: 8, flexWrap: 'wrap' }}>{t('dm.starters').split('|').map(q => <Button key={q} small variant="ghost" label={q} onPress={() => send(q)} />)}</Row> : null}
        <Row style={{ gap: 10, alignItems: 'flex-end' }}>
          <Field value={text} onChangeText={setText} placeholder={t('com.chatPh')} maxLength={1000} />
          <Button small label={t('com.send')} onPress={() => send()} />
        </Row>
        <SafetyRow user={user} lastDm={msgs?.filter(m => m.sender === user).slice(-1)[0]?.id} onBlocked={onClose} />
      </Stack>
    </Sheet>
  );
}

// ---------- your own profile, on "Ich" ----------
export function MeHeader({ onOpen }: { onOpen: (sheet: string) => void }) {
  const { S, update } = useApp();
  const toast = useToast();
  const [card, setCard] = useState<C.ProfileCard | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { C.me().then(id => (id ? C.profileCard(id).then(setCard, () => {}) : undefined)); }, []);
  const avatar = S.social?.avatar ?? card?.avatar ?? null;
  const name = S.profile?.name || card?.name || '…';
  const photo = async () => {
    const p = await pickPhoto('library');
    if (!p) return;
    setBusy(true);
    try {
      const url = await C.setAvatar(await shrink(p, 400, 0.85));
      update(d => { d.social = { ...d.social, avatar: url }; });
      toast(t('me.photoSaved'));
    } catch (e) { toast(errText(e)); }
    setBusy(false);
  };
  return (
    <Card style={{ gap: 14 }}>
      <Row style={{ gap: 14 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('me.photo')} onPress={photo} disabled={busy}>
          <Avatar name={name} url={avatar} size={76} />
          <View style={{ position: 'absolute', right: -2, bottom: -2, width: 26, height: 26, borderRadius: 13, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.surface }}>
            <Text style={{ fontFamily: fonts.heavy, color: colors.ink, fontSize: 14 }}>{busy ? '…' : '+'}</Text>
          </View>
        </Pressable>
        <View style={{ flex: 1, gap: 4 }}>
          <H2 style={{ fontSize: 26 }}>{name}</H2>
          <Pressable onPress={() => card && onOpen(`profile:${card.id}`)}>
            <Small>{card ? `${t('me.followers', { n: card.followers })} · ${t('me.following', { n: card.following })} · ${t('me.posts', { n: card.posts })}` : ' '}</Small>
          </Pressable>
        </View>
      </Row>
      <Row style={{ gap: 10 }}>
        <View style={{ flex: 1 }}><Button small variant="ghost" label={avatar ? t('me.photoChange') : t('me.photo')} onPress={photo} /></View>
        <View style={{ flex: 1 }}><Button small variant="ghost" label={t('me.myPosts')} onPress={() => card && onOpen(`profile:${card.id}`)} /></View>
      </Row>
      <Row style={{ gap: 10 }}>
        <View style={{ flex: 1 }}><Button small variant="ghost" label={t('dm.title')} onPress={() => onOpen('dm')} /></View>
        <View style={{ flex: 1 }}><Button small variant="ghost" label={t('stats.title')} onPress={() => onOpen('stats')} /></View>
      </Row>
    </Card>
  );
}
