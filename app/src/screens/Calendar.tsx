import { useRef, useState } from 'react';
import { Animated, PanResponder, Platform, Pressable, Text, View } from 'react-native';
import { fmt, getLang, Key, LOCALE, t } from '../i18n';
import { addDays, dayKey, fromKey } from '../logic/day';
import { weekday } from '../logic/names';
import {
  CalCat, CalItem, CATS, CAT_COLOR, colorOf, DURS, endTime, itemsOn, MAX_PROJECTS, mondayOf, newId, planner,
  PROJECT_COLORS, reorderTimes, templateDay, toMin, validTime, weekIcs, weekKeys, weekSummary,
} from '../logic/planner';
import { useApp } from '../state';
import { colors, fonts } from '../theme';
import { Bar, Body, Bold, Button, Card, Chip, Chips, Eyebrow, Field, H1, LinkButton, Muted, Row, Small, Stack, useToast } from '../ui/kit';

type Draft = { id?: string; title: string; time: string; dur: number; cat: CalCat; project?: string; days: string[] };

const dateLabel = (key: string, opts: Intl.DateTimeFormatOptions) => fromKey(key).toLocaleDateString(LOCALE[getLang()], opts);

// The personal week planner: plan every day with gym, food, work and projects, tick blocks off as you go.
export function Calendar() {
  const { S, update } = useApp();
  const toast = useToast();
  const P = planner(S);
  const [monday, setMonday] = useState(() => mondayOf());
  const keys = weekKeys(monday);
  const today = dayKey();
  const [day, setDay] = useState(() => (keys.includes(today) ? today : keys[0]));
  const [draft, setDraft] = useState<Draft | null>(null);
  const [projName, setProjName] = useState('');
  const items = itemsOn(P, day);
  const sum = weekSummary(P, keys);

  const save = (fn: (p: ReturnType<typeof planner>) => void) => update(d => { d.planner = d.planner || { items: [], projects: [] }; fn(d.planner); });
  const tpl = (k: Parameters<Parameters<typeof templateDay>[3]>[0]) => t(`cal.tpl.${k}` as Key);

  const moveWeek = (n: number) => {
    const m = addDays(monday, n * 7); setMonday(m);
    const ks = weekKeys(m); setDay(ks.includes(today) ? today : ks[0]); setDraft(null);
  };
  const fillDay = (k: string) => save(p => { if (!p.items.some(i => i.day === k)) p.items.push(...templateDay(S, p, k, tpl)); });
  const fillWeek = () => {
    const empty = keys.filter(k => k >= today && !P.items.some(i => i.day === k));
    if (!empty.length) { toast(t('cal.weekFull')); return; }
    save(p => empty.forEach(k => p.items.push(...templateDay(S, p, k, tpl))));
    toast(t('cal.weekFilled', { n: empty.length }));
  };
  const openNew = () => setDraft({ title: '', time: '09:00', dur: 60, cat: P.projects.length ? 'project' : 'work', project: P.projects[0]?.id, days: [day] });
  const openEdit = (i: CalItem) => setDraft({ id: i.id, title: i.title, time: i.time, dur: i.dur, cat: i.cat, project: i.project, days: [i.day] });
  const commit = () => {
    if (!draft) return;
    const time = validTime(draft.time);
    if (!time) { toast(t('cal.badTime')); return; }
    const proj = draft.cat === 'project' ? draft.project : undefined;
    const title = draft.title.trim() || (proj ? P.projects.find(p => p.id === proj)?.name : '') || t(`cal.cat.${draft.cat}` as Key);
    save(p => {
      if (draft.id) {
        const it = p.items.find(i => i.id === draft.id);
        if (it) Object.assign(it, { title, time, dur: draft.dur, cat: draft.cat, project: proj, day: draft.days[0] || it.day });
      } else {
        draft.days.forEach(k => p.items.push({ id: newId(), day: k, time, dur: draft.dur, title, cat: draft.cat, project: proj }));
      }
    });
    setDraft(null);
  };
  // Move a block to another position in the day; start times are re-chained so nothing overlaps.
  const moveTo = (id: string, to: number) => {
    const n = items.findIndex(i => i.id === id);
    if (n < 0 || to < 0 || to >= items.length || to === n) return;
    const times = reorderTimes(items, n, to);
    save(p => p.items.forEach(i => { if (times[i.id]) i.time = times[i.id]; }));
    setDraft(null);
  };
  const shift = (id: string, dir: -1 | 1) => moveTo(id, items.findIndex(i => i.id === id) + dir);
  // Free drag via the grip: the row follows the finger, on release it lands where it was dropped.
  const dragY = useRef(new Animated.Value(0)).current;
  const heights = useRef<Record<string, number>>({});
  const [dragId, setDragId] = useState<string | null>(null);
  const dropIndex = (n: number, dy: number) => {
    let to = n, rest = dy;
    while (rest > 0 && to < items.length - 1) { const h = heights.current[items[to + 1].id] || 56; if (rest < h / 2) break; rest -= h; to++; }
    while (rest < 0 && to > 0) { const h = heights.current[items[to - 1].id] || 56; if (-rest < h / 2) break; rest += h; to--; }
    return to;
  };
  const nudge = (min: number) => {
    if (!draft) return;
    const t0 = validTime(draft.time) || '09:00';
    const v = Math.min(Math.max(toMin(t0) + min, 0), 23 * 60 + 45);
    setDraft({ ...draft, time: `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}` });
  };
  const remove = (id: string) => { save(p => { p.items = p.items.filter(i => i.id !== id); }); setDraft(null); };
  const toggle = (id: string) => save(p => { const it = p.items.find(i => i.id === id); if (it) it.done = !it.done; });
  const clearDay = () => save(p => { p.items = p.items.filter(i => i.day !== day); });
  const addProject = () => {
    const name = projName.trim();
    if (!name || P.projects.length >= MAX_PROJECTS) return;
    save(p => { p.projects.push({ id: newId(), name, color: PROJECT_COLORS[p.projects.length % PROJECT_COLORS.length] }); });
    setProjName('');
  };
  const removeProject = (id: string) => save(p => {
    p.projects = p.projects.filter(x => x.id !== id);
    p.items.forEach(i => { if (i.project === id) { i.project = undefined; i.cat = 'work'; } });
  });
  const exportWeek = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([weekIcs(P, keys)], { type: 'text/calendar' }));
    a.download = `oddo-woche-${keys[0]}.ics`;
    document.body.appendChild(a); a.click(); a.remove();
    toast(t('cal.exported'));
  };

  const editor = draft ? (
    <Stack gap={12}>
      <Eyebrow>{t(draft.id ? 'cal.editTitle' : 'cal.newTitle')}</Eyebrow>
      <Field label={t('cal.what')} value={draft.title} onChangeText={v => setDraft({ ...draft, title: v })} placeholder={t('cal.whatPh')} />
      <Small>{t('cal.time')}</Small>
      <Row style={{ gap: 8 }}>
        <Button small variant="ghost" label="−15" onPress={() => nudge(-15)} />
        <Field value={draft.time} onChangeText={v => setDraft({ ...draft, time: v })} placeholder="09:00" keyboardType="numbers-and-punctuation" />
        <Button small variant="ghost" label="+15" onPress={() => nudge(15)} />
      </Row>
      <Small>{t('cal.dur')}</Small>
      <Chips>{DURS.map(m => <Chip key={m} label={m < 60 ? `${m} min` : `${fmt(m / 60, 1)} h`} on={draft.dur === m} onPress={() => setDraft({ ...draft, dur: m })} />)}</Chips>
      <Small>{t('cal.cat')}</Small>
      <Chips>{CATS.filter(c => c !== 'project' || P.projects.length).map(c => <Chip key={c} label={t(`cal.cat.${c}` as Key)} on={draft.cat === c} onPress={() => setDraft({ ...draft, cat: c, project: c === 'project' ? draft.project || P.projects[0]?.id : undefined })} />)}</Chips>
      {draft.cat === 'project' && P.projects.length ? (
        <>
          <Small>{t('cal.whichProject')}</Small>
          <Chips>{P.projects.map(p => <Chip key={p.id} label={p.name} on={draft.project === p.id} onPress={() => setDraft({ ...draft, project: p.id })} />)}</Chips>
        </>
      ) : null}
      <Small>{t(draft.id ? 'cal.day' : 'cal.days')}</Small>
      <Chips>{keys.map(k => <Chip key={k} label={weekday(fromKey(k).getDay())} on={draft.days.includes(k)}
        onPress={() => setDraft({ ...draft, days: draft.id ? [k] : draft.days.includes(k) ? draft.days.filter(x => x !== k) : [...draft.days, k] })} />)}</Chips>
      <Button label={t('save')} disabled={!draft.days.length} onPress={commit} />
      <Row style={{ justifyContent: 'space-between' }}>
        <LinkButton label={t('plan.cancel')} onPress={() => setDraft(null)} />
        {draft.id ? <LinkButton label={t('remove')} onPress={() => remove(draft.id!)} /> : null}
      </Row>
    </Stack>
  ) : null;

  const range = `${dateLabel(keys[0], { day: 'numeric', month: 'short' })} – ${dateLabel(keys[6], { day: 'numeric', month: 'short' })}`;

  return (
    <Stack gap={16} style={{ paddingTop: 6 }}>
      <H1>{t('cal.title')}</H1>

      <Row style={{ justifyContent: 'space-between' }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('cal.prev')} onPress={() => moveWeek(-1)} hitSlop={10}><Text style={{ color: colors.text, fontSize: 26 }}>‹</Text></Pressable>
        <Bold>{range}</Bold>
        <Pressable accessibilityRole="button" accessibilityLabel={t('cal.next')} onPress={() => moveWeek(1)} hitSlop={10}><Text style={{ color: colors.text, fontSize: 26 }}>›</Text></Pressable>
      </Row>

      <Row style={{ gap: 6 }}>
        {keys.map(k => {
          const list = P.items.filter(i => i.day === k), on = k === day;
          const done = list.length > 0 && list.every(i => i.done);
          return (
            <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => { setDay(k); setDraft(null); }}
              style={{ flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 14, borderWidth: 1, borderColor: k === today ? colors.accent : colors.line, backgroundColor: on ? colors.accent : colors.surface }}>
              <Text style={{ fontFamily: fonts.bold, fontSize: 11, color: on ? colors.ink : colors.muted }}>{weekday(fromKey(k).getDay())}</Text>
              <Text style={{ fontFamily: fonts.heavy, fontSize: 17, color: on ? colors.ink : colors.text }}>{fromKey(k).getDate()}</Text>
              <Text style={{ fontFamily: fonts.bold, fontSize: 10, color: on ? colors.ink : done ? colors.accent : colors.dim }}>{list.length ? (done ? '✓' : `${list.filter(i => i.done).length}/${list.length}`) : '·'}</Text>
            </Pressable>
          );
        })}
      </Row>

      <Card style={{ gap: 4 }}>
        <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
          <Eyebrow>{dateLabel(day, { weekday: 'long', day: 'numeric', month: 'long' })}</Eyebrow>
          {items.length ? <Small>{items.filter(i => i.done).length}/{items.length}</Small> : null}
        </Row>
        {items.length ? items.map((it, n) => draft?.id === it.id ? (
          <View key={it.id} style={{ paddingVertical: 10, borderTopWidth: n ? 1 : 0, borderColor: colors.line }}>{editor}</View>
        ) : (
          <Animated.View key={it.id} onLayout={e => { heights.current[it.id] = e.nativeEvent.layout.height; }}
            style={[{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: n ? 1 : 0, borderColor: colors.line },
              dragId === it.id && { transform: [{ translateY: dragY }], zIndex: 10, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.accent, borderRadius: 12, opacity: 0.95 }]}>
            <Grip label={t('cal.drag')}
              onStart={() => { dragY.setValue(0); setDragId(it.id); setDraft(null); }}
              onMove={dy => dragY.setValue(dy)}
              onEnd={dy => { setDragId(null); dragY.setValue(0); moveTo(it.id, dropIndex(n, dy)); }} />
            <View style={{ width: 4, alignSelf: 'stretch', borderRadius: 2, backgroundColor: colorOf(P, it) }} />
            <View style={{ gap: 2 }}>
              <IconBtn label={t('cal.up')} icon="▲" disabled={n === 0} onPress={() => shift(it.id, -1)} />
              <IconBtn label={t('cal.down')} icon="▼" disabled={n === items.length - 1} onPress={() => shift(it.id, 1)} />
            </View>
            <Pressable accessibilityRole="button" onPress={() => openEdit(it)} style={{ flex: 1 }}>
              <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.muted }}>{it.time} – {endTime(it.time, it.dur)}</Text>
              <Text style={{ fontFamily: fonts.semibold, fontSize: 16, color: it.done ? colors.dim : colors.text, textDecorationLine: it.done ? 'line-through' : 'none' }}>{it.title}</Text>
            </Pressable>
            <IconBtn label={t('cal.edit')} icon="✎" onPress={() => openEdit(it)} />
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: !!it.done }} aria-checked={!!it.done} onPress={() => toggle(it.id)} hitSlop={8}
              style={{ width: 28, height: 28, borderRadius: 8, borderWidth: 2, borderColor: it.done ? colors.accent : colors.dim, backgroundColor: it.done ? colors.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
              {it.done ? <Text style={{ color: colors.ink, fontFamily: fonts.heavy }}>✓</Text> : null}
            </Pressable>
          </Animated.View>
        )) : (
          <Stack gap={10}>
            <Muted>{t('cal.empty')}</Muted>
            <Button small label={t('cal.fillDay')} onPress={() => fillDay(day)} />
          </Stack>
        )}
        {draft && !draft.id ? <View style={{ paddingTop: 12, marginTop: 8, borderTopWidth: 1, borderColor: colors.line }}>{editor}</View> : null}
      </Card>

      <Row style={{ gap: 10 }}>
        <Button label={`+ ${t('cal.add')}`} disabled={!!draft && !draft.id} onPress={openNew} style={{ flex: 1 }} />
        <Button label={t('cal.fillWeek')} variant="ghost" onPress={fillWeek} style={{ flex: 1 }} />
      </Row>
      {items.length ? <LinkButton label={t('cal.clearDay')} onPress={clearDay} /> : null}

      <Card style={{ gap: 10 }}>
        <Eyebrow>{t('cal.weekEyebrow')}</Eyebrow>
        <Row style={{ justifyContent: 'space-between' }}><Body>{t('cal.doneBlocks')}</Body><Bold>{sum.done} / {sum.total}</Bold></Row>
        <Bar pct={sum.total ? (sum.done / sum.total) * 100 : 0} />
        <Row style={{ justifyContent: 'space-between' }}><Body>{t('cal.gymSessions')}</Body><Bold>{sum.gymDone} / {sum.gym}</Bold></Row>
        {sum.projects.map(p => (
          <Stack key={p.id} gap={6}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Row style={{ gap: 8 }}><View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: p.color }} /><Body>{p.name}</Body></Row>
              <Bold>{fmt(p.done, 1)} / {fmt(p.planned, 1)} h</Bold>
            </Row>
            <Bar thin pct={p.planned ? (p.done / p.planned) * 100 : 0} />
          </Stack>
        ))}
      </Card>

      <Card style={{ gap: 10 }}>
        <Eyebrow>{t('cal.projects')}</Eyebrow>
        <Muted>{t('cal.projectsSub')}</Muted>
        {P.projects.map(p => (
          <Row key={p.id} style={{ justifyContent: 'space-between' }}>
            <Row style={{ gap: 8 }}><View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: p.color }} /><Bold>{p.name}</Bold></Row>
            <LinkButton label={t('remove')} onPress={() => removeProject(p.id)} />
          </Row>
        ))}
        {P.projects.length < MAX_PROJECTS ? (
          <Row style={{ gap: 10, alignItems: 'flex-end' }}>
            <Field value={projName} onChangeText={setProjName} placeholder={t('cal.projectPh')} onSubmitEditing={addProject} />
            <Button small label={t('add')} disabled={!projName.trim()} onPress={addProject} />
          </Row>
        ) : null}
      </Card>

      {Platform.OS === 'web' && sum.total ? (
        <Card style={{ gap: 8 }}>
          <Bold>{t('cal.exportTitle')}</Bold>
          <Muted>{t('cal.exportSub')}</Muted>
          <Button small variant="ghost" label={t('cal.export')} onPress={exportWeek} />
        </Card>
      ) : null}
    </Stack>
  );
}

