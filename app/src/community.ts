import { userId } from './cloud';
import type { DayCard } from './logic/reward';
import type { FeedCard } from './logic/social';
import { supabase } from './supabase';

// max_members above 30: a challenge group (campus or gym), where only its creator writes in the chat.
export type Group = { id: string; name: string; invite_code: string; max_members?: number; created_by?: string | null; group_members?: { count: number }[] };
export type Member = { user_id: string; name: string; streak: number; today_done: number; today_all: number; today_date: string | null };
export type Message = { id: number; user_id: string; kind: 'text' | 'nudge' | 'cheer'; body: string; to_user: string | null; created_at: string };
export type Post = {
  id: string; user_id: string; kind: PostKind; card: FeedCard; body: string | null; image: string | null;
  visibility: 'friends' | 'public'; created_at: string; name: string; likes: number; liked: boolean; comments: number;
  level?: number; likers?: string[]; avatar?: string | null;
};
export type PostKind = 'day' | 'run' | 'pr' | 'photo' | 'workout' | 'badge' | 'year';
export type Scope = 'friends' | 'studio' | 'all';
export type Comment = { id: number; user_id: string; body: string; created_at: string; name: string; avatar?: string | null };

export class CommunityError extends Error {
  constructor(public code: 'offline' | 'not_found' | 'full' | 'too_many' | 'failed') { super(code); }
}

async function db() {
  const id = await userId();
  if (!id || !supabase) throw new CommunityError('offline');
  return { id, sb: supabase };
}
function fail(e: { message?: string } | null): never {
  const m = e?.message || '';
  throw new CommunityError(/not found/.test(m) ? 'not_found' : /full/.test(m) ? 'full' : /too many/.test(m) ? 'too_many' : /fetch|network/i.test(m) ? 'offline' : 'failed');
}

export async function myGroups(): Promise<Group[]> {
  const { sb } = await db();
  const { data, error } = await sb.from('groups').select('id,name,invite_code,max_members,created_by,group_members(count)').order('created_at');
  if (error) fail(error);
  return data as Group[];
}
export async function createGroup(name: string): Promise<Group> {
  const { sb } = await db();
  const { data, error } = await sb.rpc('create_group', { p_name: name.trim().slice(0, 30) });
  if (error) fail(error);
  return data as Group;
}
export async function joinGroup(code: string): Promise<Group> {
  const { sb } = await db();
  const { data, error } = await sb.rpc('join_group', { p_code: code });
  if (error) fail(error);
  return data as Group;
}
export async function leaveGroup(id: string) {
  const { sb } = await db();
  const { error } = await sb.rpc('leave_group', { p_group: id });
  if (error) fail(error);
}
export async function members(group: string): Promise<Member[]> {
  const { sb } = await db();
  const { data, error } = await sb.rpc('group_week', { p_group: group });
  if (error) fail(error);
  return data as Member[];
}
export async function messages(group: string): Promise<Message[]> {
  const { sb } = await db();
  const { data, error } = await sb.from('group_messages').select('id,user_id,kind,body,to_user,created_at').eq('group_id', group).order('created_at', { ascending: false }).limit(50);
  if (error) fail(error);
  return (data as Message[]).reverse();
}
export async function send(group: string, body: string, kind: Message['kind'] = 'text', to?: string) {
  const { sb } = await db();
  const { error } = await sb.from('group_messages').insert({ group_id: group, body: body.slice(0, 500), kind, to_user: to ?? null });
  if (error) fail(error);
}

async function names(ids: string[]) {
  const { sb } = await db();
  if (!ids.length) return {} as Record<string, string>;
  const { data } = await sb.from('profiles').select('id,name').in('id', [...new Set(ids)]);
  return Object.fromEntries((data || []).map((p: { id: string; name: string }) => [p.id, p.name || '…']));
}
async function avatars(ids: string[]) {
  const { sb } = await db();
  if (!ids.length) return {} as Record<string, string>;
  const { data, error } = await sb.from('profiles').select('id,avatar').in('id', [...new Set(ids)]);
  if (error) return {};
  return Object.fromEntries((data || []).filter((p: { avatar: string | null }) => p.avatar).map((p: { id: string; avatar: string }) => [p.id, p.avatar]));
}

