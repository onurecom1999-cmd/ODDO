import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { OAuthResult, oauthWorksHere, Provider, providers, signInWith } from '../account';
import { t } from '../i18n';
import { colors, fonts } from '../theme';
import { useToast } from './kit';

const GoogleG = () => (
  <Svg width={18} height={18} viewBox="0 0 48 48">
    <Path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z" />
    <Path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.7 6c4.5-4.2 6.9-10.3 6.9-17.7z" />
    <Path fill="#FBBC05" d="M10.6 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.9-6.1z" />
    <Path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-5 2.3-8.2 2.3-6.2 0-11.5-4.1-13.4-9.8l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
  </Svg>
);
const AppleLogo = () => (
  <Svg width={16} height={19} viewBox="0 0 384 470">
    <Path fill="#000" d="M318 249c-1-55 45-82 47-83-26-37-65-42-79-43-34-3-66 20-83 20s-44-19-72-19C94 125 45 154 25 202c-41 86-10 213 30 282 20 33 43 70 74 69 30-1 41-19 77-19s46 19 77 18c32-1 52-33 72-66 22-38 31-74 32-76-1 0-68-26-69-161zM259 85c16-20 27-47 24-75-23 1-52 16-69 36-15 17-28 45-25 72 27 2 54-13 70-33z" />
  </Svg>
);

// "Weiter mit Apple / Google" above the email form. Renders nothing until a provider is switched on.
export function SocialLogin({ onDone, login }: { onDone: (r: OAuthResult) => void; login?: boolean }) {
  const toast = useToast();
  const [busy, setBusy] = useState<Provider | null>(null);
  const list = oauthWorksHere() ? providers() : [];
  if (!list.length) return null;
  const go = async (p: Provider) => {
    setBusy(p);
    try { const r = await signInWith(p, login ? 'login' : 'link'); if (r.kind !== 'redirect') onDone(r); }
    catch (e) { toast(/offline|fetch|network/i.test(String((e as Error)?.message)) ? t('com.offline') : t('com.err.failed')); }
    setBusy(null);
  };
  return (
    <View style={{ gap: 10 }}>
      {list.map(p => (
        <Pressable key={p} accessibilityRole="button" disabled={!!busy} onPress={() => go(p)}
          style={({ pressed }) => [{ height: 54, borderRadius: 16, backgroundColor: '#fff', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, opacity: busy && busy !== p ? 0.5 : 1 }, pressed && { transform: [{ scale: 0.98 }] }]}>
          {p === 'apple' ? <AppleLogo /> : <GoogleG />}
          <Text style={{ fontFamily: fonts.bold, fontSize: 16, color: '#000' }}>{busy === p ? '…' : t(p === 'apple' ? 'auth.apple' : 'auth.google')}</Text>
        </Pressable>
      ))}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 }}>
        <View style={{ flex: 1, height: 1, backgroundColor: colors.line }} />
        <Text style={{ color: colors.muted, fontFamily: fonts.bold, fontSize: 12 }}>{t('auth.or')}</Text>
        <View style={{ flex: 1, height: 1, backgroundColor: colors.line }} />
      </View>
    </View>
  );
}
