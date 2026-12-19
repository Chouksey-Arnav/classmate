// Tasks: one field takes anything ("bio test fri 8am", "remind me at 9 to submit English"); a time in it becomes a
// local notification that fires with the app closed. Tap a task to tick it, ▶ to focus on it (a Pomodoro with the
// task's name), long-press for a reminder time or to delete it. Typing "pomodoro 50/10" or "timer 10 min" here starts
// the timer too, so nothing the student types is wasted.
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Icon } from '@/components/Icon';
import { Eyebrow, Title } from '@/components/ui';
import { addFromText, clearReminder, focusOn, remindTask, removeTask, startPomodoro, startTimer, toggleDone } from '@/lib/plan/actions';
import { parsePomodoro, parseTimer } from '@/lib/plan/pomodoro';
import { quickTimes } from '@/lib/plan/route';
import { formatWhen } from '@/lib/plan/when';
import { actions, useStore, type Task } from '@/lib/store';
import { colors, fonts, radius, space } from '@/lib/theme';

export default function Tasks() {
  const tasks = useStore((s) => s.tasks);
  const signedIn = useStore((s) => !!s.account);
  const [text, setText] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  // Re-sort Overdue/Today once a minute; the mini timer does its own ticking.
  const [minute, setMinute] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setMinute(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    actions.pruneTasks(Date.now());
  }, []);

  const sections = useMemo(() => group(tasks, minute), [tasks, minute]);
  const open = tasks.filter((t) => !t.done).length;

  const say = (line: string) => {
    setToast(line);
    setTimeout(() => setToast((cur) => (cur === line ? null : cur)), 4000);
  };

  const submit = async () => {
    const t = text.trim();
    if (!t) return;
    setText('');
    Haptics.selectionAsync().catch(() => {});
    const pomo = parsePomodoro(t);
    if (pomo) {
      say(await startPomodoro(pomo));
      return;
    }
    const minutes = parseTimer(t);
    if (minutes) {
      say(await startTimer(minutes));
      return;
    }
    say(await addFromText(t));
  };

  const more = (t: Task) => {
    const times = quickTimes(new Date());
    Alert.alert(t.title, t.at ? `Reminder: ${formatWhen(t.at, new Date())}` : 'No reminder yet.', [
      ...times.map((q) => ({ text: q.label, onPress: async () => say(await remindTask(t, q.at)) })),
      ...(t.at ? [{ text: 'No reminder', onPress: () => void clearReminder(t) }] : []),
      { text: 'Delete', style: 'destructive' as const, onPress: () => void removeTask(t) },
      { text: 'Cancel', style: 'cancel' as const },
    ]);
  };

  return (
    <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      <Eyebrow>Tasks</Eyebrow>
      <Title>{open ? `${open} to do` : 'What’s on your plate?'}</Title>

      <TextInput
        value={text}
        onChangeText={setText}
        onSubmitEditing={submit}
        submitBehavior="submit"
        returnKeyType="done"
        placeholder="“bio test fri 8am” · “essay due Monday”"
        placeholderTextColor={colors.inkFaint}
        style={styles.input}
        accessibilityLabel="Add a task"
        accessibilityHint="Add a time, like at 7 or Friday 8am, and Classmate reminds you"
      />
      {toast && (
        <Text style={styles.toast} accessibilityLiveRegion="polite">
          {toast}
        </Text>
      )}

      {sections.map(([label, items]) =>
        items.length ? (
          <View key={label} style={{ gap: space(2) }}>
            <Text style={[styles.section, label === 'Overdue' && { color: colors.danger }]}>{label}</Text>
            {items.map((t) => (
              <Row
                key={t.id}
                t={t}
                now={minute}
                onMore={() => more(t)}
                onFocus={async () => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  await focusOn(t);
                  router.navigate('/focus');
                }}
              />
            ))}
          </View>
        ) : null,
      )}

      {!tasks.length && (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>
            Nothing yet. Type a task above. Put a time in it (“at 7”, “fri 8am”, “in 20 min”) and Classmate reminds you, even with the app closed.
          </Text>
        </View>
      )}

      {!signedIn && (
        <Pressable onPress={() => router.push('/account')} accessibilityRole="button" style={styles.syncNudge}>
          <Text style={styles.syncNudgeText}>Use Classmate on a Mac or PC? Sign in to see the same tasks and timer here. Optional.</Text>
          <Text style={styles.syncNudgeCta}>Sign in</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

function Row({ t, now, onMore, onFocus }: { t: Task; now: number; onMore: () => void; onFocus: () => void }) {
  return (
    <Pressable
      style={styles.row}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        toggleDone(t);
      }}
      onLongPress={onMore}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: t.done }}
      accessibilityLabel={t.title}
      accessibilityHint="Tap to mark done. Long-press for a reminder or to delete."
      accessibilityActions={[{ name: 'longpress', label: 'Reminder or delete' }]}
      onAccessibilityAction={(e) => e.nativeEvent.actionName === 'longpress' && onMore()}
    >
      <View style={[styles.check, t.done && styles.checkOn]}>{t.done && <Text style={styles.checkMark}>✓</Text>}</View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.rowTitle, t.done && styles.rowDone]}>{t.title}</Text>
        {!!t.at && (
          <Text style={styles.rowMeta}>
            {t.dayOnly ? formatWhen(t.at, new Date(now)).replace(/ \d+:\d+ [AP]M$/, '') : formatWhen(t.at, new Date(now))}
            {t.minutes ? ` · ${t.minutes} min` : ''}
            {t.notifId ? ' · 🔔' : ''}
          </Text>
        )}
      </View>
      {!t.done && (
        <Pressable onPress={onFocus} hitSlop={8} style={({ pressed }) => [styles.play, pressed && { opacity: 0.6 }]} accessibilityRole="button" accessibilityLabel={`Focus on ${t.title}`}>
          <Icon name="play.fill" size={13} color={colors.ember} />
        </Pressable>
      )}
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
  // Bottom room for the pinned timer bar, so the last task never hides under it.
  wrap: { padding: space(5), gap: space(3), paddingBottom: space(28) },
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
  section: { marginTop: space(3), fontFamily: fonts.semibold, fontSize: 13, color: colors.inkMuted, letterSpacing: 0.4, textTransform: 'uppercase' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3), backgroundColor: colors.surface, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, padding: space(3), minHeight: 56 },
  check: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: colors.inkFaint, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: colors.success, borderColor: colors.success },
  checkMark: { color: '#fff', fontSize: 13, fontFamily: fonts.bold },
  rowTitle: { fontFamily: fonts.medium, fontSize: 15, color: colors.ink },
  rowDone: { color: colors.inkFaint, textDecorationLine: 'line-through' },
  rowMeta: { fontFamily: fonts.regular, fontSize: 12, color: colors.inkMuted },
  play: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.emberSoft },
  empty: { borderRadius: radius.md, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.line, padding: space(5) },
  emptyText: { fontFamily: fonts.regular, fontSize: 14, color: colors.inkMuted, lineHeight: 20 },
  syncNudge: { marginTop: space(4), flexDirection: 'row', alignItems: 'center', gap: space(3), borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: space(3), backgroundColor: colors.surface },
  syncNudgeText: { flex: 1, fontFamily: fonts.regular, fontSize: 13, color: colors.inkMuted, lineHeight: 18 },
  syncNudgeCta: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ember },
});
