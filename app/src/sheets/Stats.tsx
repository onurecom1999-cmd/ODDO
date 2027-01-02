import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { fmt, getLang, l3, LOCALE, t, type Key } from '../i18n';
import { fromKey } from '../logic/day';
import { bestEfforts, clock, liftBests, loadTrend, paceOf, predictions, trainingLog, weekGoal, weekProgress } from '../logic/stats';
import { STD } from '../logic/strength';
import { useTier } from '../pro';
import { useApp } from '../state';
import { colors, fonts } from '../theme';
import { Bar, Bold, Button, Card, Eyebrow, Muted, Row, Sheet, Small, Stack } from '../ui/kit';

const date = (k: string) => fromKey(k).toLocaleDateString(LOCALE[getLang()], { day: 'numeric', month: 'short', year: 'numeric' });
const distName = (km: number) => (km === 21.1 ? t('stats.half') : km === 42.2 ? t('stats.marathon') : `${km} km`);

// Pro analysis on "Ich": weekly goal, training log with food, load, best efforts, predictions, all-time lifts.
// Free sees the same cards dimmed behind one unlock button, like a shop window.
export function ProStats({ onPro }: { onPro: () => void }) {
  const [tier] = useTier();
  const locked = tier === 'free';
  return (
    <View>
      <Stack gap={14} style={locked ? { opacity: 0.35 } : undefined}>
        <WeekGoalCard locked={locked} />
        <LogCard />
        <EffortsCard />
        <LiftsCard />
      </Stack>
      {locked ? (
        <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'flex-start', paddingTop: 40 }}>
          <Card style={{ borderColor: colors.accent, gap: 10, width: '92%', backgroundColor: colors.surface }}>
            <Text style={{ fontSize: 22 }}>🔒</Text>
            <Text style={{ fontFamily: fonts.display, fontSize: 28, color: colors.text }}>{t('stats.lockT').toLocaleUpperCase(LOCALE[getLang()])}</Text>
            <Small style={{ color: colors.text }}>{t('stats.lockSub')}</Small>
            <Button label={t('trend.unlock')} onPress={onPro} />
          </Card>
        </View>
      ) : null}
    </View>
  );
}

