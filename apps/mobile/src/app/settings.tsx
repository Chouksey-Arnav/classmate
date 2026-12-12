import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Alert, ScrollView, StyleSheet, Text, TextInput } from 'react-native';
import { Body, Button, Card, Eyebrow } from '@/components/ui';
import { backendUrl } from '@/lib/ai/client';
import { secrets } from '@/lib/secrets';
import { setCachedFishKey, stopSpeaking } from '@/lib/voice/session';
import { removeTask, stopPomodoro, stopTimer } from '@/lib/plan/actions';
import { actions, getState, useStore } from '@/lib/store';
import { colors, fonts, radius, space } from '@/lib/theme';

export default function Settings() {
  const transport = useStore((s) => s.transport);
  const name = useStore((s) => s.name);
  const voice = useStore((s) => s.voice);

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <Card>
        <Eyebrow>AI connection</Eyebrow>
        <Body style={{ color: colors.ink }}>{transport === 'direct' ? 'Your own Gemini key (on this phone, straight to Google)' : 'Classmate cloud'}</Body>
        {transport === 'proxy' && __DEV__ && <Text style={styles.mono}>{backendUrl()}</Text>}
        {transport === 'direct' ? (
          <Button
            label="Remove my key, use Classmate cloud"
            variant="ghost"
            onPress={async () => {
              await secrets.clearGeminiKey();
              actions.setTransport('proxy');
            }}
          />
        ) : (
          <Button label="18+? Use your own free Gemini key" variant="ghost" onPress={() => router.push('/key')} />
        )}
      </Card>

      <Card>
        <Eyebrow>Voice</Eyebrow>
        <Body style={{ color: colors.ink }}>
          {voice.auto ? 'Reads every reply aloud' : 'Reads replies when you tap Listen'} · {voice.engine === 'fish' ? 'Fish Audio' : 'iPhone voice'}
        </Body>
        <Button label="Voice settings · free Fish Audio voice" variant="ghost" onPress={() => router.push('/voice')} />
      </Card>

      <Card>
        <Eyebrow>You</Eyebrow>
        <TextInput
          defaultValue={name}
          onEndEditing={(e) => actions.setName(e.nativeEvent.text)}
          placeholder="First name (optional)"
          placeholderTextColor={colors.inkFaint}
          autoCapitalize="words"
          style={styles.input}
        />
      </Card>

      <Card>
        <Eyebrow>Privacy</Eyebrow>
        <Body>Memory, quick links and your plan are stored only on this phone. Your own keys sit in the iPhone Keychain. Classmate never stores passwords or one-time codes.</Body>
        <Button
          label="Erase everything"
          variant="ghost"
          onPress={() =>
            Alert.alert('Erase all memory, links and settings?', 'This can’t be undone.', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Erase',
                style: 'destructive',
                onPress: async () => {
                  stopSpeaking();
                  await Promise.all([secrets.clearGeminiKey(), secrets.clearFishKey()]);
                  setCachedFishKey(null);
                  await Promise.all([stopPomodoro(), stopTimer(), ...getState().tasks.map((t) => removeTask(t))]);
                  actions.resetEverything();
                  router.dismissAll();
                  router.replace('/onboarding');
                },
              },
            ])
          }
        />
      </Card>
      <Text style={styles.version}>Classmate {Constants.expoConfig?.version}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: space(5), gap: space(4), backgroundColor: colors.paper, flexGrow: 1 },
  input: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm, padding: 12, fontFamily: fonts.regular, fontSize: 16, color: colors.ink, backgroundColor: colors.paper },
  mono: { fontFamily: 'Courier', fontSize: 12, color: colors.inkFaint },
  version: { textAlign: 'center', color: colors.inkFaint, fontFamily: fonts.regular, fontSize: 12 },
});
