import { useFonts } from 'expo-font';
import * as StoreReview from 'expo-store-review';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollViewInstance, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { fontFiles } from './src/fontFiles';
import { detectLang, Key, setLang, t } from './src/i18n';
import { dayKey, dayScore, streak, streakInfo } from './src/logic/day';
import { exampleState } from './src/logic/example';
import { AppState, CardioType, emptyState } from './src/logic/types';
import { Logo, Onboarding } from './src/screens/Onboarding';
import { Activity } from './src/screens/Activity';
import { Community } from './src/screens/Community';
import { Me } from './src/screens/Me';
import { Calendar } from './src/screens/Calendar';
import { Today } from './src/screens/Today';
import { Reels } from './src/screens/Reels';
import { ReelSheet } from './src/sheets/Reel';
import { LiveRecord } from './src/sheets/LiveRecord';
import { Icon } from './src/ui/icons';
import { CrashGuard } from './src/ui/Crash';
import { SettingsPage, SettingsSheet } from './src/sheets/Settings';
import { ChatSheet, CoachSheet, useCoachSync } from './src/sheets/Coach';
import { BusinessSheet, useStartCode, useStudioSync } from './src/sheets/Studio';
import { TourSheet } from './src/sheets/Tour';
import { WelcomeSheet } from './src/sheets/Welcome';
import { remindersSupported, syncNudges } from './src/reminders';
import { EarnSheet } from './src/sheets/Earn';
import { CoachPlanSheet } from './src/sheets/CoachPlan';
import { IdeaSheet } from './src/sheets/Idea';
import { FastSheet } from './src/sheets/Fast';
import { RecipesSheet } from './src/sheets/Recipes';
import { BizHome } from './src/screens/BizHome';
import { StudioDemo } from './src/screens/StudioDemo';
import { studioDemoMode } from './src/studioDemo';
import { CardioSheet } from './src/sheets/Cardio';
import { WatchSheet } from './src/sheets/Watch';
import { ForecastSheet } from './src/sheets/Forecast';
import { CreatorSheet } from './src/sheets/Creator';
import { AccountSheet } from './src/sheets/Account';
import { SignupGate } from './src/screens/SignupGate';
import { finishOAuth, savedLocally } from './src/account';
import { restore } from './src/cloud';
import { ProSheet } from './src/sheets/Pro';
import { WeightSheet } from './src/sheets/Weight';
import { BoardsSheet } from './src/sheets/Boards';
import { MonthsSheet, TrophiesSheet } from './src/sheets/Months';
import { YearSheet } from './src/sheets/Year';
import { StatsSheet } from './src/sheets/Stats';
import { ChatSheet as DmSheet, MessagesSheet, ProfileSheet, SocialSettingsSheet } from './src/sheets/Social';
import { UserPosts } from './src/screens/Community';
import { useAutoShare } from './src/social';
import { usePushTaps } from './src/push';
import { LevelSheet, LevelUpSheet } from './src/sheets/Level';
import { levelInfo } from './src/logic/level';
import { BodySheet } from './src/sheets/Body';
import { RewardSheet } from './src/sheets/Reward';
import { useWeekOver, WeekOverSheet } from './src/sheets/WeekOver';
import { FoodMode, FoodPick, FoodSheet } from './src/sheets/Food';
import { TrainSheet } from './src/sheets/Train';
import { loadState, StateProvider, useApp } from './src/state';
import { colors, fonts } from './src/theme';
import { Row, Screen, Sheet, ToastHost, ToastProvider, useToast } from './src/ui/kit';

type Tab = 'today' | 'move' | 'reels' | 'community' | 'me';
const TABS: Tab[] = ['today', 'move', 'reels', 'community', 'me'];
// Raise to show the tour again to everyone after it changes.
const TOUR = 2;
// Streaks of perfect days at which the day card offers itself for sharing.
const SHARE_AT = [1, 3, 7, 14, 30, 60, 100, 365];