export async function feed(scope: 'foryou' | 'friends'): Promise<Post[]> {
  const { id, sb } = await db();
  let q = sb.from('posts').select('id,user_id,kind,card,body,image,visibility,created_at,likes(user_id),comments(count)').order('created_at', { ascending: false }).limit(40);
  // RLS already hides what you may not see; "friends" keeps out public posts from strangers.
  if (scope === 'friends') q = q.eq('visibility', 'friends');
  const { data, error } = await q;
  if (error) fail(error);
  const rows = data as any[];
  const who = await names(rows.map(r => r.user_id));
  return rows.map(r => ({
    ...r, name: who[r.user_id] || '…', likes: r.likes.length, liked: r.likes.some((l: { user_id: string }) => l.user_id === id),
    comments: r.comments?.[0]?.count ?? 0,
  }));
}
export async function post(card: DayCard | FeedCard, body: string, visibility: 'friends' | 'public', kind: PostKind = 'day', photo?: string) {
  const { sb } = await db();
  const image = photo ? await upload(photo) : null;
  const { error } = await sb.from('posts').insert({ kind, card, body: body.trim().slice(0, 500) || null, visibility, image });
  if (error) fail(error);
}
// A photo for a post (a small JPEG as data URL or file URI) goes into the public posts bucket, in the person's own folder.
async function upload(uri: string): Promise<string | null> {
  try {
    const { id, sb } = await db();
    const blob = await (await fetch(uri)).blob();
    const path = `${id}/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}.jpg`;
    const { error } = await sb.storage.from('posts').upload(path, blob, { contentType: 'image/jpeg' });
    if (error) return null;
    return sb.storage.from('posts').getPublicUrl(path).data.publicUrl;
  } catch { return null; }
}

// ---------- feed v2 ----------
// One page of the feed from the server (needs the 2027-01 part of coach.sql). Falls back to the old query until then.
export async function feedPage(scope: Scope | 'user', before?: string, user?: string): Promise<Post[]> {
  const { sb } = await db();
  const { data, error } = await sb.rpc('feed_page', { p_scope: scope, p_before: before ?? null, p_user: user ?? null });
  if (error) {
    if (/feed_page|function/.test(error.message) && scope !== 'user' && !before) return feed(scope === 'friends' ? 'friends' : 'foryou');
    fail(error);
  }
  return (data || []) as Post[];
}
export type Person = { user_id: string; name: string; level?: number; streak?: number; why?: 'follows_you' | 'group' | 'studio' | 'other'; avatar?: string | null };
export async function likers(postId: string): Promise<Person[]> {
  const { sb } = await db();
  const { data, error } = await sb.rpc('post_likers', { p_post: postId });
  if (error) fail(error);
  return data as Person[];
}
export type ProfileCard = { id: string; name: string; avatar?: string | null; close?: boolean; private?: boolean; level: number; streak: number; trophies: string[]; followers: number; following: number; i_follow: boolean; follows_me: boolean; posts: number };
export async function profileCard(user: string): Promise<ProfileCard | null> {
  const { sb } = await db();
  const { data, error } = await sb.rpc('profile_card', { p_user: user });
  if (error) fail(error);
  return data as ProfileCard | null;
}
export async function people(q = ''): Promise<Person[]> {
  const { sb } = await db();
  const { data, error } = await sb.rpc('people', { p_q: q || null });
  if (error) fail(error);
  return data as Person[];
}
export async function follow(user: string, on: boolean) {
  const { id, sb } = await db();
  const { error } = on ? await sb.from('follows').insert({ followee: user }) : await sb.from('follows').delete().eq('follower', id).eq('followee', user);
  if (error && !/duplicate/.test(error.message)) fail(error);
}
export type Alert = { kind: 'like' | 'comment' | 'follow'; user_id: string; name: string; post_id: string | null; body: string | null; at: string; avatar?: string | null; i_follow?: boolean };
export async function alerts(): Promise<Alert[]> {
  const { sb } = await db();
  const { data, error } = await sb.rpc('my_alerts');
  if (error) fail(error);
  return data as Alert[];
}
export type BoardRow = { user_id: string; name: string; avatar?: string | null; level: number; value: number; detail: { kg?: number; reps?: number }; place: number; total: number };
export async function boardTop(metric: string, period: string, scope: Scope): Promise<BoardRow[]> {
  const { sb } = await db();
  const { data, error } = await sb.rpc('board_top', { p_metric: metric, p_period: period, p_scope: scope });
  if (error) fail(error);
  return (data as BoardRow[]).map(r => ({ ...r, value: Number(r.value), place: Number(r.place), total: Number(r.total) }));
}

