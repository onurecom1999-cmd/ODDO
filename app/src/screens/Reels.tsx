// The Reels tab: ODDO's second half. Training and food on one side, content for your brand, gym or clients on the other.
import { useState } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { Key, t } from '../i18n';
import { Audience, TEMPLATES } from '../reel/templates';
import { reelAccess, reelWho, Who } from '../reel/access';
import { TemplateTile, useReelVars } from '../sheets/Reel';
import { useTier } from '../pro';
import { useApp } from '../state';
import { colors, fonts } from '../theme';
import { Icon } from '../ui/icons';
import { Badge, Bold, Card, Chip, Chips, Muted, Row, Small, Stack } from '../ui/kit';

const AUD: Audience[] = ['gym', 'life', 'biz'];
const WHO: Who[] = ['me', 'studio', 'coach'];

export function Reels({ onOpen }: { onOpen: (sheet: string) => void }) {
  const { S, update } = useApp();
  const who = reelWho(S);
  const [aud, setAud] = useState<Audience>(who && who !== 'me' ? 'biz' : 'gym');
  const pickWho = (w: Who) => { update(d => { d.reels = { ...(d.reels || {}), for: w }; }); setAud(w === 'me' ? 'gym' : 'biz'); };
  const vars = useReelVars();
  const [tier] = useTier();
  const acc = reelAccess(S, tier);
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
      {!S.reels?.for ? (
        <Card style={{ gap: 10, borderColor: colors.accent }}>
          <Bold>{t('reels.who')}</Bold>
          <Row style={{ gap: 8, flexWrap: 'wrap' }}>
            {WHO.map(w => <Chip key={w} label={t(`reels.who.${w}` as Key)} on={who === w} onPress={() => pickWho(w)} />)}
          </Row>
        </Card>
      ) : null}
      {!acc.pro ? (
        <View style={{ backgroundColor: colors.surface2, borderRadius: 14, padding: 12, gap: 2 }}>
          <Text style={{ color: acc.first ? colors.accent : colors.text, fontFamily: fonts.heavy, fontSize: 14 }}>{acc.first ? t('reel.planFirst') : acc.weekUsed ? t('reel.planUsed') : t('reel.planFree')}</Text>
          {!acc.first ? <Pressable accessibilityRole="button" onPress={() => onOpen('pro')}><Small style={{ color: colors.accent }}>{t('reel.upsell')}</Small></Pressable> : null}
        </View>
      ) : null}
      <Chips>{AUD.map(a => <Chip key={a} label={t(`reels.for.${a}` as Key)} on={aud === a} onPress={() => setAud(a)} />)}</Chips>
      <Muted>{t(`reels.forSub.${aud}` as Key)}</Muted>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {list.map(tpl => <TemplateTile key={tpl.id} tpl={tpl} vars={vars} w={w} locked={!acc.full} onPress={() => onOpen(`reel:${tpl.id}`)} />)}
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