export default function App() {
  const [fontsLoaded, fontError] = useFonts(fontFiles);
  // A font that fails to load, or takes longer than 2.5 s on a slow connection, falls back to the system
  // font instead of blocking the app; the real font swaps in once it arrives.
  const [fontWait, setFontWait] = useState(true);
  useEffect(() => { const id = setTimeout(() => setFontWait(false), 2500); return () => clearTimeout(id); }, []);
  const loaded = fontsLoaded || !!fontError || !fontWait;
  const [initial, setInitial] = useState<AppState | null>(null);
  // Web: keep the app openable without a connection once it was loaded (not on the local dev server).
  useEffect(() => {
    if (Platform.OS !== 'web' || !('serviceWorker' in navigator) || ['localhost', '127.0.0.1'].includes(location.hostname)) return;
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }, []);
  // Web: ask the browser not to clear ODDO's storage when space runs low (Safari, Chrome).
  useEffect(() => {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined') navigator.storage?.persist?.().catch(() => {});
  }, []);
  useEffect(() => {
    loadState().then(s => { setLang(s.lang ?? detectLang()); setInitial(s); });
  }, []);
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        {loaded && initial ? (
          <CrashGuard>
            <ToastProvider>
              <StateProvider initial={initial}>
                <Root />
              </StateProvider>
            </ToastProvider>
          </CrashGuard>
        ) : (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={colors.accent} /></View>
        )}
      </View>
    </SafeAreaProvider>
  );
}

