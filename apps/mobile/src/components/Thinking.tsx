// Loading pattern borrowed from how the best AI products do it:
//  1. Instant acknowledgement (<100ms) — the orbit mark appears immediately.
//  2. Honest, context-aware status text with a shimmer ("Reading your page…"), not a generic spinner.
//  3. The moment the first token streams in, this disappears and text types out.
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '@/lib/theme';

const PHASES: Record<string, string[]> = {
  fast: ['Thinking'],
  smart: ['Thinking', 'Working it out', 'Checking my steps'],
  image: ['Reading your page', 'Finding the problem', 'Working it out'],
  deep: ['Reading the task', 'Planning your time', 'Prepping your materials', 'Double-checking'],
};

export function Thinking({ kind = 'smart' }: { kind?: keyof typeof PHASES }) {
  const spin = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const shimmer = useRef(new Animated.Value(0)).current;
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    const loops = [
      Animated.loop(Animated.timing(spin, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.cubic), useNativeDriver: true })),
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulse, { toValue: 1, duration: 700, easing: Easing.out(Easing.quad), useNativeDriver: true }),
          Animated.timing(pulse, { toValue: 0, duration: 700, easing: Easing.in(Easing.quad), useNativeDriver: true }),
        ]),
      ),
      Animated.loop(Animated.timing(shimmer, { toValue: 1, duration: 1600, easing: Easing.linear, useNativeDriver: true })),
    ];
    loops.forEach((l) => l.start());
    const phases = PHASES[kind];
    const t = phases.length > 1 ? setInterval(() => setPhase((p) => Math.min(p + 1, phases.length - 1)), kind === 'deep' ? 3500 : 2200) : undefined;
    return () => {
      loops.forEach((l) => l.stop());
      if (t) clearInterval(t);
    };
  }, [kind]);

  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const dotScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.25] });
  const sweep = shimmer.interpolate({ inputRange: [0, 1], outputRange: [-80, 220] });

  return (
    <View style={styles.row} accessibilityLabel="Classmate is thinking" accessibilityLiveRegion="polite">
      <View style={styles.mark}>
        <Animated.View style={[styles.arc, { transform: [{ rotate }] }]} />
        <Animated.View style={[styles.dot, { transform: [{ scale: dotScale }] }]} />
      </View>
      <View style={styles.textWrap}>
        <Text style={styles.text}>{PHASES[kind][phase]}…</Text>
        <Animated.View pointerEvents="none" style={[styles.sheen, { transform: [{ translateX: sweep }, { skewX: '-20deg' }] }]} />
      </View>
    </View>
  );
}

const S = 22;
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  mark: { width: S, height: S, alignItems: 'center', justifyContent: 'center' },
  arc: {
    position: 'absolute',
    width: S,
    height: S,
    borderRadius: S / 2,
    borderWidth: 2.5,
    borderColor: 'transparent',
    borderTopColor: colors.ember,
    borderRightColor: colors.ember,
  },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.ember },
  textWrap: { overflow: 'hidden' },
  text: { fontFamily: fonts.medium, fontSize: 15, color: colors.inkMuted },
  sheen: { position: 'absolute', top: 0, bottom: 0, width: 40, backgroundColor: 'rgba(250,250,247,0.75)' },
});
