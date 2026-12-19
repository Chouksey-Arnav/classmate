// Focus: the Pomodoro timer (and a plain countdown). Phases are computed from timestamps (pomodoro.ts) and every
// phase change is a scheduled local notification, so it keeps time with the app closed or the phone locked.
// While it runs, the same clock is pinned above the tab bar on Tasks (MiniTimer).
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useNow } from '@/components/MiniTimer';
import { Chip, Eyebrow, Title } from '@/components/ui';
import { focusOn, pausePomodoro, resumePomodoro, startPomodoro, startTimer, stopPomodoro, stopTimer } from '@/lib/plan/actions';
import { mmss, parsePomodoro, parseTimer, phaseAt } from '@/lib/plan/pomodoro';
import { getState, useStore } from '@/lib/store';
import { colors, fonts, radius, space } from '@/lib/theme';

const PRESETS = [
  { label: '25 / 5', work: 25, rest: 5 },
  { label: '50 / 10', work: 50, rest: 10 },
  { label: '15 min sprint', work: 15, rest: 3 },
];
const TIMERS = [5, 10, 20];

export default function Focus() {
  const pomodoro = useStore((s) => s.pomodoro);
  const timer = useStore((s) => s.timer);
  const next = useStore((s) => s.tasks.filter((t) => !t.done).sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity))[0]);
  const now = useNow((!!pomodoro && !pomodoro.pausedAt) || !!timer);
  const [custom, setCustom] = useState('');
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    if (timer && timer.endsAt <= now) stopTimer();
  }, [timer, now]);

  const go = async (p: Promise<string>) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setNote(await p);
  };

  const submitCustom = () => {
    const t = custom.trim();
    if (!t) return;
    // "50/10", "45", "45 min 3 rounds", "timer 10": read as a Pomodoro unless it says timer.
    const minutes = parseTimer(t);
    const pomo = parsePomodoro(/pomodoro|focus/i.test(t) ? t : `pomodoro ${t}`);
    setCustom('');
    if (minutes) void go(startTimer(minutes));
    else if (pomo) void go(startPomodoro(pomo));
    else setNote('Try “50/10”, “45 min 3 rounds” or “timer 10 min”.');
  };

  return (
    <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      <Eyebrow>Focus</Eyebrow>
      <Title>{pomodoro || timer ? 'Heads down.' : 'Start a focus session'}</Title>

      <Clock pomodoro={pomodoro} timer={timer} now={now} />
      {note && !pomodoro && !timer && <Text style={styles.note}>{note}</Text>}

      {!pomodoro && !timer && (
        <>
          {next && (
            <Pressable onPress={() => void go(focusOn(next))} style={styles.next} accessibilityRole="button" accessibilityLabel={`Focus on ${next.title} for 25 minutes`}>
              <Text style={styles.nextLabel}>Next on your list</Text>
              <Text style={styles.nextTitle} numberOfLines={2}>
                {next.title}
              </Text>
              <Text style={styles.nextCta}>Focus on it · 25 min ▶</Text>
            </Pressable>
          )}

          <Text style={styles.section}>Pomodoro</Text>
          <View style={styles.chips}>
            {PRESETS.map((p) => (
              <Chip key={p.label} label={p.label} onPress={() => void go(startPomodoro({ work: p.work, rest: p.rest, rounds: 4 }))} />
            ))}
          </View>

          <Text style={styles.section}>Just a timer</Text>
          <View style={styles.chips}>
            {TIMERS.map((m) => (
              <Chip key={m} label={`${m} min`} onPress={() => void go(startTimer(m))} />
            ))}
          </View>

          <TextInput
            value={custom}
            onChangeText={setCustom}
            onSubmitEditing={submitCustom}
            returnKeyType="go"
            placeholder="Your own: “45/10”, “30 min 3 rounds”, “timer 15”"
            placeholderTextColor={colors.inkFaint}
            style={styles.input}
            accessibilityLabel="Start your own timer"
          />
          <Text style={styles.help}>I’ll notify you at every break and when the session ends, even with the app closed. Four rounds, no break after the last one.</Text>
        </>
      )}

      {(pomodoro || timer) && (
        <Pressable onPress={() => router.navigate('/')} style={styles.back} accessibilityRole="button">
          <Text style={styles.backText}>See your tasks · the timer stays at the bottom</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

function Clock({ pomodoro, timer, now }: { pomodoro: ReturnType<typeof getState>['pomodoro']; timer: ReturnType<typeof getState>['timer']; now: number }) {
  if (pomodoro) {
    const ph = phaseAt(pomodoro, now);
    if (ph.phase === 'done') {
      return (
        <View style={[styles.focus, { backgroundColor: colors.ink }]}>
          <Text style={styles.focusLabel}>Session done{pomodoro.label ? ` · ${pomodoro.label}` : ''}</Text>
          <Text style={styles.focusBig}>🎉</Text>
          <View style={styles.focusRow}>
            <Btn label="Another round" onPress={() => void startPomodoro({ work: pomodoro.work, rest: pomodoro.rest, rounds: pomodoro.rounds, label: pomodoro.label })} />
            <Btn label="Close" ghost onPress={stopPomodoro} />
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
        {!!pomodoro.label && working && (
          <Text style={styles.focusTask} numberOfLines={2}>
            {pomodoro.label}
          </Text>
        )}
        <Text style={styles.focusBig} accessibilityLabel={`${Math.ceil(ph.remainingMs / 60_000)} minutes left`}>
          {mmss(ph.remainingMs)}
        </Text>
        <View style={styles.focusRow}>
          {pomodoro.pausedAt ? <Btn label="Resume" onPress={resumePomodoro} /> : <Btn label="Pause" onPress={pausePomodoro} />}
          <Btn label="Stop" ghost onPress={stopPomodoro} />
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
          <Btn label="Cancel" ghost onPress={stopTimer} />
        </View>
      </View>
    );
  }
  return null;
}

const Btn = ({ label, onPress, ghost }: { label: string; onPress: () => void; ghost?: boolean }) => (
  <Pressable
    onPress={() => {
      Haptics.selectionAsync().catch(() => {});
      onPress();
    }}
    style={({ pressed }) => [styles.fbtn, ghost && styles.fbtnGhost, pressed && { opacity: 0.7 }]}
    accessibilityRole="button"
  >
    <Text style={[styles.fbtnText, ghost && { color: colors.paper }]}>{label}</Text>
  </Pressable>
);

const styles = StyleSheet.create({
  wrap: { padding: space(5), gap: space(3), paddingBottom: space(16) },
  note: { fontFamily: fonts.medium, fontSize: 14, color: colors.success },
  section: { marginTop: space(3), fontFamily: fonts.semibold, fontSize: 13, color: colors.inkMuted, letterSpacing: 0.4, textTransform: 'uppercase' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  input: { minHeight: 50, marginTop: space(2), paddingHorizontal: space(4), borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, fontFamily: fonts.regular, fontSize: 16, color: colors.ink },
  help: { fontFamily: fonts.regular, fontSize: 13, color: colors.inkMuted, lineHeight: 19 },
  next: { borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, padding: space(4), gap: 4 },
  nextLabel: { fontFamily: fonts.medium, fontSize: 12, color: colors.inkMuted },
  nextTitle: { fontFamily: fonts.semibold, fontSize: 17, color: colors.ink },
  nextCta: { fontFamily: fonts.semibold, fontSize: 14, color: colors.ember, marginTop: 4 },
  focus: { borderRadius: radius.lg, padding: space(6), gap: space(2), alignItems: 'center' },
  focusLabel: { fontFamily: fonts.medium, fontSize: 14, color: 'rgba(250,250,247,0.8)' },
  focusTask: { fontFamily: fonts.semibold, fontSize: 17, color: colors.paper, textAlign: 'center' },
  focusBig: { fontFamily: fonts.bold, fontSize: 64, color: colors.paper, letterSpacing: -1, fontVariant: ['tabular-nums'] },
  focusRow: { flexDirection: 'row', gap: space(3), marginTop: space(1) },
  fbtn: { backgroundColor: colors.paper, borderRadius: radius.pill, paddingHorizontal: 22, paddingVertical: 12, minHeight: 44, justifyContent: 'center' },
  fbtnGhost: { backgroundColor: 'transparent', borderWidth: 1, borderColor: 'rgba(250,250,247,0.4)' },
  fbtnText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.ink },
  back: { alignItems: 'center', padding: space(3) },
  backText: { fontFamily: fonts.medium, fontSize: 14, color: colors.ember },
});
