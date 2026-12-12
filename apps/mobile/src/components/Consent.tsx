// The AI data-sharing disclosure (App Store guideline 5.1.2(i)): who gets what, before anything is sent.
// Shown in onboarding and in the /consent sheet. Keep it in step with apps/web/src/app/privacy/page.tsx.
import { StyleSheet, Text, View } from 'react-native';
import { privacyUrl, termsUrl, open } from '@/lib/links';
import { colors, fonts, radius, space } from '@/lib/theme';

const SENT = [
  'What you type or ask, and recent messages in that chat',
  'Photos you snap in Learn',
  'Your first name, the facts in Memory, and upcoming items in your Plan, so answers fit you',
];

export function ConsentCard() {
  return (
    <View style={styles.card} accessibilityRole="summary">
      <Text style={styles.title}>How Classmate answers</Text>
      <Text style={styles.body}>
        Replies are written by Google’s Gemini AI. To answer you, Classmate sends this to its server and on to Google:
      </Text>
      <View style={{ gap: 6 }}>
        {SENT.map((s) => (
          <View key={s} style={styles.row}>
            <View style={styles.dot} />
            <Text style={styles.item}>{s}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.body}>
        It’s used only to answer you. Classmate doesn’t keep your chats, never sells them, and never uses them for ads. Passwords and codes are blocked before
        anything leaves your phone. Your plan, timers, memory and links work without the AI.
      </Text>
      <Text style={styles.body}>
        Natural voice is off unless you turn it on; then reply text also goes to Fish Audio. With your own Gemini key (18+), messages go from your phone
        straight to Google instead.
      </Text>
      <Text style={styles.links}>
        <Text style={styles.link} onPress={() => open(privacyUrl())} accessibilityRole="link">
          Privacy Policy
        </Text>
        {'   ·   '}
        <Text style={styles.link} onPress={() => open(termsUrl())} accessibilityRole="link">
          Terms of Use
        </Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, padding: space(4), gap: space(3) },
  title: { fontFamily: fonts.semibold, fontSize: 16, color: colors.ink },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.inkMuted },
  row: { flexDirection: 'row', gap: space(2), alignItems: 'flex-start' },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.ember, marginTop: 7 },
  item: { flex: 1, fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: colors.ink },
  links: { fontFamily: fonts.regular, fontSize: 14, color: colors.inkMuted },
  link: { fontFamily: fonts.semibold, color: colors.ember, textDecorationLine: 'underline' },
});
