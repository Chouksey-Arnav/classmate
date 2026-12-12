// Motion primitives, in the language of the Classmate intro animations: things arrive with a short rise and fade on
// an ease-out curve, one after another, like strokes being drawn. Everything runs on the native driver, and all of
// it switches off when iOS "Reduce Motion" is on.
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

export const ease = Easing.bezier(0.22, 1, 0.36, 1); // ease-out-quint: fast in, soft landing
const STAGGER = 70;

let reduceMotion = false;
AccessibilityInfo.isReduceMotionEnabled()
  .then((v) => (reduceMotion = v))
  .catch(() => {});
AccessibilityInfo.addEventListener?.('reduceMotionChanged', (v) => (reduceMotion = v));

export function useReduceMotion() {
  const [v, setV] = useState(reduceMotion);
  useEffect(() => {
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', setV);
    return () => sub?.remove();
  }, []);
  return v;
}

/** Fades and rises into place. `i` staggers siblings so a diagram builds up step by step. */
export function Reveal({ i = 0, children, style, distance = 10, delay = 0 }: { i?: number; children: React.ReactNode; style?: StyleProp<ViewStyle>; distance?: number; delay?: number }) {
  const t = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  useEffect(() => {
    if (reduceMotion) return;
    const a = Animated.timing(t, { toValue: 1, duration: 420, delay: delay + Math.min(i, 12) * STAGGER, easing: ease, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, []);
  const translateY = t.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] });
  return <Animated.View style={[style, { opacity: t, transform: [{ translateY }] }]}>{children}</Animated.View>;
}

/** A Pressable that gives under the finger (scale 0.97) with a light haptic. */
export function PressableScale({ style, children, haptic = true, onPressIn, onPressOut, ...p }: PressableProps & { style?: StyleProp<ViewStyle>; haptic?: boolean; children: React.ReactNode }) {
  const s = useRef(new Animated.Value(1)).current;
  const to = (v: number) => Animated.spring(s, { toValue: v, useNativeDriver: true, speed: 40, bounciness: v === 1 ? 6 : 0 }).start();
  return (
    <Pressable
      {...p}
      onPressIn={(e) => {
        if (!p.disabled) {
          to(0.97);
          if (haptic) Haptics.selectionAsync().catch(() => {});
        }
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        to(1);
        onPressOut?.(e);
      }}
    >
      <Animated.View style={[style, { transform: [{ scale: s }] }, p.disabled && { opacity: 0.45 }]}>{children}</Animated.View>
    </Pressable>
  );
}
