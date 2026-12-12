import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Body, Button, Card, Eyebrow, Title } from '@/components/ui';
import { validateGeminiKey } from '@/lib/ai/client';
import { secrets } from '@/lib/secrets';
import { actions } from '@/lib/store';
import { colors, fonts, radius, space } from '@/lib/theme';

export default function Onboarding() {
  const [devOpen, setDevOpen] = useState(false);
  const [key, setKey] = useState('');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = () => {
    actions.finishOnboarding('proxy');
    router.replace('/');
  };

  const useOwnKey = async () => {
    setChecking(true);
    setError(null);
    const r = await validateGeminiKey(key);
    setChecking(false);
    if (!r.ok) return setError(r.reason);
    await secrets.setGeminiKey(key);
    actions.finishOnboarding('direct');
    router.replace('/');
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.paper }}>
      <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
        <Eyebrow>Welcome</Eyebrow>
        <Title>Your study companion, ready.</Title>
        <Body>
          Ask quick questions, snap a worksheet when you’re stuck, and let Classmate remember your classes, teachers, and the docs you open every day.
        </Body>

        <Card>
          <Body style={{ color: colors.ink, fontFamily: fonts.semibold }}>Guided steps, never shortcuts.</Body>
          <Body>Classmate coaches you through work — it won’t submit assignments for you or store your passwords.</Body>
        </Card>

        <Button label="Get started" onPress={start} />

        {!devOpen ? (
          <Button label="Developer: use my own Gemini key" variant="ghost" onPress={() => setDevOpen(true)} />
        ) : (
          <Card>
            <Eyebrow>Developer mode</Eyebrow>
            <Body>
              For adult developers testing only. Google’s Gemini API terms require users to be 18+. Your key is stored in the iOS Keychain on this device only.
            </Body>
            <TextInput
              value={key}
              onChangeText={setKey}
              placeholder="AIza…"
              placeholderTextColor={colors.inkFaint}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              style={styles.input}
            />
            {error && <Body style={{ color: colors.danger }}>{error}</Body>}
            <Button label={checking ? 'Checking…' : 'Verify & continue'} disabled={checking || !key} onPress={useOwnKey} />
          </Card>
        )}
        <View style={{ height: space(8) }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: space(6), gap: space(4), paddingTop: space(12) },
  input: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.sm,
    padding: 12,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.ink,
    backgroundColor: colors.paper,
  },
});