export async function like(postId: string, on: boolean) {
  const { id, sb } = await db();
  const { error } = on ? await sb.from('likes').insert({ post_id: postId }) : await sb.from('likes').delete().eq('post_id', postId).eq('user_id', id);
  if (error) fail(error);
}
export async function comments(postId: string): Promise<Comment[]> {
  const { sb } = await db();
  const { data, error } = await sb.from('comments').select('id,user_id,body,created_at').eq('post_id', postId).order('created_at');
  if (error) fail(error);
  const ids = (data || []).map((c: { user_id: string }) => c.user_id);
  const [who, pics] = await Promise.all([names(ids), avatars(ids)]);
  return (data as Omit<Comment, 'name'>[]).map(c => ({ ...c, name: who[c.user_id] || '…', avatar: pics[c.user_id] || null }));
}
export async function addComment(postId: string, body: string) {
  const { sb } = await db();
  const { error } = await sb.from('comments').insert({ post_id: postId, body: body.trim().slice(0, 300) });
  if (error) fail(error);
}
export async function deletePost(postId: string) {
  const { sb } = await db();
  const { error } = await sb.from('posts').delete().eq('id', postId);
  if (error) fail(error);
}
export async function report(postId: string, reason = '') {
  const { sb } = await db();
  const { error } = await sb.from('reports').insert({ post_id: postId, reason: reason.slice(0, 200) });
  if (error) fail(error);
}
export async function reportComment(commentId: number, reason = '') {
  const { sb } = await db();
  const { error } = await sb.from('reports').insert({ comment_id: commentId, reason: reason.slice(0, 200) });
  if (error) fail(error);
}
// Report a person from their profile or from a chat (optionally naming the last message).
export async function reportUser(user: string, reason = '', dmId?: number) {
  const { sb } = await db();
  const { error } = await sb.from('reports').insert({ reported_user: user, dm_id: dmId ?? null, reason: reason.slice(0, 200) });
  if (error) fail(error);
}
export async function block(user: string) {
  const { sb } = await db();
  const { error } = await sb.from('blocks').insert({ blocked: user });
  if (error && !/duplicate/.test(error.message)) fail(error);
}
export async function me() { return userId(); }

// ---------- profile photo ----------
// A small square JPEG goes into the avatars bucket; the profile keeps its public address.
export async function setAvatar(uri: string | null): Promise<string | null> {
  const { id, sb } = await db();
  let url: string | null = null;
  if (uri) {
    const blob = await (await fetch(uri)).blob();
    const path = `${id}/avatar-${Date.now().toString(36)}.jpg`;
    const { error } = await sb.storage.from('avatars').upload(path, blob, { contentType: 'image/jpeg', upsert: true });
    if (error) fail(error);
    url = sb.storage.from('avatars').getPublicUrl(path).data.publicUrl;
  }
  const { error } = await sb.from('profiles').update({ avatar: url }).eq('id', id);
  if (error) fail(error);
  return url;
}

// ---------- direct messages ----------
export type DmThread = { user_id: string; name: string; avatar: string | null; body: string; at: string; mine: boolean; unread: number };
export type Dm = { id: number; sender: string; receiver: string; body: string; created_at: string; read_at: string | null };
export async function dmThreads(): Promise<DmThread[]> {
  const { sb } = await db();
  const { data, error } = await sb.rpc('dm_threads');
  if (error) fail(error);
  return ((data || []) as DmThread[]).map(x => ({ ...x, unread: Number(x.unread) })).sort((a, b) => b.at.localeCompare(a.at));
}
// Friends to start a conversation with. Empty until the 2027-01 dm part of coach.sql is in.
export async function dmFriends(): Promise<{ user_id: string; name: string; avatar: string | null }[]> {
  const { sb } = await db();
  const { data, error } = await sb.rpc('dm_friends');
  return error ? [] : (data || []);
}
export async function dmMessages(other: string): Promise<Dm[]> {
  const { id, sb } = await db();
  const { data, error } = await sb.from('dms').select('id,sender,receiver,body,created_at,read_at')
    .or(`and(sender.eq.${id},receiver.eq.${other}),and(sender.eq.${other},receiver.eq.${id})`).order('created_at', { ascending: false }).limit(80);
  if (error) fail(error);
  sb.rpc('dm_read', { p_other: other }).then(() => {}, () => {});
  return (data as Dm[]).reverse();
}
export async function dmSend(other: string, body: string) {
  const { sb } = await db();
  const { error } = await sb.from('dms').insert({ receiver: other, body: body.trim().slice(0, 1000) });
  if (error) throw new CommunityError(/row-level|policy/.test(error.message) ? 'not_found' : 'failed');
}
export async function dmUnread(): Promise<number> {
  const { sb } = await db();
  const { data, error } = await sb.rpc('dm_unread');
  if (error) return 0;
  return Number(data) || 0;
}
