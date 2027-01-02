import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import * as C from '../community';
import { fmt, Key, t } from '../i18n';
import { isReps, liftTitle, LIFTS, monthKey, monthName } from '../logic/social';
import { useApp } from '../state';
import { useTier } from '../pro';
import { colors, fonts } from '../theme';
import { Bold, Card, Chip, Muted, Row, Sheet, Small, Stack } from '../ui/kit';
import { Avatar, errText, rankName } from './Social';

type M = { id: string; label: () => string; period: () => string; fmt: (r: C.BoardRow) => [string, string] };
const METRICS: M[] = [
  ...LIFTS.map(k => ({
    id: `lift:${k}`, label: () => liftTitle(k), period: () => monthKey(),
    fmt: (r: C.BoardRow): [string, string] => isReps(k) ? [t('board.reps', { n: fmt(r.value) }), ''] : [`${fmt(Math.round(r.value))} kg`, r.detail?.kg ? t('board.from', { kg: fmt(r.detail.kg), reps: r.detail.reps ?? 0 }) : ''],
  })),
  { id: 'km', label: () => t('board.km'), period: () => monthKey(), fmt: r => [`${fmt(r.value, 1)} km`, ''] },
  { id: 'train', label: () => t('board.train'), period: () => monthKey(), fmt: r => [t('board.trainN', { n: r.value }), ''] },
  { id: 'streak', label: () => t('board.streak'), period: () => 'now', fmt: r => [t('board.days', { n: r.value }), ''] },
];

// Leaderboards per exercise and month: among friends, in your gym, or everyone. The best set counts as estimated 1RM.
export function BoardsSheet({ onClose, initial, onPro }: { onClose: () => void; initial?: string; onPro: () => void }) {
  const { S } = useApp();
  const [tier] = useTier();
  const [metric, setMetric] = useState(METRICS.find(m => m.id === initial) || METRICS[0]);
  const [scope, setScope] = useState<C.Scope>('friends');
  const [rows, setRows] = useState<C.BoardRow[] | null>(null);
  const [err, setErr] = useState('');
  const [me, setMe] = useState<string | null>(null);
  useEffect(() => {
    setRows(null); setErr('');
    C.me().then(setMe);
    C.boardTop(metric.id, metric.period(), scope).then(setRows, e => setErr(errText(e)));
  }, [metric, scope]);
  const mine = rows?.find(r => r.user_id === me);
  // Free: the podium and your own place. Pro: the whole list.
  const shown = tier === 'free' ? (rows || []).filter(r => r.place <= 3 || r.user_id === me) : rows || [];
  const hidden = (rows?.length ?? 0) - shown.length;
  const total = rows?.[0]?.total ?? 0;
  return (
    <Sheet visible title={t('board.title')} onClose={onClose}>
      <Stack gap={14}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {METRICS.map(m => <Chip key={m.id} label={m.label()} on={metric.id === m.id} onPress={() => setMetric(m)} />)}
        </ScrollView>
        <Row style={{ gap: 8 }}>
          {(['friends', 'studio', 'all'] as C.Scope[]).map(s => <Chip key={s} label={t(`feed.scope.${s}` as Key)} on={scope === s} onPress={() => setScope(s)} style={{ flex: 1, alignItems: 'center' }} />)}
        </Row>
        <Small>{metric.id === 'streak' ? t('board.now') : monthName(monthKey())}{total ? ` · ${t('board.people', { n: total })}` : ''}</Small>
        {mine ? (
          <Card style={{ borderColor: colors.accent, gap: 4 }}>
            <Small style={{ color: colors.accent }}>{t('board.you')}</Small>
            <Text style={{ fontFamily: fonts.display, fontSize: 34, color: colors.text }}>{t('board.place', { n: mine.place, of: total })}</Text>
            <Small>{metric.fmt(mine).filter(Boolean).join(' · ')}</Small>
          </Card>
        ) : null}
        {err ? <Muted>{err}</Muted> : !rows ? <ActivityIndicator color={colors.accent} /> : rows.length ? (
          <Card style={{ paddingVertical: 4 }}>
            {shown.map((r, i) => {
              const [v, sub] = metric.fmt(r);
              const top = r.place <= 3;
              return (
                <Row key={r.user_id} style={{ gap: 12, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: colors.line, backgroundColor: r.user_id === me ? colors.surface2 : 'transparent' }}>
                  <Text style={{ width: 30, fontFamily: fonts.display, fontSize: 20, color: top ? colors.accent : colors.dim }}>{r.place <= 3 ? ['🥇', '🥈', '🥉'][r.place - 1] : r.place}</Text>
                  <Avatar name={r.name} size={32} url={r.avatar} />
                  <View style={{ flex: 1 }}>
                    <Bold>{r.user_id === me ? t('com.you') : r.name}</Bold>
                    <Small>{sub || rankName(r.level)}</Small>
                  </View>
                  <Text style={{ fontFamily: fonts.display, fontSize: 20, color: colors.text }}>{v}</Text>
                </Row>
              );
            })}
            {hidden > 0 ? (
              <Pressable accessibilityRole="button" onPress={onPro} style={{ paddingVertical: 14, borderTopWidth: 1, borderTopColor: colors.line, alignItems: 'center', gap: 2 }}>
                <Bold>🔒 {t('board.more', { n: hidden })}</Bold>
                <Small style={{ color: colors.accent }}>{t('trend.unlock')}</Small>
              </Pressable>
            ) : null}
          </Card>
        ) : <Muted>{t(scope === 'studio' ? 'board.emptyStudio' : 'board.empty')}</Muted>}
        <Small>{t(metric.id.startsWith('lift:') ? 'board.howLift' : 'board.how')}</Small>
        {S.social?.boardsOff ? <Small style={{ color: colors.warn }}>{t('board.hidden')}</Small> : null}
      </Stack>
    </Sheet>
  );
}

