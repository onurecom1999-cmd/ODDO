import { Platform } from 'react-native';
import { SITE } from './site';
import { restore, resetSession, userId } from './cloud';
import type { AppState } from './logic/types';
import { supabase } from './supabase';
import { getLang } from './i18n/lang';

// Accounts start anonymous. Adding an email keeps the data when the phone changes; codes arrive by email.
export type AccountInfo = { email: string | null; anonymous: boolean };

export async function account(): Promise<AccountInfo | null> {
  if (!supabase || !(await userId())) return null;
  const { data } = await supabase.auth.getUser();
  const u = data.user;
  return u ? { email: u.email || null, anonymous: !!u.is_anonymous && !u.email } : null;
}

// From the stored session, without a network round trip: true once an email is on the account.
export async function savedLocally(): Promise<boolean> {
  if (!supabase) return false;
  const { data } = await supabase.auth.getSession();
  const u = data.session?.user;
  return !!u && !u.is_anonymous; // email code confirmed, or Google/Apple linked
}

const clean = (e: string) => e.trim().toLowerCase();
// Google Play and App Store reviewers cannot receive a code mail. Their demo account
// signs in with a fixed 6-digit password typed into the same code field.
// Onur creates it once in Supabase (Authentication > Users > Add user, auto confirm).
const REVIEW = 'review@oddosportsapp.com';
export const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean(e));

// Step 1 of saving the current (anonymous) account: send a code to the email.
export async function linkEmail(email: string) {
  if (!supabase || !(await userId())) throw new Error('offline');
  if (clean(email) === REVIEW) throw new Error('already registered'); // the callers switch to signing in
  const { error } = await supabase.auth.updateUser({ email: clean(email), data: { lang: getLang() } }); // lang picks the code mail's language
  if (error) throw error;
}
export async function confirmLink(email: string, code: string) {
  // Depending on Supabase settings the code comes from the email-change or the signup mail; try both.
  let last: unknown = null;
  for (const type of ['email_change', 'signup', 'email'] as const) {
    const { error } = await supabase!.auth.verifyOtp({ email: clean(email), token: code.trim(), type });
    if (!error) return;
    last = error;
  }
  throw last;
}

// Signing in on a new device: only existing accounts, then the saved state comes back.
export async function sendLogin(email: string) {
  if (!supabase) throw new Error('offline');
  if (clean(email) === REVIEW) return;
  const { error } = await supabase.auth.signInWithOtp({ email: clean(email), options: { shouldCreateUser: false } });
  if (error) throw error;
}
export async function confirmLogin(email: string, code: string): Promise<AppState | null> {
  const { error } = clean(email) === REVIEW
    ? await supabase!.auth.signInWithPassword({ email: REVIEW, password: code.trim() })
    : await supabase!.auth.verifyOtp({ email: clean(email), token: code.trim(), type: 'email' });
  if (error) throw error;
  resetSession();
  return restore();
}

