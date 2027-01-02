import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Linking, Pressable, Text, View } from 'react-native';
import * as C from '../community';
import { getLang, Key, LOCALE, t } from '../i18n';
import { dayKey } from '../logic/day';
import { useApp } from '../state';
import { colors, fonts } from '../theme';
import { Body, Bold, Button, Card, Chip, Chips, Field, H1, H2, LinkButton, Muted, Row, Sheet, Small, Stack, useToast } from '../ui/kit';
import { EarnTeaser, inviteText, useInvite } from '../sheets/Earn';
import { AlertsSheet, ago, Avatar, errText, LikersSheet, Medal, PeopleSheet, PersonRow, rankName, SocialSettingsSheet, useAlerts } from '../sheets/Social';
import { Route } from '../sheets/Cardio';
import { GOALS, goalKey, goalValue, monthKey } from '../logic/social';
import { ChallengeCard } from '../sheets/Challenge';

import { SITE as APP_URL } from '../site';
export { errText, ago };
function Offline({ text, retry }: { text: string; retry: () => void }) {
  return <Card><Stack gap={12}><Muted>{text}</Muted><Button variant="ghost" small label={t('com.retry')} onPress={retry} /></Stack></Card>;
}

// ---------- groups ----------
function Groups() {
  const toast = useToast();
  const [list, setList] = useState<C.Group[] | null>(null);
  const [err, setErr] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [open, setOpen] = useState<C.Group | null>(null);
  const [mode, setMode] = useState<'new' | 'join' | null>(null);
  const load = useCallback(() => { setErr(''); C.myGroups().then(setList, e => setErr(errText(e))); }, []);
  useEffect(load, [load]);

  const create = async () => {
    if (!name.trim()) return;
    try { const g = await C.createGroup(name); setName(''); load(); setOpen(g); } catch (e) { toast(errText(e)); }
  };
  const join = async () => {
    if (code.trim().length < 4) return;
    try { const g = await C.joinGroup(code); setCode(''); load(); setOpen(g); } catch (e) { toast(errText(e)); }
  };

  if (err) return <Offline text={err} retry={load} />;
  if (!list) return <ActivityIndicator color={colors.accent} style={{ marginTop: 20 }} />;
  return (
    <Stack gap={16}>
      {list.length ? list.map(g => (
        <Pressable key={g.id} onPress={() => setOpen(g)}>
          <Card><Row style={{ justifyContent: 'space-between' }}><H2 style={{ fontSize: 24 }}>{g.name}</H2><Text style={{ color: colors.accent, fontFamily: fonts.bold }}>{t('open')}</Text></Row></Card>
        </Pressable>
      )) : (
        <Card style={{ gap: 14, borderColor: colors.accent }}>
          <H2 style={{ fontSize: 26 }}>{t('com.heroT')}</H2>
          {(['com.hero1', 'com.hero2', 'com.hero3'] as Key[]).map(k => (
            <Row key={k} style={{ gap: 10, alignItems: 'flex-start' }}>
              <Text style={{ color: colors.accent, fontFamily: fonts.heavy, fontSize: 16 }}>✓</Text>
              <Body style={{ flex: 1 }}>{t(k)}</Body>
            </Row>
          ))}
        </Card>
      )}
      <Row style={{ gap: 10 }}>
        <Button small style={{ flex: 1 }} variant={mode === 'new' ? 'accent' : 'ghost'} label={t('com.newGroup')} onPress={() => setMode(mode === 'new' ? null : 'new')} />
        <Button small style={{ flex: 1 }} variant={mode === 'join' ? 'accent' : 'ghost'} label={t('com.joinWithCode')} onPress={() => setMode(mode === 'join' ? null : 'join')} />
      </Row>
      {mode === 'new' ? (
        <Card>
          <Stack gap={12}>
            <Field autoFocus label={t('com.groupName')} value={name} onChangeText={setName} placeholder={t('com.groupNamePh')} maxLength={30} />
            <Button small label={t('com.create')} onPress={create} disabled={!name.trim()} />
          </Stack>
        </Card>
      ) : mode === 'join' ? (
        <Card>
          <Stack gap={12}>
            <Field autoFocus label={t('com.joinCode')} value={code} onChangeText={v => setCode(v.toUpperCase())} autoCapitalize="characters" maxLength={6} />
            <Button small label={t('com.join')} onPress={join} disabled={code.trim().length < 4} />
          </Stack>
        </Card>
      ) : null}
      {open ? <GroupSheet group={open} onClose={() => setOpen(null)} onLeft={() => { setOpen(null); load(); }} /> : null}
    </Stack>
  );
}

