import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import * as C from '../community';
import { fmt, Key, t } from '../i18n';
import { daysLeft, GoalId, GOALS, goalKey, goalValue, monthKey, monthName, reviewYear, trophyInfo } from '../logic/social';
import { useApp } from '../state';
import { colors, fonts } from '../theme';
import { Bar, Bold, Button, Card, Eyebrow, Muted, Row, Sheet, Small, Stack } from '../ui/kit';
import { Avatar, Medal } from './Social';

const unit = (g: (typeof GOALS)[number], v: number) => (g.unit === 'km' ? `${fmt(v, 1)} / ${g.target} km` : `${v} / ${g.target}`);

// Three challenges every month, the same for everyone. Join with one tap; reaching the goal puts a medal in your trophy case.
export function MonthsSheet({ onClose, onTrophies }: { onClose: () => void; onTrophies: () => void }) {
  const { S, update } = useApp();
  const m = monthKey();
  const joined = S.social?.joined || [];
  const join = (id: GoalId) => update(d => { d.social = { ...d.social, joined: [...new Set([...(d.social?.joined || []), goalKey(id, m)])] }; });
  const joinAll = () => update(d => { d.social = { ...d.social, joined: [...new Set([...(d.social?.joined || []), ...GOALS.map(g => goalKey(g.id, m))])] }; });
  const none = !GOALS.some(g => joined.includes(goalKey(g.id, m)));
  return (
    <Sheet visible title={t('mon.title', { m: monthName(m, true) })} onClose={onClose}>
      <Stack gap={16}>
        <Muted>{t('mon.lead', { n: daysLeft() })}</Muted>
        {none ? <Button label={t('mon.joinAll')} onPress={joinAll} /> : null}
        {GOALS.map(g => <Goal key={g.id} id={g.id} on={joined.includes(goalKey(g.id, m))} onJoin={() => join(g.id)} />)}
        <Pressable accessibilityRole="button" onPress={onTrophies}><Text style={{ color: colors.accent, fontFamily: fonts.bold, textAlign: 'center' }}>{t('mon.case', { n: (S.social?.trophies || []).length })}</Text></Pressable>
      </Stack>
    </Sheet>
  );
}

function Goal({ id, on, onJoin }: { id: GoalId; on: boolean; onJoin: () => void }) {
  const { S } = useApp();
  const g = GOALS.find(x => x.id === id)!;
  const v = goalValue(S, id), done = v >= g.target;
  const [rows, setRows] = useState<C.BoardRow[] | null>(null);
  const [all, setAll] = useState(0);
  useEffect(() => {
    C.boardTop(`ch:${id}`, monthKey(), 'friends').then(setRows, () => setRows([]));
    C.boardTop(`ch:${id}`, monthKey(), 'all').then(r => setAll(r[0]?.total ?? 0), () => {});
  }, [id, on]);
  return (
    <Card style={{ gap: 12, borderColor: done ? colors.accent : colors.line }}>
      <Row style={{ gap: 12 }}>
        <Medal id={`m:x:${id}`} size={48} />
        <View style={{ flex: 1, gap: 2 }}>
          <Bold style={{ fontSize: 17 }}>{t(`mon.${id}` as Key)}</Bold>
          <Small>{t(`mon.${id}Sub` as Key)}</Small>
        </View>
      </Row>
      {on ? (
        <>
          <Bar pct={Math.min(100, (v / g.target) * 100)} />
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={{ fontFamily: fonts.display, fontSize: 20, color: colors.text }}>{unit(g, v)}</Text>
            <Small style={{ color: done ? colors.accent : colors.muted }}>{done ? t('mon.done') : t('mon.left', { n: daysLeft() })}</Small>
          </Row>
          {rows && rows.length > 1 ? (
            <Row style={{ gap: 6, flexWrap: 'wrap' }}>
              {rows.slice(0, 5).map(r => (
                <Row key={r.user_id} style={{ gap: 6, backgroundColor: colors.surface2, borderRadius: 999, paddingVertical: 4, paddingHorizontal: 8 }}>
                  <Avatar name={r.name} size={20} url={r.avatar} /><Small style={{ color: colors.text }}>{r.name} {g.unit === 'km' ? fmt(r.value, 1) : r.value}</Small>
                </Row>
              ))}
            </Row>
          ) : null}
        </>
      ) : <Button small label={t('mon.join')} onPress={onJoin} />}
      {all ? <Small>{t('mon.people', { n: all })}</Small> : null}
    </Card>
  );
}

// The medals on "Ich": monthly challenges reached and the year review.
export function TrophyCase({ onOpen }: { onOpen: (sheet: string) => void }) {
  const { S } = useApp();
  const list = [...(S.social?.trophies || [])].reverse();
  return (
    <Card style={{ gap: 12 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Eyebrow>{t('feed.trophyCase')}</Eyebrow>
        <Pressable onPress={() => onOpen('months')} hitSlop={8}><Text style={{ color: colors.accent, fontFamily: fonts.bold, fontSize: 14 }}>{t('mon.tile')} ›</Text></Pressable>
      </Row>
      {list.length ? (
        <Row style={{ gap: 12, flexWrap: 'wrap' }}>
          {list.slice(0, 12).map(x => {
            const i = trophyInfo(x.id);
            return <View key={x.id} style={{ alignItems: 'center', width: 72, gap: 4 }}><Medal id={x.id} size={52} /><Small style={{ textAlign: 'center' }} >{i.sub ? i.sub.split(' ')[0] : i.title}</Small></View>;
          })}
        </Row>
      ) : <Small>{t('mon.caseEmpty')}</Small>}
      <Button small variant="ghost" label={t('year.open', { y: reviewYear() })} onPress={() => onOpen('year')} />
    </Card>
  );
}

export function TrophiesSheet({ onClose, onOpen }: { onClose: () => void; onOpen: (sheet: string) => void }) {
  return <Sheet visible title={t('feed.trophyCase')} onClose={onClose}><TrophyCase onOpen={onOpen} /></Sheet>;
}
