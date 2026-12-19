// The running timer, pinned above the tab bar on every screen (the Focus tab shows the big one instead).
// Tap it to open Focus; the button on the right pauses/resumes a Pomodoro or cancels a plain timer.
// It counts from timestamps (pomodoro.ts), so it is right after the app was closed, and it ticks only while running.
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from '@/components/Icon';
import { pausePomodoro, resumePomodoro, stopPomodoro, stopTimer } from '@/lib/plan/actions';
import { mmss, phaseAt } from '@/lib/plan/pomodoro';
import { useStore } from '@/lib/store';
import { colors, fonts, radius, shadow, space } from '@/lib/theme';

/** Now, refreshed every second while `active`. */
export function useNow(active: boolean): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

export function MiniTimer({ bottom }: { bottom: number }) {
  const pomodoro = useStore((s) => s.pomodoro);
  const timer = useStore((s) => s.timer);
  const now = useNow((!!pomodoro && !pomodoro.pausedAt) || !!timer);

  useEffect(() => {
    if (timer && timer.endsAt <= now) stopTimer();
  }, [timer, now]);

  if (!pomodoro && !timer) return null;

  let label: string;
  let time: string;
  let tone: string = colors.ink;
  let button: { icon: 'pause.fill' | 'play.fill' | 'xmark'; a11y: string; onPress: () => void };
  if (pomodoro) {
    const ph = phaseAt(pomodoro, now);
    if (ph.phase === 'done') {
      label = 'Session done';
      time = '🎉';
      button = { icon: 'xmark', a11y: 'Close timer', onPress: stopPomodoro };
    } else {
      const what = ph.phase === 'work' ? (pomodoro.label ? pomodoro.label : 'Focus') : 'Break';
      label = `${what} · ${ph.round}/${pomodoro.rounds}${pomodoro.pausedAt ? ' · paused' : ''}`;
      time = mmss(ph.remainingMs);
      if (ph.phase === 'rest') tone = colors.success;
      button = pomodoro.pausedAt
        ? { icon: 'play.fill', a11y: 'Resume', onPress: resumePomodoro }
        : { icon: 'pause.fill', a11y: 'Pause', onPress: pausePomodoro };
    }
  } else {
    label = `Timer · ${timer!.minutes} min`;
    time = mmss(timer!.endsAt - now);
    button = { icon: 'xmark', a11y: 'Cancel timer', onPress: stopTimer };
  }

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom }]}>
      <Pressable
        onPress={() => router.navigate('/focus')}
        style={({ pressed }) => [styles.bar, { backgroundColor: tone }, pressed && { opacity: 0.85 }]}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${time} left`}
        accessibilityHint="Opens the focus timer"
      >
        <View style={{ flex: 1 }}>
          <Text style={styles.label} numberOfLines={1}>
            {label}
          </Text>
        </View>
        <Text style={styles.time}>{time}</Text>
        <Pressable
          onPress={() => {
            Haptics.selectionAsync().catch(() => {});
            button.onPress();
          }}
          hitSlop={12}
          style={({ pressed }) => [styles.btn, pressed && { opacity: 0.6 }]}
          accessibilityRole="button"
          accessibilityLabel={button.a11y}
        >
          <Icon name={button.icon} size={14} color={colors.paper} />
        </Pressable>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: space(3), right: space(3) },
  bar: { flexDirection: 'row', alignItems: 'center', gap: space(3), borderRadius: radius.pill, paddingLeft: space(5), paddingRight: space(2), minHeight: 52, ...shadow.lift },
  label: { fontFamily: fonts.medium, fontSize: 14, color: 'rgba(250,250,247,0.85)' },
  time: { fontFamily: fonts.bold, fontSize: 18, color: colors.paper, fontVariant: ['tabular-nums'] },
  btn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(250,250,247,0.18)' },
});
