// Settings for the App Store build: account (optional sync), notifications, privacy, erase, help & legal.
// Every line here must be literally true for this build: no AI, no camera, nothing leaves the phone unless signed in.
import Constants from 'expo-constants';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, AppState, Linking, ScrollView, StyleSheet, Text } from 'react-native';
import { Body, Button, Card, Eyebrow } from '@/components/ui';
import { signOut } from '@/lib/account';
import { open, privacyUrl, supportUrl, termsUrl } from '@/lib/links';
import { ensurePermission, notificationsAllowed } from '@/lib/notify';
import { removeTask, stopPomodoro, stopTimer } from '@/lib/plan/actions';
import { actions, getState, useStore } from '@/lib/store';
import { colors, fonts, space } from '@/lib/theme';

export default function Settings() {
  const account = useStore((s) => s.account);
  const [notif, setNotif] = useState<'on' | 'off' | 'ask' | null>(null);

  // Re-check when the screen opens and when the student comes back from iOS Settings.
  useFocusEffect(
    useCallback(() => {
      const check = () => void notificationsAllowed().then(setNotif);
      check();
      const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
      return () => sub.remove();
    }, []),
  );

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <Card>
        <Eyebrow>Notifications</Eyebrow>
        <Body style={{ color: colors.ink }}>
          {notif === 'on'
            ? 'On. You get task reminders and focus-timer alerts, even with the app closed.'
            : notif === 'off'
              ? 'Off. Turn them on in iOS Settings so reminders and timer alerts reach you.'
              : 'Not set up yet. iOS asks the first time you add a reminder or start a timer.'}
        </Body>
        {notif === 'off' && <Button label="Open iOS Settings" variant="ghost" onPress={() => Linking.openSettings()} />}
        {notif === 'ask' && <Button label="Turn on notifications" variant="ghost" onPress={async () => setNotif((await ensurePermission()) ? 'on' : await notificationsAllowed())} />}
      </Card>

      <Card>
        <Eyebrow>Classmate account (optional)</Eyebrow>
        <Body style={{ color: colors.ink }}>
          {account ? `Signed in as ${account.email}. Your tasks and timer sync with your computer and the web.` : 'Not signed in. Everything works without an account. Sign in only to see the same tasks on your computer.'}
        </Body>
        <Button label={account ? 'Account and sync' : 'Sign in or make an account'} variant="ghost" onPress={() => router.push('/account')} />
      </Card>

      <Card>
        <Eyebrow>Privacy</Eyebrow>
        <Body>
          Your tasks, reminders and timer are stored on this iPhone. They leave it only if you sign in, to sync with your account. No ads, no tracking, no analytics.
        </Body>
        <Button
          label="Erase everything"
          variant="ghost"
          onPress={() =>
            Alert.alert('Erase all tasks, timers and settings on this iPhone?', account ? 'This signs this iPhone out first, so your tasks on your computer and the web stay. This can’t be undone.' : 'This can’t be undone.', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Erase',
                style: 'destructive',
                onPress: async () => {
                  // Sign out first: otherwise erasing the tasks here would sync as deleting them everywhere.
                  if (getState().account) await signOut();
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
  version: { textAlign: 'center', color: colors.inkFaint, fontFamily: fonts.regular, fontSize: 12 },
});
