// Bring your own Gemini key: a walkthrough of Google AI Studio, then paste → verify → Keychain.
// With a key, the phone talks to Google directly (lib/ai/client.ts 'direct'): the key and the chats never
// pass through Classmate's servers, and it costs us nothing.
//
// Google's Gemini API terms require users to be 18+, so the flow is gated on that. Students under 18 stay on
// Classmate cloud. See docs/PRODUCT.md → launch blocker #1.
import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Body, Button, Card, Eyebrow, Title } from '@/components/ui';
import { validateGeminiKey } from '@/lib/ai/client';
import { secrets } from '@/lib/secrets';
import { actions, getState } from '@/lib/store';
import { colors, fonts, radius, space } from '@/lib/theme';

const AI_STUDIO_KEYS = 'https://aistudio.google.com/apikey';

const STEPS = [
  { title: 'Open Google AI Studio', body: 'Tap the button below. Sign in with a personal Google account. School accounts usually have AI Studio turned off.' },
  { title: 'Accept the terms', body: 'First time only: Google asks you to accept the Gemini API terms. You must be 18 or older.' },
  { title: 'Tap “Create API key”', body: 'If it asks for a project, pick the default one (or “Create project”). The free tier is enough for Classmate.' },
  { title: 'Copy the key', body: 'It starts with “AIza”. Tap the copy icon next to it, then come back here.' },
];

export default function KeySetup() {
  const { from } = useLocalSearchParams<{ from?: string }>();
  const [adult, setAdult] = useState(false);
  const [key, setKey] = useState('');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const paste = async () => {
    const clip = ((await Clipboard.getStringAsync().catch(() => '')) ?? '').trim();
    const found = clip.match(/AIza[0-9A-Za-z_-]{30,}/)?.[0];
    if (found) {
      setKey(found);
      setError(null);
    } else setError('No key on your clipboard. In AI Studio, tap the copy icon next to your key, then come back.');
  };

  const save = async () => {
    setChecking(true);
    setError(null);
    const r = await validateGeminiKey(key);
    setChecking(false);
    if (!r.ok) return setError(r.reason);
    await secrets.setGeminiKey(key);
    if (!getState().onboarded) actions.finishOnboarding('direct');
    else actions.setTransport('direct');
    actions.giveAiConsent(); // the disclosure above the button is the consent for this path
    if (from === 'onboarding') router.replace('/');
    else router.back();
  };

  return (
    <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
      <Eyebrow>Your own key · optional</Eyebrow>
      <Title>Use your own Gemini key</Title>
      <Body>
        For adults who already use Google AI Studio: connect your own key instead of Classmate cloud. It’s saved in this iPhone’s Keychain, goes straight to Google, and is never sent to Classmate.
      </Body>

      <Pressable style={styles.gate} onPress={() => setAdult((a) => !a)} accessibilityRole="checkbox" accessibilityState={{ checked: adult }}>
        <View style={[styles.box, adult && styles.boxOn]}>{adult && <Text style={styles.tick}>✓</Text>}</View>
        <Text style={styles.gateText}>I’m 18 or older. (Google requires it for API keys. Under 18? Keep using Classmate cloud. Everything works the same.)</Text>
      </Pressable>

      {adult && (
        <>
          {STEPS.map((s, i) => (
            <View key={s.title} style={styles.step}>
              <View style={styles.num}>
                <Text style={styles.numText}>{i + 1}</Text>
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.stepTitle}>{s.title}</Text>
                <Text style={styles.stepBody}>{s.body}</Text>
              </View>
            </View>
          ))}
          <Button label="Open Google AI Studio ↗" onPress={() => Linking.openURL(AI_STUDIO_KEYS)} />

          <Card>
            <Text style={styles.stepTitle}>5. Paste it here</Text>
            <View style={{ flexDirection: 'row', gap: space(2) }}>
              <TextInput
                value={key}
                onChangeText={(t) => {
                  setKey(t.trim());
                  setError(null);
                }}
                placeholder="AIza…"
                placeholderTextColor={colors.inkFaint}
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry
                style={styles.input}
                accessibilityLabel="Gemini API key"
              />
              <Pressable onPress={paste} style={styles.pasteBtn} accessibilityRole="button">
                <Text style={styles.pasteText}>Paste</Text>
              </Pressable>
            </View>
            {error && <Body style={{ color: colors.danger }}>{error}</Body>}
            <Body style={styles.fine}>
              With your key, what you ask, photos you snap, your first name, Memory and upcoming Plan items go from this phone straight to Google’s Gemini API
              to write each reply.
            </Body>
            <Button label={checking ? 'Checking with Google…' : 'Agree, verify & use this key'} disabled={checking || !key} onPress={save} />
          </Card>

          <Body style={styles.fine}>
            Heads-up: on Google’s free tier, Google may use what you send to improve its products. Don’t send anything private. You can remove the key any time in Settings.
          </Body>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: space(5), gap: space(4), paddingBottom: space(16), backgroundColor: colors.paper, flexGrow: 1 },
  gate: { flexDirection: 'row', gap: space(3), alignItems: 'flex-start', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: space(4) },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: colors.inkFaint, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  boxOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  tick: { color: colors.paper, fontFamily: fonts.bold, fontSize: 13 },
  gateText: { flex: 1, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.ink },
  step: { flexDirection: 'row', gap: space(3) },
  num: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.emberSoft, alignItems: 'center', justifyContent: 'center' },
  numText: { fontFamily: fonts.bold, fontSize: 13, color: colors.ember },
  stepTitle: { fontFamily: fonts.semibold, fontSize: 15, color: colors.ink },
  stepBody: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.inkMuted },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.sm,
    padding: 12,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.ink,
    backgroundColor: colors.paper,
  },
  pasteBtn: { borderRadius: radius.sm, backgroundColor: colors.ink, paddingHorizontal: 16, justifyContent: 'center' },
  pasteText: { fontFamily: fonts.semibold, color: colors.paper, fontSize: 15 },
  fine: { fontSize: 13, lineHeight: 19 },
});