const BASE = Platform.OS === 'web' ? '' : SITE;
// Deletes the account on the server (if there is one) and signs out; the caller clears the device.
export async function deleteAccount() {
  if (!supabase) return;
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (token) {
    const res = await fetch(`${BASE}/.netlify/functions/delete-account`, { method: 'POST', headers: { authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error(`delete ${res.status}`);
  }
  await supabase.auth.signOut().catch(() => {});
  resetSession();
}

// ---- Sign in with Google / Apple ----
// The buttons show only once the provider is switched on in Supabase (EXPO_PUBLIC_AUTH_GOOGLE / _APPLE = 1),
// so nobody taps a button that ends in "provider not enabled".
export type Provider = 'google' | 'apple';
export const providers = (): Provider[] => {
  const on = (v?: string) => v === '1' || v === 'true';
  const list: Provider[] = [];
  if (on(process.env.EXPO_PUBLIC_AUTH_APPLE) && Platform.OS !== 'android') list.push('apple');
  if (on(process.env.EXPO_PUBLIC_AUTH_GOOGLE)) list.push('google');
  return list;
};

const PENDING = 'oddo.oauth';
const store = () => { try { return Platform.OS === 'web' ? window.localStorage : null; } catch { return null; } };
const NATIVE_RETURN = 'oddo://auth';
const webReturn = () => `${window.location.origin}${window.location.pathname}`;
const taken = (m: string) => /already|exists|identity_already/i.test(m);

// Result of a social sign-in: 'linked' keeps this device's data on the same account,
// 'restored' means the Google/Apple account already had ODDO data, which comes back here.
export type OAuthResult = { kind: 'linked' } | { kind: 'restored'; state: AppState | null } | { kind: 'redirect' } | { kind: 'cancel' };

// The anonymous account from the quick start gets the Google/Apple identity attached (data stays).
// If that identity already belongs to an ODDO account, we sign in there instead and restore its data.
// step 'login' ("I already have an account") goes straight to signing in: no attempt to attach the identity
// to a fresh anonymous account first, which made Google ask for the account twice.
export async function signInWith(p: Provider, step: 'link' | 'login' = 'link'): Promise<OAuthResult> {
  if (!supabase) throw new Error('offline');
  if (Platform.OS === 'web') return webOAuth(p, step);
  if (p === 'apple' && Platform.OS === 'ios') return appleNative(step);
  return nativeOAuth(p, step);
}


// Web: full-page redirect to Google/Apple and back to /app/; finishOAuth() completes it after reload.
async function webOAuth(p: Provider, step: 'link' | 'login'): Promise<OAuthResult> {
  const anon = step === 'link' && !!(await userId());
  store()?.setItem(PENDING, JSON.stringify({ p, step: anon ? 'link' : 'login' }));
  const opts = { provider: p, options: { redirectTo: webReturn() } } as const;
  const { error } = anon ? await supabase!.auth.linkIdentity(opts) : await supabase!.auth.signInWithOAuth(opts);
  if (error) { store()?.removeItem(PENDING); throw error; }
  return { kind: 'redirect' };
}

// Called once on start (web). Picks up tokens or an error from the URL after Google/Apple sent the user back.
export async function finishOAuth(): Promise<OAuthResult | null> {
  if (Platform.OS !== 'web' || !supabase) return null;
  const raw = store()?.getItem(PENDING);
  if (!raw) return null;
  const pending = JSON.parse(raw) as { p: Provider; step: 'link' | 'login' };
  const url = new URL(window.location.href);
  const params = new URLSearchParams(url.hash.replace(/^#/, ''));
  url.searchParams.forEach((v, k) => params.set(k, v));
  const clear = () => { store()?.removeItem(PENDING); window.history.replaceState(null, '', webReturn()); };
  const err = params.get('error_code') || params.get('error_description') || params.get('error');
  if (err) {
    if (pending.step === 'link' && taken(err)) return webOAuth(pending.p, 'login'); // identity has its own account: sign in there
    clear();
    if (/denied|cancel/i.test(err)) return { kind: 'cancel' };
    throw new Error(err);
  }
  const access = params.get('access_token'), refresh = params.get('refresh_token'), code = params.get('code');
  if (access && refresh) {
    const { error } = await supabase.auth.setSession({ access_token: access, refresh_token: refresh });
    if (error) { clear(); throw error; }
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) { clear(); throw error; }
  } else { clear(); return null; }
  clear();
  resetSession();
  return pending.step === 'login' ? { kind: 'restored', state: await restore() } : { kind: 'linked' };
}

// Native: in-app browser sheet, back via oddo://auth.
async function nativeOAuth(p: Provider, step: 'link' | 'login' = 'link'): Promise<OAuthResult> {
  const WebBrowser = await import('expo-web-browser');
  const anon = step === 'link' && !!(await userId());
  const opts = { provider: p, options: { redirectTo: NATIVE_RETURN, skipBrowserRedirect: true } } as const;
  const { data, error } = anon ? await supabase!.auth.linkIdentity(opts) : await supabase!.auth.signInWithOAuth(opts);
  if (error) throw error;
  const res = await WebBrowser.openAuthSessionAsync(data.url!, NATIVE_RETURN);
  if (res.type !== 'success') return { kind: 'cancel' };
  const u = new URL(res.url.replace('oddo://auth', 'https://x/auth'));
  const params = new URLSearchParams(u.hash.replace(/^#/, ''));
  u.searchParams.forEach((v, k) => params.set(k, v));
  const err = params.get('error_code') || params.get('error_description') || params.get('error');
  if (err) {
    if (anon && taken(err)) return nativeOAuth(p, 'login');
    throw new Error(err);
  }
  const access = params.get('access_token'), refresh = params.get('refresh_token'), code = params.get('code');
  const { error: e2 } = access && refresh
    ? await supabase!.auth.setSession({ access_token: access, refresh_token: refresh })
    : await supabase!.auth.exchangeCodeForSession(code || '');
  if (e2) throw e2;
  resetSession();
  return anon ? { kind: 'linked' } : { kind: 'restored', state: await restore() };
}

// iPhone: Apple's own sheet (Face ID), then the identity token goes to Supabase.
async function appleNative(step: 'link' | 'login' = 'link'): Promise<OAuthResult> {
  const Apple = await import('expo-apple-authentication');
  let cred;
  try {
    cred = await Apple.signInAsync({ requestedScopes: [Apple.AppleAuthenticationScope.FULL_NAME, Apple.AppleAuthenticationScope.EMAIL] });
  } catch (e) {
    if ((e as { code?: string })?.code === 'ERR_REQUEST_CANCELED') return { kind: 'cancel' };
    throw e;
  }
  if (!cred.identityToken) throw new Error('apple token missing');
  const token = { provider: 'apple' as const, token: cred.identityToken };
  if (step === 'link' && (await userId())) {
    const { error } = await supabase!.auth.linkIdentity(token);
    if (!error) { resetSession(); return { kind: 'linked' }; }
    if (!taken(error.message)) throw error;
  }
  const { error } = await supabase!.auth.signInWithIdToken(token);
  if (error) throw error;
  resetSession();
  return { kind: 'restored', state: await restore() };
}
