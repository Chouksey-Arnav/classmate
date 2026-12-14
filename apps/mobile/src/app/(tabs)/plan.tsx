// Plan: schedule, reminders and focus timers, built for the laziest possible input.
// One field takes anything ("bio test fri 8am", "remind me at 9 to stop", "pomodoro 50/10", "timer 10 min").
// Every reminder and phase change is a local notification, so it works with the app closed.
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Chip, Eyebrow, Title } from '@/components/ui';
import { parseIntent } from '@/lib/intents';
import {
  addFromText,
  pausePomodoro,
  removeTask,
  resumePomodoro,
  startPomodoro,
  startTimer,
  stopPomodoro,
  stopTimer,
  toggleDone,
} from '@/lib/plan/actions';
import { mmss, phaseAt } from '@/lib/plan/pomodoro';
import { formatWhen } from '@/lib/plan/when';
import { actions, getState, useStore, type Task } from '@/lib/store';
import { colors, fonts, radius, space } from '@/lib/theme';

const PRESETS = [
  { label: '25 / 5', work: 25, rest: 5 },
  { label: '50 / 10', work: 50, rest: 10 },
  { label: '15 min sprint', work: 15, rest: 3 },
];

export default function Plan() {
  const tasks = useStore((s) => s.tasks);
  const pomodoro = useStore((s) => s.pomodoro);
  const timer = useStore((s) => s.timer);
  const signedIn = useStore((s) => !!s.account);
  const [text, setText] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  // Tick only while something is counting down.
  const ticking = (!!pomodoro && !pomodoro.pausedAt) || !!timer;
  useEffect(() => {
    if (!ticking) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [ticking]);
  useEffect(() => {
    actions.pruneTasks(Date.now());
  }, []);
  useEffect(() => {
    if (timer && timer.endsAt <= now) stopTimer();
  }, [timer, now]);

  const sections = useMemo(() => group(tasks, now), [tasks, now]);

  const submit = async () => {
    const t = text.trim();
    if (!t) return;
    setText('');
    Haptics.selectionAsync().catch(() => {});
    const intent = parseIntent(t);
    const reply =
      intent.kind === 'pomodoro' ? await startPomodoro(intent.config) : intent.kind === 'timer' ? await startTimer(intent.minutes) : await addFromText(t);
    setToast(reply);
    setTimeout(() => setToast(null), 4000);
  };

  return (
    <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
      <Eyebrow>Plan</Eyebrow>
      <Title>What’s on your plate?</Title>
      {!signedIn && (
        <Pressable onPress={() => router.push('/account')} accessibilityRole="button" style={styles.syncNudge}>
          <Text style={styles.syncNudgeText}>Use Classmate on your Mac? Sign in to see the same tasks and timer here.</Text>
          <Text style={styles.syncNudgeCta}>Sign in</Text>
        </Pressable>
      )}

      <TextInput
        value={text}
        onChangeText={setText}
        onSubmitEditing={submit}
        submitBehavior="blurAndSubmit"
        returnKeyType="done"
        placeholder="“bio test fri 8am” · “remind me at 9 to stop”"
        placeholderTextColor={colors.inkFaint}
        style={styles.input}
        accessibilityLabel="Add to your plan"
      />
      {toast && <Text style={styles.toast}>{toast}</Text>}

      <FocusCard pomodoro={pomodoro} timer={timer} now={now} />

      {sections.map(([label, items]) =>
        items.length ? (
          <View key={label} style={{ gap: space(2) }}>
            <Text style={[styles.section, label === 'Overdue' && { color: colors.danger }]}>{label}</Text>
            {items.map((t) => (
              <Row key={t.id} t={t} now={now} />
            ))}
          </View>
        ) : null,
      )}
      {!tasks.length && (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>
            Nothing yet. Type anything above, or tell Classmate in chat: “remind me at 9 to submit English”, “APUSH essay due Monday”. Auto mode plans can drop straight in here too.
          </Text>
        </View>
      )}
    </ScrollView>
  );
}

function FocusCard({ pomodoro, timer, now }: { pomodoro: ReturnType<typeof getState>['pomodoro']; timer: ReturnType<typeof getState>['timer']; now: number }) {
  if (pomodoro) {
    const ph = phaseAt(pomodoro, now);
    if (ph.phase === 'done') {
      return (
        <View style={[styles.focus, { backgroundColor: colors.ink }]}>
          <Text style={styles.focusLabel}>Session done</Text>
          <Text style={styles.focusBig}>🎉</Text>
          <View style={styles.focusRow}>
            <FocusBtn label="Another round" onPress={() => startPomodoro({ work: pomodoro.work, rest: pomodoro.rest, rounds: pomodoro.rounds })} />
            <FocusBtn label="Close" ghost onPress={stopPomodoro} />
          </View>
        </View>
      );
    }
    const working = ph.phase === 'work';
    return (
      <View style={[styles.focus, { backgroundColor: working ? colors.ink : colors.success }]} accessibilityLiveRegion="polite">
        <Text style={styles.focusLabel}>
          {working ? 'Focus' : 'Break'} · round {ph.round} of {pomodoro.rounds}
          {pomodoro.pausedAt ? ' · paused' : ''}
        </Text>
        <Text style={styles.focusBig}>{mmss(ph.remainingMs)}</Text>
        <View style={styles.focusRow}>
          {pomodoro.pausedAt ? <FocusBtn label="Resume" onPress={resumePomodoro} /> : <FocusBtn label="Pause" onPress={pausePomodoro} />}
          <FocusBtn label="Stop" ghost onPress={stopPomodoro} />
        </View>
      </View>
    );
  }
  if (timer) {
    return (
      <View style={[styles.focus, { backgroundColor: colors.ink }]}>
        <Text style={styles.focusLabel}>Timer · {timer.minutes} min</Text>
        <Text style={styles.focusBig}>{mmss(timer.endsAt - now)}</Text>
        <View style={styles.focusRow}>
          <FocusBtn label="Cancel" ghost onPress={stopTimer} />
        </View>
      </View>
    );
  }
  return (
    <View style={styles.focusIdle}>
      <Text style={styles.idleTitle}>Focus timer</Text>
      <Text style={styles.idleBody}>Pick one. I’ll ping you at every break, even with the app closed.</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
        {PRESETS.map((p) => (
          <Chip key={p.label} label={p.label} onPress={() => startPomodoro({ work: p.work, rest: p.rest, rounds: 4 })} />
        ))}
      </View>
    </View>
  );
}

const FocusBtn = ({ label, onPress, ghost }: { label: string; onPress: () => void; ghost?: boolean }) => (
  <Pressable onPress={onPress} style={({ pressed }) => [styles.fbtn, ghost && styles.fbtnGhost, pressed && { opacity: 0.7 }]} accessibilityRole="button">
    <Text style={[styles.fbtnText, ghost && { color: colors.paper }]}>{label}</Text>
  </Pressable>
);

function Row({ t, now }: { t: Task; now: number }) {
  return (
    <Pressable
      style={styles.row}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        toggleDone(t);
      }}
      onLongPress={() =>
        Alert.alert(`Delete “${t.title}”?`, undefined, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Delete', style: 'destructive', onPress: () => removeTask(t) },
        ])
      }
      accessibilityRole="checkbox"
      accessibilityState={{ checked: t.done }}
      accessibilityHint="Tap to mark done, long-press to delete"
    >
      <View style={[styles.check, t.done && styles.checkOn]}>{t.done && <Text style={styles.checkMark}>✓</Text>}</View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.rowTitle, t.done && styles.rowDone]}>{t.title}</Text>
        {!!t.at && (
          <Text style={styles.rowMeta}>
            {t.dayOnly ? formatWhen(t.at, new Date(now)).replace(/ \d+:\d+ [AP]M$/, '') : formatWhen(t.at, new Date(now))}
            {t.minutes ? ` · ${t.minutes} min` : ''}
            {t.source === 'auto' ? ' · from Auto' : ''}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

function group(tasks: Task[], now: number): [string, Task[]][] {
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);
  const sorted = [...tasks].sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity));
  const open = sorted.filter((t) => !t.done);
  return [
    ['Overdue', open.filter((t) => t.at && t.at < now - 60_000 && !t.dayOnly)],
    ['Today', open.filter((t) => t.at && (t.at >= now - 60_000 || t.dayOnly) && t.at <= endOfToday.getTime())],
    ['Coming up', open.filter((t) => t.at && t.at > endOfToday.getTime())],
    ['Anytime', open.filter((t) => !t.at)],
    ['Done', sorted.filter((t) => t.done)],
  ];
}