function WeekGoalCard({ locked }: { locked: boolean }) {
  const { S, update } = useApp();
  const [edit, setEdit] = useState(false);
  const g = weekGoal(S), p = weekProgress(S);
  const set = (k: 'train' | 'km', v: number) => update(d => { d.social = { ...d.social, weekGoal: { ...weekGoal(d), [k]: Math.max(0, v) } }; });
  return (
    <Card style={{ gap: 12 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Eyebrow>{t('stats.goalT')}</Eyebrow>
        {!locked ? <Pressable onPress={() => setEdit(!edit)} hitSlop={8}><Text style={{ color: colors.accent, fontFamily: fonts.bold, fontSize: 14 }}>{edit ? t('done') : t('edit')}</Text></Pressable> : null}
      </Row>
      <GoalRow label={t('stats.goalTrain')} v={p.train} of={g.train} unit="" />
      {g.km || edit ? <GoalRow label={t('stats.goalKm')} v={p.km} of={g.km} unit=" km" /> : null}
      <GoalRow label={t('stats.goalFood')} v={p.food} of={7} unit="" />
      {edit ? (
        <Stack gap={8}>
          <Stepper label={t('stats.goalTrain')} v={g.train} step={1} onChange={v => set('train', Math.min(14, v))} />
          <Stepper label={t('stats.goalKm')} v={g.km} step={5} onChange={v => set('km', Math.min(300, v))} />
        </Stack>
      ) : null}
    </Card>
  );
}
function GoalRow({ label, v, of, unit }: { label: string; v: number; of: number; unit: string }) {
  return (
    <Stack gap={6}>
      <Row style={{ justifyContent: 'space-between' }}><Bold>{label}</Bold><Small style={{ color: of && v >= of ? colors.accent : colors.muted }}>{fmt(v, unit ? 1 : 0)}{unit} / {of}{unit}</Small></Row>
      <Bar pct={of ? Math.min(100, (v / of) * 100) : 0} thin />
    </Stack>
  );
}
function Stepper({ label, v, step, onChange }: { label: string; v: number; step: number; onChange: (v: number) => void }) {
  return (
    <Row style={{ justifyContent: 'space-between' }}>
      <Small>{label}</Small>
      <Row style={{ gap: 14 }}>
        <Pressable onPress={() => onChange(v - step)} hitSlop={8}><Text style={{ color: colors.accent, fontFamily: fonts.heavy, fontSize: 22 }}>−</Text></Pressable>
        <Text style={{ fontFamily: fonts.display, fontSize: 20, color: colors.text, minWidth: 30, textAlign: 'center' }}>{v}</Text>
        <Pressable onPress={() => onChange(v + step)} hitSlop={8}><Text style={{ color: colors.accent, fontFamily: fonts.heavy, fontSize: 22 }}>+</Text></Pressable>
      </Row>
    </Row>
  );
}

// Training log: one bubble per day sized by load, a lime ring when food stayed within the budget.
function LogCard() {
  const { S } = useApp();
  const weeks = trainingLog(S, 4);
  const trend = loadTrend(S);
  const max = Math.max(30, ...weeks.flatMap(w => w.days.map(d => d.load)));
  const wd = [1, 2, 3, 4, 5, 6, 0].map(i => new Date(2027, 0, 3 + i).toLocaleDateString(LOCALE[getLang()], { weekday: 'narrow' }));
  return (
    <Card style={{ gap: 12 }}>
      <Eyebrow>{t('stats.logT')}</Eyebrow>
      <Row>{wd.map((d, i) => <Text key={i} style={{ flex: 1, textAlign: 'center', fontFamily: fonts.bold, fontSize: 12, color: colors.muted }}>{d}</Text>)}</Row>
      {weeks.map(w => (
        <View key={w.monday} style={{ gap: 4 }}>
          <Row>
            {w.days.map(d => {
              const size = d.load ? 12 + (26 * d.load) / max : 6;
              return (
                <View key={d.key} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', height: 42 }}>
                  <View style={{
                    width: size, height: size, borderRadius: size / 2, opacity: d.future ? 0.2 : 1,
                    backgroundColor: d.load ? colors.accent : colors.surface2,
                    borderWidth: d.food === 'in' ? 3 : 0, borderColor: d.load ? colors.ink : colors.accent,
                  }} />
                </View>
              );
            })}
          </Row>
          <Small style={{ textAlign: 'right' }}>{t('stats.weekLine', { n: w.trainings, km: fmt(w.km, 1), food: w.foodDays })}</Small>
        </View>
      ))}
      <Small>{t('stats.logLegend')}</Small>
      <View style={{ backgroundColor: colors.surface2, borderRadius: 12, padding: 12, gap: 2 }}>
        <Bold>{t('stats.load', { n: trend.now })} · {t(`stats.load.${trend.level}` as Key)}</Bold>
        <Small>{t('stats.loadSub', { last: trend.last, avg: trend.avg })}</Small>
      </View>
    </Card>
  );
}

function EffortsCard() {
  const { S } = useApp();
  const eff = bestEfforts(S).filter(e => e.best);
  const pr = predictions(S);
  return (
    <Card style={{ gap: 12 }}>
      <Eyebrow>{t('stats.effortsT')}</Eyebrow>
      {eff.length ? eff.map(e => (
        <Row key={e.km} style={{ gap: 12 }}>
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontFamily: fonts.heavy, fontSize: 12, color: colors.ink }}>{e.km === 21.1 ? 'HM' : `${e.km}K`}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Bold>{distName(e.km)}</Bold>
            <Small>{date(e.best!.date)}{e.second ? ` · ${t('stats.second', { t: clock(e.second.min) })}` : ''}</Small>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={{ fontFamily: fonts.display, fontSize: 22, color: colors.text }}>{clock(e.best!.min)}</Text>
            <Small>{paceOf(e.best!.min, e.km)} /km</Small>
          </View>
        </Row>
      )) : <Muted>{t('stats.noRuns')}</Muted>}
      {pr ? (
        <View style={{ gap: 8, marginTop: 4 }}>
          <Bold>{t('stats.predT')}</Bold>
          <Row style={{ flexWrap: 'wrap', gap: 10 }}>
            {pr.list.map(x => (
              <View key={x.km} style={{ backgroundColor: colors.surface2, borderRadius: 12, padding: 10, minWidth: '46%', flexGrow: 1 }}>
                <Small>{distName(x.km)}</Small>
                <Text style={{ fontFamily: fonts.display, fontSize: 22, color: colors.text }}>{clock(x.min)}</Text>
                <Small>{paceOf(x.min, x.km)} /km</Small>
              </View>
            ))}
          </Row>
          <Small>{t('stats.predSub', { km: fmt(pr.from.km, 1), date: date(pr.from.key) })}</Small>
        </View>
      ) : null}
    </Card>
  );
}

function LiftsCard() {
  const { S } = useApp();
  const list = liftBests(S);
  return (
    <Card style={{ gap: 10 }}>
      <Eyebrow>{t('stats.liftsT')}</Eyebrow>
      {list.length ? list.map(x => (
        <Row key={x.key} style={{ justifyContent: 'space-between' }}>
          <View><Bold>{l3(STD[x.key].t)}</Bold><Small>{date(x.best.date)}</Small></View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={{ fontFamily: fonts.display, fontSize: 22, color: colors.text }}>{STD[x.key].reps ? `${x.best.reps}×` : `${fmt(Math.round(x.best.v))} kg`}</Text>
            {!STD[x.key].reps ? <Small>{t('board.from', { kg: fmt(x.best.kg), reps: x.best.reps })}</Small> : null}
          </View>
        </Row>
      )) : <Muted>{t('stats.noLifts')}</Muted>}
    </Card>
  );
}

export function StatsSheet({ onClose, onPro }: { onClose: () => void; onPro: () => void }) {
  return <Sheet visible title={t('stats.title')} onClose={onClose}><ProStats onPro={onPro} /></Sheet>;
}