// Today's next blocks on the Today screen, so the plan is where the day starts.
export function CalendarCard({ onOpen }: { onOpen: () => void }) {
  const { S } = useApp();
  const P = planner(S);
  const n = new Date(), now = n.getHours() * 60 + n.getMinutes();
  const all = itemsOn(P, dayKey());
  const next = all.filter(i => !i.done && (() => { const [h, m] = i.time.split(':').map(Number); return h * 60 + m + i.dur > now; })()).slice(0, 3);
  return (
    <Pressable accessibilityRole="button" onPress={onOpen}>
      <Card style={{ gap: 8 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Eyebrow>{t('cal.todayEyebrow')}</Eyebrow>
          {all.length ? <Small>{all.filter(i => i.done).length}/{all.length}</Small> : null}
        </Row>
        {next.length ? next.map(i => (
          <Row key={i.id} style={{ gap: 10 }}>
            <View style={{ width: 4, height: 30, borderRadius: 2, backgroundColor: colorOf(P, i) }} />
            <Text style={{ fontFamily: fonts.bold, color: colors.muted, width: 48 }}>{i.time}</Text>
            <Text style={{ fontFamily: fonts.semibold, color: colors.text, flex: 1 }} numberOfLines={1}>{i.title}</Text>
          </Row>
        )) : <Muted>{t(all.length ? 'cal.todayDone' : 'cal.todayEmpty')}</Muted>}
        <Text style={{ color: colors.accent, fontFamily: fonts.bold }}>{t('cal.open')} →</Text>
      </Card>
    </Pressable>
  );
}

function IconBtn({ icon, label, onPress, disabled }: { icon: string; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} hitSlop={6}
      style={{ width: 30, height: 22, borderRadius: 7, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.25 : 1 }}>
      <Text style={{ color: colors.text, fontSize: 11 }}>{icon}</Text>
    </Pressable>
  );
}

// Drag handle: only the grip starts a drag, so scrolling the list stays normal.
function Grip({ label, onStart, onMove, onEnd }: { label: string; onStart: () => void; onMove: (dy: number) => void; onEnd: (dy: number) => void }) {
  const cb = useRef({ onStart, onMove, onEnd }); cb.current = { onStart, onMove, onEnd };
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => cb.current.onStart(),
    onPanResponderMove: (_, g) => cb.current.onMove(g.dy),
    onPanResponderRelease: (_, g) => cb.current.onEnd(g.dy),
    onPanResponderTerminate: (_, g) => cb.current.onEnd(g.dy),
  })).current;
  return (
    <View accessibilityLabel={label} {...pan.panHandlers} hitSlop={8}
      style={[{ width: 22, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' }, Platform.OS === 'web' ? ({ cursor: 'grab', touchAction: 'none', userSelect: 'none' } as object) : null]}>
      <Text style={{ color: colors.dim, fontSize: 18, lineHeight: 18 }}>⠿</Text>
    </View>
  );
}
