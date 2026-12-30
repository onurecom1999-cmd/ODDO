// The Reels tab: ODDO's second half. Training and food on one side, content for your brand, gym or clients on the other.
import { useState } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { Key, t } from '../i18n';
import { Audience, TEMPLATES } from '../reel/templates';
import { TemplateTile, useReelVars } from '../sheets/Reel';
import { useTier } from '../pro';
import { useApp } from '../state';
import { colors, fonts } from '../theme';
import { Icon } from '../ui/icons';
import { Badge, Bold, Card, Chip, Chips, Muted, Row, Small, Stack } from '../ui/kit';

const AUD: Audience[] = ['me', 'studio', 'coach'];

export function Reels({ onOpen }: { onOpen: (sheet: string) => void }) {
  const { S } = useApp();
  const [aud, setAud] = useState<Audience>(S.biz === 'studio' ? 'studio' : S.biz === 'coach' ? 'coach' : 'me');
  const vars = useReelVars();
  const [tier] = useTier();
  const { width } = useWindowDimensions();
  const col = Math.min(480, width) - 32;
  const w = Math.floor((col - 12) / 2);
  const list = TEMPLATES.filter(x => x.audience === aud);
  return (
    <Stack gap={18} style={{ paddingTop: 6 }}>
      <View style={{ gap: 8 }}>
        <Text style={{ fontFamily: fonts.display, fontSize: 52, lineHeight: 54, color: colors.text, textTransform: 'uppercase' }}>
          {t('reels.title')}<Text style={{ color: colors.accent }}>.</Text>
        </Text>
        <Text style={{ fontFamily: fonts.bold, fontSize: 17, lineHeight: 23, color: colors.text }}>{t('reels.lead')}</Text>
        <Small>{t('reels.how')}</Small>
      </View>
      <Chips>{AUD.map(a => <Chip key={a} label={t(`reels.for.${a}` as Key)} on={aud === a} onPress={() => setAud(a)} />)}</Chips>
      <Muted>{t(`reels.forSub.${aud}` as Key)}</Muted>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {list.map(tpl => <TemplateTile key={tpl.id} tpl={tpl} vars={vars} w={w} locked={tier === 'free'} onPress={() => onOpen(`reel:${tpl.id}`)} />)}
      </View>
      <Pressable accessibilityRole="button" onPress={() => onOpen('creator')}>
        <Card style={{ gap: 6 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Row style={{ gap: 10 }}><Icon name="list" size={20} color={colors.accent} /><Bold>{t('reels.plan')}</Bold></Row>
            <Badge label="Ultimate" accent />
          </Row>
          <Small>{t('reels.planSub')}</Small>
        </Card>
      </Pressable>
    </Stack>
  );
}
