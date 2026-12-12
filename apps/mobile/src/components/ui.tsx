import { Pressable, StyleSheet, Text, View, type PressableProps, type TextProps } from 'react-native';
import { colors, fonts, radius, space } from '@/lib/theme';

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
    <Pressable
      {...p}
      style={({ pressed }) => [styles.btn, variant === 'ghost' && styles.ghost, (pressed || p.disabled) && { opacity: 0.6 }]}
      accessibilityRole="button"
    >
      <Text style={[styles.btnText, variant === 'ghost' && { color: colors.ink }]}>{label}</Text>
    </Pressable>
  );
}

export function Chip({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.chip, pressed && { backgroundColor: colors.line }]}>
      <Text style={styles.chipText}>{label}</Text>
    </Pressable>
  );
}

export function Card({ children }: { children: React.ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

const styles = StyleSheet.create({
  title: { fontFamily: fonts.bold, fontSize: 28, color: colors.ink, letterSpacing: -0.5 },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 23, color: colors.inkMuted },
  eyebrow: { fontFamily: 'Courier', fontSize: 11, letterSpacing: 1, color: colors.ember, textTransform: 'uppercase' },
  btn: { backgroundColor: colors.ink, borderRadius: radius.pill, paddingVertical: 15, alignItems: 'center' },
  ghost: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.line },
  btnText: { fontFamily: fonts.semibold, fontSize: 16, color: colors.paper },
  chip: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 9 },
  chipText: { fontFamily: fonts.medium, fontSize: 14, color: colors.ink },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, padding: space(4), gap: space(2) },
});
