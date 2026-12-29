import { ReactNode, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { account, finishOAuth, OAuthResult, savedLocally, confirmLink, confirmLogin, linkEmail, sendLogin, validEmail } from '../account';
import { t } from '../i18n';
import type { AppState } from '../logic/types';
import { colors, fonts } from '../theme';
import { Button, Field, Muted, Row, Screen, Small, Stack, ToastHost, useToast } from '../ui/kit';
import { InAppWarn } from '../ui/InAppWarn';
import { SocialLogin } from '../ui/SocialLogin';
import { Logo } from './Onboarding';
import { resetSession, restore } from '../cloud';

// Onur's rule (2026-12-09): nobody uses ODDO without an account, so no entry can get lost with a browser or phone.
// The anonymous account from the quick start gets an email + code before the first entry. If the email already
// has an account, the same screen signs in there instead and brings its data back.
// Offline or without a backend we cannot sign anyone in, so the app stays usable and asks again on the next start.
export function SignupGate({ children, onRestored, onBack }: { children: ReactNode; onRestored: (s: AppState) => void; onBack?: () => void }) {
  const toast = useToast();
  const [state, setState] = useState<'check' | 'ask' | 'ok'>('check');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState<'link' | 'login' | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    const slow = setTimeout(() => { if (live) setState(s => (s === 'check' ? 'ok' : s)); }, 6000);
    // Back from Google/Apple (web redirect): finish that first, then decide.
    finishOAuth().then(r => { if (r) social(r); }, () => toast(t('com.err.failed'))).finally(() =>
    savedLocally().then(ok => ok ? (live && setState('ok')) : account().then(a => { if (live) setState(a && a.anonymous ? 'ask' : 'ok'); }))
      .catch(() => { if (live) setState('ok'); }));
    return () => { live = false; clearTimeout(slow); };
  }, []);
  // Signed in somewhere else meanwhile (a Google login that finished in another tab or browser sheet):
  // when the app comes back to the front, let the person in instead of asking again.
  useEffect(() => {
    if (state !== 'ask' || typeof document === 'undefined' || !document.addEventListener) return;
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      savedLocally().then(async ok => {
        if (!ok) return;
        resetSession();
        const s = await restore().catch(() => null);
        if (s?.profile) onRestored(s);
        setState('ok');
      }).catch(() => {});
    };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => { document.removeEventListener('visibilitychange', check); window.removeEventListener('focus', check); };
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  function social(r: OAuthResult) {
    if (r.kind === 'restored') { if (r.state) onRestored(r.state); toast(t('acc.welcomeBack')); setState('ok'); }
    else if (r.kind === 'linked') { toast(t('acc.saved')); setState('ok'); }
  }

  if (state === 'ok') return <>{children}</>;
  if (state === 'check') return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={colors.accent} /></View>;

  const fail = (e: unknown) => {
    const m = String((e as Error)?.message || '');
    toast(/offline|fetch|network/i.test(m) ? t('com.offline') : /expired|invalid|token/i.test(m) ? t('acc.badCode') : t('com.err.failed'));
  };
  const send = async () => {
    if (!validEmail(email)) { toast(t('acc.badEmail')); return; }
    setBusy(true);
    try {
      await linkEmail(email);
      setSent('link');
    } catch (e) {
      // This email already has an account: sign in there instead.
      if (/already|registered|exists/i.test(String((e as Error)?.message || ''))) {
        try { await sendLogin(email); setSent('login'); } catch (e2) { fail(e2); }
      } else fail(e);
    }
    setBusy(false);
  };
  const confirm = async () => {
    setBusy(true);
    try {
      if (sent === 'login') {
        const s = await confirmLogin(email, code);
        if (s) { onRestored(s); toast(t('acc.welcomeBack')); }
      } else {
        await confirmLink(email, code);
        toast(t('acc.saved'));
      }
      setState('ok');
    } catch (e) { fail(e); }
    setBusy(false);
  };

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <Row style={{ gap: 12, paddingVertical: 10 }}>
          {onBack && !sent ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t('back')} onPress={onBack} hitSlop={12}
              style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: colors.text, fontSize: 24, lineHeight: 26, marginTop: -2, marginLeft: -2 }}>‹</Text>
            </Pressable>
          ) : null}
          <Logo />
        </Row>
        <Stack gap={16} style={{ paddingTop: 20 }}>
          <InAppWarn />
          <Text style={{ fontFamily: fonts.display, fontSize: 44, lineHeight: 46, color: colors.text, textTransform: 'uppercase' }}>{t('gate.title')}</Text>
          <Muted>{t('gate.lead')}</Muted>
          {sent ? null : <SocialLogin onDone={social} />}
          <Field label={t('acc.email')} value={email} onChangeText={setEmail} placeholder="name@mail.com" keyboardType="email-address" autoCapitalize="none" autoComplete="email" editable={!sent} />
          {sent ? (
            <>
              <Field label={t('acc.code')} value={code} onChangeText={setCode} placeholder="123456" keyboardType="number-pad" maxLength={8} autoComplete="one-time-code" />
              <Button label={t('gate.go')} onPress={confirm} disabled={busy || code.trim().length < 6} />
              <Small>{sent === 'login' ? t('gate.known', { email: email.trim() }) : t('acc.codeSent', { email: email.trim() })}</Small>
              <Button small variant="ghost" label={t('acc.other')} onPress={() => { setSent(null); setCode(''); }} />
            </>
          ) : <Button label={t('acc.send')} onPress={send} disabled={busy} />}
          <Small style={{ textAlign: 'center' }}>{t('gate.why')}</Small>
        </Stack>
      </Screen>
      <ToastHost />
    </View>
  );
}
