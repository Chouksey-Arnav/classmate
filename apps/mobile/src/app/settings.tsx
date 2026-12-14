import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Alert, ScrollView, StyleSheet, Text, TextInput } from 'react-native';
import { Body, Button, Card, Eyebrow } from '@/components/ui';
import { signOut } from '@/lib/account';
import { backendUrl } from '@/lib/ai/client';
import { requestAiConsent } from '@/lib/consentGate';
import { open, privacyUrl, supportUrl, termsUrl } from '@/lib/links';
import { secrets } from '@/lib/secrets';
import { setCachedFishKey, stopSpeaking } from '@/lib/voice/session';
import { removeTask, stopPomodoro, stopTimer } from '@/lib/plan/actions';
import { actions, AI_CONSENT_VERSION, getState, useStore } from '@/lib/store';
import { colors, fonts, radius, space } from '@/lib/theme';

export default function Settings() {
  const transport = useStore((s) => s.transport);
  const name = useStore((s) => s.name);
  const voice = useStore((s) => s.voice);
  const consented = useStore((s) => s.aiConsent >= AI_CONSENT_VERSION);
  const account = useStore((s) => s.account);

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <Card>
        <Eyebrow>Classmate account</Eyebrow>
        <Body style={{ color: colors.ink }}>{account ? `Signed in as ${account.email}. Tasks and timer sync with your Mac and the web.` : 'Not signed in. Sign in to see your Mac’s tasks and timer here.'}</Body>
        <Button label={account ? 'Account and sync' : 'Sign in or make an account'} variant={account ? 'ghost' : 'primary'} onPress={() => router.push('/account')} />
      </Card>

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
        <Eyebrow>AI answers</Eyebrow>
        <Body style={{ color: colors.ink }}>
          {consented ? 'On. Your questions go to Google’s Gemini AI to write replies.' : 'Off. Nothing is sent to an AI service. Plans, timers, memory and links still work.'}
        </Body>
        {consented ? (
          <Button
            label="Turn off AI answers"
            variant="ghost"
            onPress={() =>
              Alert.alert('Turn off AI answers?', 'Classmate will stop sending anything to its AI service. You can turn it back on any time.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Turn off', style: 'destructive', onPress: () => actions.declineAiConsent() },
              ])
            }
          />
        ) : (
          <Button label="Review & turn on" variant="ghost" onPress={() => requestAiConsent()} />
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
        <Body>Memory and quick links are stored only on this phone. Your plan stays on this phone too, unless you sign in: then your tasks and timer sync with your account. Chats aren’t saved: they clear when you close Classmate. Your own keys sit in the iPhone Keychain. Classmate never stores passwords or one-time codes.</Body>
        <Button
          label="Erase everything"
          variant="ghost"
          onPress={() =>
            Alert.alert('Erase all memory, links and settings?', account ? 'This signs this iPhone out first, so your tasks on your Mac and the web stay. This can’t be undone.' : 'This can’t be undone.', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Erase',
                style: 'destructive',
                onPress: async () => {
                  stopSpeaking();
                  // Sign out first: otherwise erasing the tasks here would sync as deleting them everywhere.
                  if (getState().account) await signOut();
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
      <Card>
        <Eyebrow>Help & legal</Eyebrow>
        <Button label="Contact support" variant="ghost" onPress={() => open(supportUrl())} />
        <Button label="Privacy Policy" variant="ghost" onPress={() => open(privacyUrl())} />
        <Button label="Terms of Use" variant="ghost" onPress={() => open(termsUrl())} />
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