function GroupSheet({ group, onClose, onLeft }: { group: C.Group; onClose: () => void; onLeft: () => void }) {
  const toast = useToast();
  const [me, setMe] = useState<string | null>(null);
  const [mem, setMem] = useState<C.Member[]>([]);
  const [msgs, setMsgs] = useState<C.Message[]>([]);
  const [text, setText] = useState('');
  const [leaving, setLeaving] = useState(false);
  const load = useCallback(async () => {
    try {
      setMe(await C.me());
      const [m, g] = await Promise.all([C.members(group.id), C.messages(group.id)]);
      setMem(m); setMsgs(g);
    } catch (e) { toast(errText(e)); }
  }, [group.id, toast]);
  useEffect(() => { load(); }, [load]);

  const big = (group.max_members ?? 30) > 30;
  const canWrite = !big || (!!me && group.created_by === me);
  const count = group.group_members?.[0]?.count ?? mem.length;
  const today = dayKey();
  const done = (m: C.Member) => (m.today_date === today ? m.today_done : 0);
  const ranked = [...mem].sort((a, b) => b.streak - a.streak || done(b) - done(a));
  const nameOf = (id: string) => (id === me ? t('com.you') : mem.find(m => m.user_id === id)?.name || '…');

  const say = async (body: string, kind: C.Message['kind'] = 'text', to?: string) => {
    try { await C.send(group.id, body, kind, to); setMsgs(await C.messages(group.id)); } catch (e) { toast(errText(e)); }
  };
  const invite = () => Linking.openURL(`https://wa.me/?text=${encodeURIComponent(t('com.inviteText', { name: group.name, code: group.invite_code, url: APP_URL }))}`);

  return (
    <Sheet visible title={group.name} onClose={onClose}>
      <Stack gap={18}>
        <Card>
          <Stack gap={10}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Muted>{t('com.members', { n: count })}</Muted>
              <Text selectable style={{ fontFamily: fonts.display, fontSize: 26, color: colors.accent, letterSpacing: 2 }}>{group.invite_code}</Text>
            </Row>
            <Button small label={t('com.invite')} onPress={invite} />
          </Stack>
        </Card>

        <Stack gap={8}>
          <H2 style={{ fontSize: 24 }}>{t('com.ranking')}</H2>
          {ranked.map((m, i) => (
            <Row key={m.user_id} style={{ gap: 12, paddingVertical: 6 }}>
              <Text style={{ width: 22, fontFamily: fonts.display, fontSize: 20, color: i === 0 ? colors.accent : colors.dim }}>{i + 1}</Text>
              <Avatar name={m.name || '?'} />
              <View style={{ flex: 1 }}>
                <Bold>{m.user_id === me ? t('com.you') : m.name || '…'}</Bold>
                <Small>{t('com.streak', { n: m.streak })} · {m.today_date === today && m.today_all ? t('com.todayOf', { done: m.today_done, all: m.today_all }) : t('com.notToday')}</Small>
              </View>
              {!big && m.user_id !== me && done(m) < (m.today_all || 1) ? (
                <Button small variant="ghost" label={t('com.nudge')} onPress={() => { say(t('com.nudgeText', { name: m.name }), 'nudge', m.user_id); toast(t('com.nudged')); }} />
              ) : null}
            </Row>
          ))}
        </Stack>

        <Stack gap={10}>
          <H2 style={{ fontSize: 24 }}>{t('com.chat')}</H2>
          {msgs.map(m => (
            <View key={m.id} style={{ alignSelf: m.user_id === me ? 'flex-end' : 'flex-start', maxWidth: '85%', backgroundColor: m.user_id === me ? colors.accent : colors.surface2, borderRadius: 14, paddingVertical: 8, paddingHorizontal: 12 }}>
              {m.user_id === me ? null : <Small style={{ color: colors.muted }}>{nameOf(m.user_id)}</Small>}
              <Text style={{ fontFamily: m.kind === 'text' ? fonts.body : fonts.bold, fontSize: 15, color: m.user_id === me ? colors.ink : colors.text }}>{m.kind === 'nudge' ? '👉 ' : ''}{m.body}</Text>
            </View>
          ))}
          {canWrite ? (
            <>
              <Chips>{t('com.cheers').split('|').map(c => <Chip key={c} label={c} onPress={() => say(c, 'cheer')} />)}</Chips>
              <Row style={{ gap: 10, alignItems: 'flex-end' }}>
                <Field value={text} onChangeText={setText} placeholder={t('com.chatPh')} maxLength={500} />
                <Button small label={t('com.send')} onPress={() => { if (text.trim()) { say(text.trim()); setText(''); } }} />
              </Row>
            </>
          ) : <Small>{t('com.bigChat')}</Small>}
        </Stack>

        {leaving ? (
          <Card><Stack gap={10}><Bold>{t('com.leaveQ')}</Bold><Row style={{ gap: 10 }}>
            <Button small style={{ flex: 1 }} label={t('com.leave')} onPress={async () => { try { await C.leaveGroup(group.id); onLeft(); } catch (e) { toast(errText(e)); } }} />
            <Button small variant="ghost" style={{ flex: 1 }} label={t('plan.cancel')} onPress={() => setLeaving(false)} />
          </Row></Stack></Card>
        ) : <LinkButton label={t('com.leave')} onPress={() => setLeaving(true)} style={{ color: colors.dim }} />}
      </Stack>
    </Sheet>
  );
}

