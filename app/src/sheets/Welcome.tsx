// One short screen right after the first sign-in: what ODDO does, and the one thing worth doing now
// (body details, so calories and protein fit). Shown once; "Später" is always fine.
import { Text, View } from 'react-native';
import { Key, t } from '../i18n';
import { useApp } from '../state';
import { colors, fonts } from '../theme';
import { Icon, IconName } from '../ui/icons';
import { Button, LinkButton, Muted, Row, Sheet, Stack } from '../ui/kit';

const ITEMS: [IconName, string][] = [['food', 'food'], ['train', 'train'], ['reels', 'reels'], ['community', 'community']];

export function WelcomeSheet({ onClose, onBody }: { onClose: () => void; onBody: () => void }) {
  const { S } = useApp();
  const estimated = !!S.profile?.estimated;
  return (
    <Sheet visible title="ODDO" onClose={onClose}>
      <Stack gap={18}>
        <Text style={{ fontFamily: fonts.display, fontSize: 44, lineHeight: 46, color: colors.text, textTransform: 'uppercase' }}>
          {t('welcome.title')}
        </Text>
        <Muted>{t('welcome.lead')}</Muted>
        <Stack gap={12}>
          {ITEMS.map(([ic, k]) => (
            <Row key={k} style={{ gap: 12, alignItems: 'flex-start' }}>
              <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={ic} size={20} color={colors.accent} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontFamily: fonts.bold, fontSize: 15 }}>{t(`welcome.${k}.t` as Key)}</Text>
                <Text style={{ color: colors.muted, fontFamily: fonts.body, fontSize: 13, lineHeight: 18 }}>{t(`welcome.${k}.s` as Key)}</Text>
              </View>
            </Row>
          ))}
        </Stack>
        {estimated ? (
          <View style={{ backgroundColor: colors.surface, borderColor: colors.accent, borderWidth: 1, borderRadius: 20, padding: 16, gap: 12 }}>
            <Text style={{ color: colors.text, fontFamily: fonts.bold, fontSize: 16 }}>{t('welcome.body.t')}</Text>
            <Muted>{t('welcome.body.s')}</Muted>
            <Button label={t('welcome.body.cta')} onPress={onBody} />
          </View>
        ) : (
          <Button label={t('tour.go')} onPress={onClose} />
        )}
        {estimated ? <View style={{ alignItems: 'center' }}><LinkButton label={t('welcome.later')} onPress={onClose} /></View> : null}
      </Stack>
    </Sheet>
  );
}