function Root() {
  const { S, replace } = useApp();
  const [login, setLogin] = useState(false);
  const [ownPlan, setOwnPlan] = useState(false);
  const ready = S.profile && S.plan && S.onboarded;
  const restored = (s: AppState) => { setLang(s.lang ?? detectLang()); replace({ ...emptyState, ...s }); };
  // Signed in once (Google, Apple or email code) means signed in for good: on the start screen, finish a Google/Apple
  // return that began in "I already have an account", and bring back the account's data when this browser lost it.
  useEffect(() => {
    if (ready || S.example || studioDemoMode()) return;
    let live = true;
    finishOAuth().then(async r => {
      if (!live) return;
      if (r?.kind === 'restored') { if (r.state) restored(r.state); return; }
      if (await savedLocally()) { const s = await restore(); if (live && s?.profile) restored(s); }
    }).catch(() => {});
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // A gym owner's preview (/app/?demo=studio) with sample data, whatever this device has stored.
  if (studioDemoMode() === 'studio') return <StudioDemo />;
  // Back from the sign-up screen to the start screen. Only offered while nothing is logged yet, so nothing can get lost.
  const fresh = !Object.keys(S.log || {}).length;
  const back = fresh ? () => { setOwnPlan(false); replace({ ...emptyState, lang: S.lang }); } : undefined;
  if (!ready && S.biz && !ownPlan) return (
    <SignupGate onRestored={restored} onBack={back}>
      <View style={{ flex: 1 }}>
        <BizHome onOwnPlan={() => setOwnPlan(true)} />
        <ToastHost />
      </View>
    </SignupGate>
  );
  if (!ready) return (
    <View style={{ flex: 1 }}>
      <Onboarding onExample={() => replace(exampleState())} onLogin={() => setLogin(true)} start={ownPlan ? 'intake' : undefined} />
      {login ? <AccountSheet mode="login" onClose={() => setLogin(false)} onRestored={s => { setLang(s.lang ?? detectLang()); replace({ ...emptyState, ...s }); }} /> : null}
      <ToastHost />
    </View>
  );
  // The example plan needs no account; everything real does (Onur, 2026-12-09).
  return S.example ? <Main /> : <SignupGate onRestored={restored} onBack={back}><Main /></SignupGate>;
}

function Main() {
  const { S, replace, update } = useApp();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>('today');
  const scroll = useRef<ScrollViewInstance>(null);
  const [sheet, setSheet] = useState<string | null>(null);
  const [studioTick, setStudioTick] = useState(0);
  // 'studio-changed' is not a sheet: it tells Today to reload the studio card after joining or leaving.
  const open = (name: string) => (name === 'studio-changed' ? setStudioTick(n => n + 1) : name === 'tab:reels' ? go('reels') : setSheet(name));
  const close = () => setSheet(null);
  const coachSync = useCoachSync();
  useStudioSync(() => setStudioTick(n => n + 1));
  useStartCode(() => setStudioTick(n => n + 1), coachSync);
  // The short tour runs once, right after the plan.
  // No tour of the tabs: "Jetzt dran" on Today explains itself. On the phone, one question remains: when to be reminded.
  // First the welcome screen (what ODDO does + body details), once; the reminder question follows it.
  const afterWelcome = () => {
    if (S.example || (S.tour ?? 0) >= TOUR) return setSheet(null);
    if (remindersSupported && S.reminder == null) setSheet('tour'); else { update(d => { d.tour = TOUR; }); setSheet(null); }
  };
  useEffect(() => {
    if (S.example) return;
    if (!S.guided) { setSheet('welcome'); return; }
    afterWelcome();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Perfect-day streaks worth sharing: the day card opens once for each, when no other sheet is open.
  const perfect = !S.example && dayScore(S, dayKey()).perfect, run = perfect ? streak(S) : 0;
  useEffect(() => {
    if (!run || sheet || !SHARE_AT.includes(run) || (S.shareAsked || []).includes(run)) return;
    update(d => { d.shareAsked = [...(d.shareAsked || []), run]; });
    setSheet('reward');
  }, [run, sheet]); // eslint-disable-line react-hooks/exhaustive-deps
  // A new level gets its own moment, once, when no other sheet is open. Day 1 starts at level 1.
  const level = S.plan && !S.example ? levelInfo(S).n : 0;
  useEffect(() => {
    if (!level || sheet) return;
    if (S.levelSeen == null) { update(d => { d.levelSeen = 1; }); if (level <= 1) return; }
    if (level <= (S.levelSeen ?? 1)) return;
    update(d => { d.levelSeen = level; });
    setSheet('levelup');
  }, [level, sheet]); // eslint-disable-line react-hooks/exhaustive-deps
  // Streak saver and come-back nudges follow the day's state (phone only); debounced so ticking items does not reschedule each time.
  const streakNow = S.plan && !S.example ? streakInfo(S).n : 0;
  useEffect(() => {
    if (!S.plan || S.example) return;
    const id = setTimeout(() => { syncNudges({ streak: streakNow, perfect, level, hour: S.reminder ?? 18, off: S.reminder === null }).catch(() => {}); }, 3000);
    return () => clearTimeout(id);
  }, [streakNow, perfect, level, S.reminder]); // eslint-disable-line react-hooks/exhaustive-deps
  // After a week of perfect days, people are happiest with the app: ask once for a store rating, after they closed their day card.
  // The store decides whether it actually shows the dialog.
  const askReview = () => {
    if (Platform.OS === 'web' || S.reviewAsked || run < 7) return;
    update(d => { d.reviewAsked = true; });
    StoreReview.isAvailableAsync().then(ok => (ok ? StoreReview.requestReview() : undefined)).catch(() => {});
  };
  // Once the free Pro week is over: what it brought, and the choice to keep Pro.
  useWeekOver(() => setSheet(s => s ?? 'weekover'));
  // Workouts, runs and medals go to friends by themselves (can be switched off in the feed).
  useAutoShare();
  const go = (next: Tab) => { setTab(next); scroll.current?.scrollTo({ y: 0, animated: false }); };
  // A tapped push (respect, comment, follower, message) opens the community, messages straight away.
  usePushTaps(kind => { go('community'); if (kind === 'dm') setSheet('dm'); });
  return (
    <View style={{ flex: 1 }}>
      <Screen scrollRef={scroll}>
        <Row style={{ justifyContent: 'space-between', paddingVertical: 10 }}>
          <Logo />
          <Row style={{ gap: 8 }}>
          {S.biz ? (
            <Pressable accessibilityRole="button" testID="biz-open" onPress={() => open('business')} hitSlop={8}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 7, paddingHorizontal: 12, borderRadius: 999, backgroundColor: colors.accent }}>
              <Icon name={S.biz} size={16} color={colors.ink} />
              <Text style={{ fontFamily: fonts.bold, fontSize: 13, color: colors.ink }}>{t('biz.short')}</Text>
            </Pressable>
          ) : null}
          <Pressable accessibilityRole="button" accessibilityLabel={t('set.title')} onPress={() => open('settings')} hitSlop={8}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 7, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: colors.line }}>
            <Icon name="settings" size={18} color={colors.text} />
            <Text style={{ fontFamily: fonts.bold, fontSize: 13, color: colors.text }}>{t('set.short')}</Text>
          </Pressable>
          </Row>
        </Row>
        {S.example ? (
          <Row style={{ backgroundColor: colors.warn, borderRadius: 12, padding: 10, paddingHorizontal: 14, justifyContent: 'space-between', marginBottom: 8 }}>
            <Text style={{ fontFamily: fonts.bold, color: colors.ink, fontSize: 13 }}>{t('example.banner', { name: S.profile!.name })}</Text>
            <Pressable onPress={() => replace(emptyState)} style={{ backgroundColor: colors.ink, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 12 }}>
              <Text style={{ color: colors.warn, fontFamily: fonts.heavy, fontSize: 12 }}>{t('example.own')}</Text>
            </Pressable>
          </Row>
        ) : null}
        {tab === 'today' ? <Today onOpen={open} studioTick={studioTick} /> : tab === 'move' ? <Activity onOpen={open} /> : tab === 'reels' ? <Reels onOpen={open} /> : tab === 'community' ? <Community onOpen={open} /> : <Me onOpen={open} />}
      </Screen>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: colors.bg, borderTopWidth: 1, borderTopColor: colors.line, paddingBottom: insets.bottom }}>
        <View style={{ flexDirection: 'row', maxWidth: 480, width: '100%', alignSelf: 'center' }}>
          {TABS.map(k => (
            <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: tab === k }} onPress={() => go(k)} style={{ flex: 1, alignItems: 'center', paddingTop: 10, paddingBottom: 10, gap: 4 }}>
              {k === 'reels' ? (
                <View style={{ backgroundColor: tab === k ? colors.accent : colors.surface2, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 2, borderWidth: 1, borderColor: colors.accent }}>
                  <Icon name="reels" size={22} color={tab === k ? colors.ink : colors.accent} />
                </View>
              ) : <Icon name={k} size={24} color={tab === k ? colors.accent : colors.dim} />}
              <Text numberOfLines={1} style={{ fontFamily: fonts.bold, fontSize: 12, color: tab === k || k === 'reels' ? colors.text : colors.dim }}>{t(`tab.${k}` as Key)}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      {sheet === 'train' ? <TrainSheet onClose={close} /> : null}
      {sheet?.startsWith('cardio') && !sheet.endsWith(':live') ? <CardioSheet onClose={close} initialType={(sheet.split(':')[1] || 'run') as CardioType} initialMin={Number(sheet.split(':')[2]) || undefined} onLive={type => setSheet(`cardio:${type}:live`)} onWatch={type => setSheet(`watch:${type}`)} /> : null}
      {sheet?.startsWith('cardio') && sheet.endsWith(':live') ? <LiveRecord onClose={close} onManual={(type, min) => setSheet(min ? `cardio:${type}:${min}` : `cardio:${type}`)} onWatch={type => setSheet(`watch:${type}`)} type={sheet.split(':')[1] === 'last' ? undefined : (sheet.split(':')[1] || 'run') as CardioType} /> : null}
      {sheet === 'forecast' ? <ForecastSheet onClose={close} onPro={() => setSheet('pro')} /> : null}
      {sheet?.startsWith('watch') ? <WatchSheet onClose={close} onPro={() => setSheet('pro')} type={(sheet.split(':')[1] || undefined) as CardioType | undefined} /> : null}
      {sheet === 'reward' ? <RewardSheet onClose={() => { close(); askReview(); }} /> : null}
      {sheet?.startsWith('settings') ? <SettingsSheet initial={sheet.split(':')[1] as SettingsPage | undefined} onClose={close} onOpen={open} /> : null}
      {sheet === 'pro' ? <ProSheet onClose={close} /> : null}
      {sheet === 'body' ? <BodySheet onClose={close} /> : null}
      {sheet === 'weekover' ? <WeekOverSheet onClose={close} onPro={() => setSheet('pro')} /> : null}
      {sheet === 'earn' ? <EarnSheet onClose={close} /> : null}
      {sheet === 'idea' ? <IdeaSheet onClose={close} /> : null}
      {sheet === 'fast' ? <FastSheet onClose={close} /> : null}
      {sheet === 'recipes' ? <RecipesSheet onClose={close} onPro={() => setSheet('pro')} /> : null}
      {sheet === 'cplan' ? <CoachPlanSheet onClose={close} /> : null}
      {sheet === 'welcome' ? <WelcomeSheet onClose={() => { update(d => { d.welcomed = true; d.guided = true; }); afterWelcome(); }} onBody={() => { update(d => { d.welcomed = true; d.guided = true; }); setSheet('body'); }} onPro={() => { update(d => { d.welcomed = true; d.guided = true; }); setSheet('pro'); }} /> : null}
      {sheet === 'tour' ? <TourSheet remindOnly onClose={() => { close(); update(d => { d.tour = TOUR; }); }}
        onBusiness={() => { update(d => { d.tour = TOUR; }); setSheet('business'); }}
        onJoined={k => { if (k === 'studio') setStudioTick(n => n + 1); else if (k === 'coach') coachSync(); }} /> : null}
      {sheet?.startsWith('business') ? <BusinessSheet initial={sheet === 'business' ? S.biz : undefined} onClose={() => { close(); setStudioTick(n => n + 1); }} /> : null}
      {sheet === 'coachchat' && S.coach ? <ChatSheet other={S.coach.id} title={S.coach.name} asCoach={false} onClose={close} /> : null}
      {sheet === 'weight' ? <WeightSheet onClose={close} /> : null}
      {sheet?.startsWith('boards') ? <BoardsSheet initial={sheet.split(':').slice(1).join(':') || undefined} onClose={close} onPro={() => setSheet('pro')} /> : null}
      {sheet === 'months' ? <MonthsSheet onClose={close} onTrophies={() => setSheet('trophies')} /> : null}
      {sheet === 'trophies' ? <TrophiesSheet onClose={close} onOpen={open} /> : null}
      {sheet === 'year' ? <YearSheet onClose={close} /> : null}
      {sheet === 'social' ? <SocialSettingsSheet onClose={close} /> : null}
      {sheet?.startsWith('profile:') ? <ProfileSheet key={sheet} user={sheet.slice(8)} onClose={close} onMessage={(id, name) => setSheet(`dm:${id}:${name}`)} renderPosts={u => <UserPosts user={u} onProfile={id => setSheet(`profile:${id}`)} />} /> : null}
      {sheet === 'stats' ? <StatsSheet onClose={close} onPro={() => setSheet('pro')} /> : null}
      {sheet === 'dm' ? <MessagesSheet onClose={close} onChat={(id, name) => setSheet(`dm:${id}:${name}`)} /> : null}
      {sheet?.startsWith('dm:') ? <DmSheet key={sheet} user={sheet.split(':')[1]} name={sheet.split(':').slice(2).join(':')} onClose={() => setSheet('dm')} /> : null}
      {sheet === 'level' ? <LevelSheet onClose={close} onRoutines={() => setSheet('settings:routines')} /> : null}
      {sheet === 'levelup' ? <LevelUpSheet onClose={close} /> : null}
      {sheet === 'weekly' ? <RewardSheet week onClose={close} /> : null}
      {sheet === 'cal' ? <Sheet visible title={t('tab.cal')} onClose={close}><Calendar /></Sheet> : null}
      {sheet === 'cplan' ? <CoachPlanSheet onClose={close} /> : null}
      {sheet?.startsWith('reel:') ? <ReelSheet id={sheet.slice(5)} onClose={close} onOpen={open} /> : null}
      {sheet === 'creator' ? <CreatorSheet onClose={close} onPro={() => setSheet('pro')} onEarn={() => setSheet('earn')} /> : null}
      {sheet === 'account' ? <AccountSheet mode="save" onClose={close} /> : null}
      {sheet === 'food' ? <FoodPick onClose={close} onPick={m => setSheet(`food:${m}`)} onRecipes={() => setSheet('recipes')} /> : null}
      {sheet?.startsWith('food:') ? <FoodSheet mode={(sheet.split(':')[1] || 'photo') as FoodMode} onClose={close} onPro={() => setSheet('pro')} /> : null}
      <ToastHost />
    </View>
  );
}
