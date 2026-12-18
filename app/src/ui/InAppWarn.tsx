import { useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { t } from '../i18n';
import { colors, fonts } from '../theme';
import { Button, Small } from './kit';

// Instagram, TikTok, Facebook & co. open links in their own small browser. What is saved there is gone as soon as
// the person opens ODDO in Safari/Chrome or from the home screen, so we say it before the first entry.
const IN_APP = /Instagram|FBAN|FBAV|FB_IAB|FBIOS|TikTok|musical_ly|BytedanceWebview|Snapchat|LinkedInApp|Twitter|Line\/|Pinterest/i;
export function inAppBrowser() {
  return Platform.OS === 'web' && typeof navigator !== 'undefined' && IN_APP.test(navigator.userAgent || '');
}

export function InAppWarn() {
  const [copied, setCopied] = useState(false);
  if (!inAppBrowser()) return null;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const android = /android/i.test(navigator.userAgent);
  const url = location.href;
  const open = () => {
    // Android can hand the page straight to Chrome; iPhone only allows copying the link.
    if (android) { location.href = `intent://${location.host}${location.pathname}${location.search}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url)};end`; return; }
    navigator.clipboard?.writeText(url).then(() => setCopied(true), () => {});
  };
  return (
    <View testID="inapp-warn" style={{ gap: 10, padding: 16, borderRadius: 18, borderWidth: 2, borderColor: colors.accent, backgroundColor: colors.surface }}>
      <Text style={{ fontFamily: fonts.heavy, fontSize: 17, color: colors.text }}>{t('inapp.title')}</Text>
      <Small>{ios ? t('inapp.ios') : t('inapp.other')}</Small>
      <Button small label={android ? t('inapp.open') : copied ? t('inapp.copied') : t('inapp.copy')} onPress={open} />
    </View>
  );
}
