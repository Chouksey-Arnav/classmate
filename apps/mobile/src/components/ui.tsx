import { StyleSheet, Text, View, type PressableProps, type TextProps } from 'react-native';
import { colors, fonts, radius, shadow, space } from '@/lib/theme';
import { PressableScale } from './motion';

export function Title(p: TextProps) {
  return <Text {...p} style={[styles.title, p.style]} />;
}
export function Body(p: TextProps) {
  return <Text {...p} style={[styles.body, p.style]} />;
}
export function Eyebrow(p: TextProps) {
  return <Text {...p} style={[styles.eyebrow, p.style]} />;
}

export function Button({ label, variant = 'primary', ...p }: PressableProps & { label: string; variant?: 'primary' | 'ghost' }) {
  return (
    <PressableScale {...p} style={[styles.btn, variant === 'ghost' && styles.ghost]} accessibilityRole="button" accessibilityState={{ disabled: !!p.disabled }}>
      <Text style={[styles.btnText, variant === 'ghost' && { color: colors.ink }]}>{label}</Text>
    </PressableScale>
  );
}

export function Chip({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <PressableScale onPress={onPress} style={styles.chip} accessibilityRole="button">
      <Text style={styles.chipText}>{label}</Text>
    </PressableScale>
  );
}

export function Card({ children }: { children: React.ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

const styles = StyleSheet.create({
  title: { fontFamily: fonts.bold, fontSize: 30, lineHeight: 36, color: colors.ink, letterSpacing: -0.8 },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 23, color: colors.inkMuted },
  eyebrow: { fontFamily: 'Menlo', fontSize: 11, letterSpacing: 1.2, color: colors.ember, textTransform: 'uppercase' },
  btn: { backgroundColor: colors.ink, borderRadius: radius.pill, paddingVertical: 15, paddingHorizontal: space(5), alignItems: 'center', minHeight: 50, justifyContent: 'center', ...shadow.card },
  ghost: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, shadowOpacity: 0 },
  btnText: { fontFamily: fonts.semibold, fontSize: 16, color: colors.paper },
  chip: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 10, minHeight: 40, justifyContent: 'center' },
  chipText: { fontFamily: fonts.medium, fontSize: 14, color: colors.ink },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, padding: space(4), gap: space(2), ...shadow.card },
});