const styles = StyleSheet.create({
  syncNudge: { flexDirection: 'row', alignItems: 'center', gap: space(3), borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: space(3), backgroundColor: colors.surface },
  syncNudgeText: { flex: 1, fontFamily: fonts.regular, fontSize: 13, color: colors.inkMuted, lineHeight: 18 },
  syncNudgeCta: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ember },
  wrap: { padding: space(5), gap: space(3), paddingBottom: space(16) },
  input: {
    minHeight: 50,
    paddingHorizontal: space(4),
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.ink,
  },
  toast: { fontFamily: fonts.medium, fontSize: 14, color: colors.success },
  focus: { borderRadius: radius.lg, padding: space(5), gap: space(2), alignItems: 'center' },
  focusLabel: { fontFamily: fonts.medium, fontSize: 14, color: 'rgba(250,250,247,0.8)' },
  focusBig: { fontFamily: fonts.bold, fontSize: 56, color: colors.paper, letterSpacing: -1, fontVariant: ['tabular-nums'] },
  focusRow: { flexDirection: 'row', gap: space(3), marginTop: space(1) },
  fbtn: { backgroundColor: colors.paper, borderRadius: radius.pill, paddingHorizontal: 20, paddingVertical: 10 },
  fbtnGhost: { backgroundColor: 'transparent', borderWidth: 1, borderColor: 'rgba(250,250,247,0.4)' },
  fbtnText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.ink },
  focusIdle: { borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, padding: space(4), gap: space(2) },
  idleTitle: { fontFamily: fonts.semibold, fontSize: 16, color: colors.ink },
  idleBody: { fontFamily: fonts.regular, fontSize: 14, color: colors.inkMuted, lineHeight: 20 },
  section: { marginTop: space(3), fontFamily: fonts.semibold, fontSize: 13, color: colors.inkMuted, letterSpacing: 0.4, textTransform: 'uppercase' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3), backgroundColor: colors.surface, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, padding: space(3), minHeight: 56 },
  check: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: colors.inkFaint, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: colors.success, borderColor: colors.success },
  checkMark: { color: '#fff', fontSize: 13, fontFamily: fonts.bold },
  rowTitle: { fontFamily: fonts.medium, fontSize: 15, color: colors.ink },
  rowDone: { color: colors.inkFaint, textDecorationLine: 'line-through' },
  rowMeta: { fontFamily: fonts.regular, fontSize: 12, color: colors.inkMuted },
  empty: { borderRadius: radius.md, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.line, padding: space(5) },
  emptyText: { fontFamily: fonts.regular, fontSize: 14, color: colors.inkMuted, lineHeight: 20 },
});
