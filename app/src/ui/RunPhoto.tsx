import { useState } from 'react';
import { Image, Platform, View } from 'react-native';
import { t } from '../i18n';
import { pickPhoto, shrink } from '../media';
import { colors } from '../theme';
import { Button, LinkButton, Row } from './kit';

// A photo for a run, ride, walk or swim, like on Strava. Kept small (720 px) and only on this device.
export function RunPhoto({ value, onChange }: { value?: string; onChange: (img: string | undefined) => void }) {
  const [busy, setBusy] = useState(false);
  const pick = async (from: 'camera' | 'library') => {
    setBusy(true);
    try {
      const p = await pickPhoto(from);
      if (p) onChange(await shrink(p, 720, 0.7));
    } catch {}
    setBusy(false);
  };
  if (value) {
    return (
      <View style={{ gap: 8 }}>
        <Image testID="run-photo" source={{ uri: value }} resizeMode="cover" style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: 18, backgroundColor: colors.surface2 }} />
        <Row style={{ justifyContent: 'center', gap: 24 }}>
          <LinkButton label={t('run.photoChange')} onPress={() => pick('library')} />
          <LinkButton label={t('run.photoRemove')} onPress={() => onChange(undefined)} style={{ color: colors.dim }} />
        </Row>
      </View>
    );
  }
  // In the browser the phone's own picker already offers camera and library.
  if (Platform.OS === 'web') return <Button variant="ghost" label={t('run.photoAdd')} onPress={() => pick('library')} disabled={busy} />;
  return (
    <Row style={{ gap: 10 }}>
      <Button variant="ghost" small style={{ flex: 1 }} label={t('run.photoCamera')} onPress={() => pick('camera')} disabled={busy} />
      <Button variant="ghost" small style={{ flex: 1 }} label={t('run.photoLibrary')} onPress={() => pick('library')} disabled={busy} />
    </Row>
  );
}
