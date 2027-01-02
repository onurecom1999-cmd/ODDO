import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { t } from './i18n';
import { supabase } from './supabase';

// Phone push for respect, comments, new followers and messages (sent by the Netlify function "push").
// Only asks for permission at a moment that makes sense (after following someone); otherwise uses what was already allowed.
let saved = '';
export async function registerPush(ask = false) {
  if (Platform.OS === 'web' || !supabase) return;
  try {
    let perm = await Notifications.getPermissionsAsync();
    if (!perm.granted && ask && perm.canAskAgain) perm = await Notifications.requestPermissionsAsync();
    if (!perm.granted) return;
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('social', { name: t('push.channel'), importance: Notifications.AndroidImportance.HIGH }).catch(() => {});
    }
    const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ?? Constants.easConfig?.projectId;
    const { data: token } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    if (!token || token === saved) return;
    const { data: s } = await supabase.auth.getSession();
    if (!s.session) return;
    const { error } = await supabase.rpc('save_push_token', { p_token: token });
    if (!error) saved = token;
  } catch {
    // No push service (emulator, no Google services, not configured yet): the app works the same without it.
  }
}

// Tapping a push opens the right place: messages, news, or the community feed.
export function usePushTaps(onTap: (kind: string) => void) {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    registerPush();
    const sub = Notifications.addNotificationResponseReceivedListener(r => {
      const kind = (r.notification.request.content.data as { kind?: string } | undefined)?.kind;
      if (kind) onTap(kind);
    });
    return () => sub.remove();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}