// ---------- feed ----------
const upper = (s?: string) => (s || '').toLocaleUpperCase(LOCALE[getLang()]);

export function PostCard({ p, me, onChange, onProfile }: { p: C.Post; me: string | null; onChange: () => void; onProfile: (id: string) => void }) {
  const toast = useToast();
  const [liked, setLiked] = useState(p.liked);
  const [likes, setLikes] = useState(Number(p.likes));
  const [menu, setMenu] = useState(false);
  const [comments, setComments] = useState(false);
  const [who, setWho] = useState(false);
  const c = p.card || {};
  const mine = p.user_id === me;
  const respect = async () => {
    const on = !liked; setLiked(on); setLikes(n => n + (on ? 1 : -1));
    try { await C.like(p.id, on); } catch (e) { setLiked(!on); setLikes(n => n - (on ? 1 : -1)); toast(errText(e)); }
  };
  const act = async (fn: () => Promise<unknown>, msg: string) => { setMenu(false); try { await fn(); toast(msg); onChange(); } catch (e) { toast(errText(e)); } };
  // "Respekt von Berk, Cem und 3 weiteren": who it was is what makes it feel good.
  const names = (p.likers || []).filter(Boolean);
  const others = likes - names.length - (liked && !names.length ? 1 : 0);
  const likeLine = likes <= 0 ? '' : names.length ? (others > 0 ? t('feed.respectFromMore', { names: names.join(', '), n: others }) : t('feed.respectFrom', { names: names.join(', ') })) : t('feed.respectN', { n: likes });
  return (
    <Card style={{ paddingHorizontal: 0, paddingBottom: 12 }}>
      <Stack gap={12}>
        <Row style={{ gap: 10, paddingHorizontal: 16 }}>
          <Pressable onPress={() => onProfile(p.user_id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
            <Avatar name={p.name} url={p.avatar} />
            <View style={{ flex: 1 }}>
              <Bold>{mine ? t('com.you') : p.name}</Bold>
              <Small>{[ago(p.created_at), p.level ? rankName(p.level) : '', p.visibility === 'public' ? t('feed.public') : ''].filter(Boolean).join(' · ')}</Small>
            </View>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="…" hitSlop={10} onPress={() => setMenu(!menu)}><Text style={{ color: colors.dim, fontSize: 20, paddingHorizontal: 6 }}>⋯</Text></Pressable>
        </Row>
        {menu ? (
          <Row style={{ gap: 8, flexWrap: 'wrap', paddingHorizontal: 16 }}>
            {mine ? <Button small variant="ghost" label={t('com.delete')} onPress={() => act(() => C.deletePost(p.id), t('com.deleted'))} /> : (
              <>
                <Button small variant="ghost" label={t('com.report')} onPress={() => act(() => C.report(p.id), t('com.reported'))} />
                <Button small variant="ghost" label={t('com.block')} onPress={() => act(() => C.block(p.user_id), t('com.blocked'))} />
              </>
            )}
          </Row>
        ) : null}
        {p.body ? <Body style={{ paddingHorizontal: 16 }}>{p.body}</Body> : null}
        <View style={{ paddingHorizontal: 16, gap: 6 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={{ fontFamily: fonts.heavy, fontSize: 12, letterSpacing: 1.2, color: colors.accent }}>{upper(c.kicker)}</Text>
            {c.day ? <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.muted }}>{c.day}</Text> : null}
          </Row>
          <Row style={{ gap: 12 }}>
            {c.trophy ? <Medal id={p.kind === 'badge' && c.trophy !== 'year' ? `m:x:${c.trophy}` : 'y:x'} size={52} /> : null}
            <Text style={{ flex: 1, fontFamily: fonts.display, fontSize: 32, color: colors.text }}>{upper(c.title)}</Text>
          </Row>
        </View>
        {c.stats?.length ? (
          <Row style={{ paddingHorizontal: 16, gap: 22 }}>
            {c.stats.map(([l, v]) => <View key={l}><Small>{l}</Small><Text style={{ fontFamily: fonts.display, fontSize: 22, color: colors.text }}>{v}</Text></View>)}
          </Row>
        ) : null}
        {c.route && c.route.length > 2 ? <View style={{ marginHorizontal: 16, borderRadius: 14, overflow: 'hidden' }}><Route points={c.route} height={190} /></View> : null}
        {p.image ? <Image source={{ uri: p.image }} style={{ width: '100%', aspectRatio: 4 / 5, backgroundColor: colors.surface2 }} resizeMode="cover" /> : null}
        {(c.lines || []).length || c.rank ? (
          <View style={{ paddingHorizontal: 16, gap: 4 }}>
            {(c.lines || []).map((l, i) => <Text key={i} style={{ fontFamily: fonts.semibold, color: colors.text }}><Text style={{ color: colors.accent }}>✓ </Text>{l}</Text>)}
            {c.rank ? <Text style={{ fontFamily: fonts.heavy, color: colors.accent }}>{c.rank}</Text> : null}
          </View>
        ) : null}
        {likeLine ? <Pressable onPress={() => setWho(true)} style={{ paddingHorizontal: 16 }}><Small>💪 {likeLine}</Small></Pressable> : null}
        <Row style={{ gap: 10, paddingHorizontal: 16 }}>
          <Pressable accessibilityRole="button" onPress={respect} hitSlop={8} style={{ flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 12, backgroundColor: liked ? colors.accent : colors.surface2 }}>
            <Text style={{ fontFamily: fonts.bold, color: liked ? colors.ink : colors.text }}>💪 {t('com.respect')}{likes ? ` · ${likes}` : ''}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => setComments(true)} hitSlop={8} style={{ flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 12, backgroundColor: colors.surface2 }}>
            <Text style={{ fontFamily: fonts.bold, color: colors.text }}>💬 {t('com.comments')}{Number(p.comments) ? ` · ${p.comments}` : ''}</Text>
          </Pressable>
        </Row>
      </Stack>
      {comments ? <CommentsSheet post={p} onClose={() => { setComments(false); onChange(); }} onProfile={onProfile} /> : null}
      {who ? <LikersSheet post={p.id} onClose={() => setWho(false)} onOpen={id => { setWho(false); onProfile(id); }} /> : null}
    </Card>
  );
}

function CommentsSheet({ post, onClose, onProfile }: { post: C.Post; onClose: () => void; onProfile: (id: string) => void }) {
  const toast = useToast();
  const [list, setList] = useState<C.Comment[] | null>(null);
  const [text, setText] = useState('');
  const [me, setMe] = useState<string | null>(null);
  const [flagged, setFlagged] = useState<number[]>([]);
  const load = useCallback(() => { C.comments(post.id).then(setList, e => toast(errText(e))); }, [post.id, toast]);
  useEffect(load, [load]);
  useEffect(() => { C.me().then(setMe); }, []);
  const flag = async (id: number) => {
    try { await C.reportComment(id); setFlagged(f => [...f, id]); toast(t('com.reported')); } catch (e) { toast(errText(e)); }
  };
  const add = async (body = text) => {
    if (!body.trim()) return;
    try { await C.addComment(post.id, body); setText(''); load(); } catch (e) { toast(errText(e)); }
  };
  return (
    <Sheet visible title={t('com.comments')} onClose={onClose}>
      <Stack gap={14}>
        {!list ? <ActivityIndicator color={colors.accent} /> : list.length ? list.map(c => (
          <Pressable key={c.id} onPress={() => { onClose(); onProfile(c.user_id); }}>
            <Row style={{ gap: 10, alignItems: 'flex-start' }}>
              <Avatar name={c.name} size={30} url={c.avatar} />
              <View style={{ flex: 1 }}><Bold>{c.name} <Small>{ago(c.created_at)}</Small></Bold><Muted style={{ color: colors.text }}>{c.body}</Muted></View>
              {me && c.user_id !== me && !flagged.includes(c.id) ? (
                <Pressable accessibilityRole="button" accessibilityLabel={t('com.report')} hitSlop={8} onPress={() => flag(c.id)}>
                  <Small style={{ color: colors.dim }}>{t('com.report')}</Small>
                </Pressable>
              ) : null}
            </Row>
          </Pressable>
        )) : <Muted>{t('com.noComments')}</Muted>}
        {/* One tap answers: nobody has to think of what to write under a friend's workout. */}
        <Chips>{t('feed.quick').split('|').map(q => <Chip key={q} label={q} onPress={() => add(q)} />)}</Chips>
        <Row style={{ gap: 10, alignItems: 'flex-end' }}>
          <Field value={text} onChangeText={setText} placeholder={t('com.commentPh')} maxLength={300} />
          <Button small label={t('com.send')} onPress={() => add()} />
        </Row>
      </Stack>
    </Sheet>
  );
}

// Someone's own posts, inside their profile.
export function UserPosts({ user, onProfile }: { user: string; onProfile: (id: string) => void }) {
  const [posts, setPosts] = useState<C.Post[] | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const load = useCallback(() => { C.me().then(setMe); C.feedPage('user', undefined, user).then(setPosts, () => setPosts([])); }, [user]);
  useEffect(load, [load]);
  if (!posts) return <ActivityIndicator color={colors.accent} />;
  return <Stack gap={14}>{posts.length ? posts.map(p => <PostCard key={p.id} p={p} me={me} onChange={load} onProfile={onProfile} />) : <Muted>{t('feed.noPosts')}</Muted>}</Stack>;
}

function Feed({ onOpen }: { onOpen: (sheet: string) => void }) {
  const { S, update } = useApp();
  const code = useInvite();
  const [scope, setScope] = useState<C.Scope>('friends');
  const [posts, setPosts] = useState<C.Post[] | null>(null);
  const [more, setMore] = useState(true);
  const [me, setMe] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [suggest, setSuggest] = useState<C.Person[]>([]);
  const [sheet, setSheet] = useState<'people' | 'alerts' | 'privacy' | null>(null);
  const { list: alerts, fresh, load: loadAlerts } = useAlerts();
  const [unread, setUnread] = useState(0);
  useEffect(() => { C.dmUnread().then(setUnread, () => {}); }, []);
  const load = useCallback(() => {
    setErr('');
    C.me().then(setMe);
    C.feedPage(scope).then(p => { setPosts(p); setMore(p.length >= 25); }, e => setErr(errText(e)));
    C.people().then(p => setSuggest(p.slice(0, 3)), () => setSuggest([]));
  }, [scope]);
  useEffect(load, [load]);
  const older = async () => {
    const last = posts?.[posts.length - 1];
    if (!last) return;
    try { const p = await C.feedPage(scope, last.created_at); setPosts([...(posts || []), ...p]); setMore(p.length >= 25); } catch { setMore(false); }
  };
  const invite = () => Linking.openURL(`https://wa.me/?text=${encodeURIComponent(code ? inviteText(code, 'feed') : APP_URL)}`);
  const m = monthKey();
  const joined = GOALS.filter(g => (S.social?.joined || []).includes(goalKey(g.id, m)));
  const openProfile = (id: string) => { setSheet(null); onOpen(`profile:${id}`); };
  return (
    <Stack gap={16}>
      <Row style={{ gap: 10 }}>
        <Tile title={t('board.tile')} sub={t('board.tileSub')} onPress={() => onOpen('boards')} />
        <Tile title={t('mon.tile')} sub={joined.length ? t('mon.tileOn', { done: joined.filter(g => goalValue(S, g.id, m) >= g.target).length, n: joined.length }) : t('mon.tileSub')} onPress={() => onOpen('months')} accent={!joined.length} />
      </Row>
      <Row style={{ justifyContent: 'space-between' }}>
        <Chips>{(['friends', 'studio', 'all'] as C.Scope[]).map(s => <Chip key={s} label={t(`feed.scope.${s}` as Key)} on={scope === s} onPress={() => { setPosts(null); setScope(s); }} />)}</Chips>
        <Row style={{ gap: 6 }}>
          <IconBadge icon="✉️" label={t('dm.title')} n={unread} onPress={() => onOpen('dm')} />
          <IconBadge icon="🔔" label={t('feed.alerts')} n={fresh} onPress={() => { loadAlerts(); setSheet('alerts'); }} />
        </Row>
      </Row>
      {!S.social?.autoInfo ? (
        <Card style={{ borderColor: colors.accent, gap: 10 }}>
          <Bold>{t('feed.autoInfoT')}</Bold>
          <Small style={{ color: colors.text }}>{t('feed.autoInfo')}</Small>
          <Row style={{ gap: 10 }}>
            <Button small style={{ flex: 1 }} label={t('feed.autoOk')} onPress={() => update(d => { d.social = { ...d.social, autoInfo: true, auto: true }; })} />
            <Button small variant="ghost" style={{ flex: 1 }} label={t('feed.autoNo')} onPress={() => update(d => { d.social = { ...d.social, autoInfo: true, auto: false }; })} />
          </Row>
        </Card>
      ) : null}
      {suggest.length ? (
        <Card style={{ gap: 6 }}>
          <Row style={{ justifyContent: 'space-between' }}><Bold>{t('feed.suggest')}</Bold><LinkButton label={t('feed.more')} onPress={() => setSheet('people')} /></Row>
          {suggest.map(p => <PersonRow key={p.user_id} p={p} onOpen={openProfile} onFollow={load} />)}
        </Card>
      ) : null}
      {err ? <Offline text={err} retry={load} />
        : !posts ? <ActivityIndicator color={colors.accent} style={{ marginTop: 20 }} />
        : posts.length ? (
          <>
            {posts.map(p => <PostCard key={p.id} p={p} me={me} onChange={load} onProfile={openProfile} />)}
            {more ? <Button variant="ghost" small label={t('feed.older')} onPress={older} /> : null}
          </>
        ) : (
          <Card style={{ gap: 12 }}>
            <Muted>{t(`feed.empty.${scope}` as Key)}</Muted>
            <Row style={{ gap: 10 }}>
              <Button small style={{ flex: 1 }} label={t('feed.findPeople')} onPress={() => setSheet('people')} />
              <Button small variant="ghost" style={{ flex: 1 }} label={t('feed.invite')} onPress={invite} />
            </Row>
          </Card>
        )}
      <Row style={{ justifyContent: 'center', gap: 20 }}>
        <LinkButton label={t('feed.people')} onPress={() => setSheet('people')} />
        <LinkButton label={t('feed.privacy')} onPress={() => setSheet('privacy')} style={{ color: colors.dim }} />
      </Row>
      {sheet === 'people' ? <PeopleSheet onClose={() => { setSheet(null); load(); }} onOpen={openProfile} onInvite={invite} /> : null}
      {sheet === 'alerts' && alerts ? <AlertsSheet list={alerts} onClose={() => setSheet(null)} onOpen={openProfile} /> : null}
      {sheet === 'privacy' ? <SocialSettingsSheet onClose={() => setSheet(null)} /> : null}
    </Stack>
  );
}

function IconBadge({ icon, label, n, onPress }: { icon: string; label: string; n: number; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={8} onPress={onPress} style={{ paddingHorizontal: 5 }}>
      <Text style={{ fontSize: 22 }}>{icon}</Text>
      {n ? <View style={{ position: 'absolute', top: -4, right: -2, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}><Text style={{ fontFamily: fonts.heavy, fontSize: 11, color: colors.ink }}>{n > 9 ? '9+' : n}</Text></View> : null}
    </Pressable>
  );
}

function Tile({ title, sub, onPress, accent }: { title: string; sub: string; onPress: () => void; accent?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={{ flex: 1 }}>
      <Card style={{ gap: 4, borderColor: accent ? colors.accent : colors.line, minHeight: 92 }}>
        <Bold>{title}</Bold>
        <Small>{sub}</Small>
      </Card>
    </Pressable>
  );
}

export function Community({ onOpen }: { onOpen: (sheet: string) => void }) {
  const { S } = useApp();
  // The feed comes first, like on Strava: it is what brings people back every day.
  const [tab, setTab] = useState<'groups' | 'feed'>('feed');
  return (
    <Stack gap={16} style={{ paddingTop: 6 }}>
      <H1>{t('tab.community')}</H1>
      {S.example ? <Card><Muted>{t('com.example')}</Muted></Card> : (
        <>
          <ChallengeCard />
          <Chips>
            <Chip label={t('com.feed')} on={tab === 'feed'} onPress={() => setTab('feed')} />
            <Chip label={t('com.groups')} on={tab === 'groups'} onPress={() => setTab('groups')} />
          </Chips>
          {tab === 'groups' ? <Groups /> : <Feed onOpen={onOpen} />}
          <EarnTeaser onOpen={() => onOpen('earn')} />
          <Pressable accessibilityRole="button" onPress={() => onOpen('idea')}>
            <Card style={{ gap: 4 }}>
              <Bold>{t('idea.cardH')}</Bold>
              <Small>{t('idea.cardSub')}</Small>
              <Text style={{ color: colors.accent, fontFamily: fonts.bold, fontSize: 14, marginTop: 4 }}>{t('idea.cardCta')}</Text>
            </Card>
          </Pressable>
        </>
      )}
    </Stack>
  );
}
