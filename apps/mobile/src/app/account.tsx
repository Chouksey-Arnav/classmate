import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { Body, Button, Card, Eyebrow, Title } from '@/components/ui';
import { AccountError, deleteAccount, exportAccount, finishSignUp, listDevices, removeDevice, sendCode, signOut, syncNow, verifyCode, type Device } from '@/lib/account';
import { open, privacyUrl, termsUrl } from '@/lib/links';
import { useStore } from '@/lib/store';
import { colors, fonts, radius, space } from '@/lib/theme';

// Classmate account on the iPhone: optional. Everything on the phone works without it; signing in is what makes your
// tasks and timer the same as on your Mac and the web. Email code only (no password to forget, no Sign in with
// Google/Facebook, so Sign in with Apple isn't required by guideline 4.8). Delete account is right here (5.1.1(v)).
type Step = { kind: 'email' } | { kind: 'code'; email: string } | { kind: 'signup'; email: string; ticket: string };

const msg = (e: unknown) => (e instanceof AccountError ? e.message : 'Something went wrong. Try again in a minute.');

function since(at: number | null): string {
  if (!at) return 'not yet';
  const s = Math.round((Date.now() - at) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export default function AccountScreen() {
  const account = useStore((s) => s.account);
  const sync = useStore((s) => s.sync);
  const tasks = useStore((s) => s.tasks.length);
  const [step, setStep] = useState<Step>({ kind: 'email' });
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [age, setAge] = useState<'' | 'under13' | '13-17' | '18+'>('');
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const go = async (f: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await f();
    } catch (e) {
      setError(msg(e));
    } finally {
      setBusy(false);
    }
  };

  if (account) {
    const status = sync.state === 'syncing' ? 'Syncing…' : sync.state === 'offline' ? 'Offline. It catches up when you’re back online.' : sync.state === 'error' ? 'Couldn’t sync just now. It tries again by itself.' : `Up to date · ${since(sync.lastSyncedAt)}`;
    return (
      <ScrollView contentContainerStyle={styles.wrap}>
        <Card>
          <Eyebrow>Signed in</Eyebrow>
          <Body style={{ color: colors.ink, fontFamily: fonts.semibold }}>{account.email}</Body>
          <Body>Your tasks and focus timer are the same here, on your Mac and on the web. {tasks} {tasks === 1 ? 'task' : 'tasks'} on this phone.</Body>
          <Text style={styles.small}>{status}</Text>
          <Button label="Sync now" variant="ghost" onPress={() => void syncNow()} />
        </Card>
        <Devices />
        <Button
          label="Download everything my account holds"
          variant="ghost"
          onPress={() => void exportAccount().then((json) => Share.share({ title: 'classmate-account.json', message: json })).catch((e) => Alert.alert('Couldn’t download it', msg(e)))}
        />
        <Card>
          <Eyebrow>What leaves this phone</Eyebrow>
          <Body>Tasks (title, time, done) and the timer that’s running. Your chats, memory, links and keys stay on this phone.</Body>
        </Card>
        <Button
          label="Sign out"
          variant="ghost"
          onPress={() =>
            Alert.alert('Sign out on this iPhone?', 'Your tasks stay on this phone. They just stop syncing.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Sign out', onPress: () => void signOut() },
            ])
          }
        />
        <Button
          label="Delete my account"
          variant="ghost"
          onPress={() =>
            Alert.alert('Delete your Classmate account?', 'This deletes the account and everything Classmate’s server keeps for it (synced tasks, timer, settings, devices), on every device. Tasks on this phone stay here. This can’t be undone.', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: () => void deleteAccount().catch((e) => Alert.alert('Couldn’t delete it', msg(e))),
              },
            ])
          }
        />
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
      <Title>Your Classmate account</Title>
      <Body>Sign in to see the tasks and timer from your Mac here, and the ones you add here on your Mac. It’s free. No password: we email you a code.</Body>

      {step.kind === 'email' && (
        <>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="you@school.org"
            placeholderTextColor={colors.inkFaint}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            textContentType="emailAddress"
            autoComplete="email"
            returnKeyType="send"
            onSubmitEditing={() => email.includes('@') && void go(async () => (await sendCode(email), setStep({ kind: 'code', email: email.trim() })))}
            style={styles.input}
          />
          <Button label={busy ? 'Sending…' : 'Email me a code'} disabled={busy || !email.includes('@')} onPress={() => void go(async () => (await sendCode(email), setStep({ kind: 'code', email: email.trim() })))} />
        </>
      )}

      {step.kind === 'code' && (
        <>
          <Body>We sent a 6-digit code to {step.email}. It works for 10 minutes.</Body>
          <TextInput
            value={code}
            onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
            placeholder="123456"
            placeholderTextColor={colors.inkFaint}
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete="one-time-code"
            style={[styles.input, styles.code]}
          />
          <Button
            label={busy ? 'Checking…' : 'Continue'}
            disabled={busy || code.length !== 6}
            onPress={() =>
              void go(async () => {
                const r = await verifyCode(step.email, code);
                if ('ticket' in r) setStep({ kind: 'signup', email: step.email, ticket: r.ticket });
              })
            }
          />
          <Button label="Use a different email" variant="ghost" onPress={() => (setCode(''), setStep({ kind: 'email' }))} />
          <Button label="Send a new code" variant="ghost" disabled={busy} onPress={() => void go(() => sendCode(step.email))} />
        </>
      )}

      {step.kind === 'signup' && (
        <>
          <Eyebrow>New account</Eyebrow>
          <Body style={{ color: colors.ink }}>How old are you?</Body>
          <View style={styles.row}>
            {([['under13', 'Under 13'], ['13-17', '13 to 17'], ['18+', '18 or older']] as const).map(([v, l]) => (
              <Pressable key={v} onPress={() => setAge(v)} style={[styles.pill, age === v && styles.pillOn]} accessibilityRole="radio" accessibilityState={{ selected: age === v }}>
                <Text style={[styles.pillText, age === v && styles.pillTextOn]}>{l}</Text>
              </Pressable>
            ))}
          </View>
          {age === 'under13' && <Body>Classmate accounts are for students 13 and older. Everything on this phone still works without one.</Body>}
          <Pressable onPress={() => setAgree(!agree)} style={styles.agree} accessibilityRole="checkbox" accessibilityState={{ checked: agree }}>
            <View style={[styles.box, agree && styles.boxOn]}>{agree && <Text style={styles.tick}>✓</Text>}</View>
            <Text style={styles.agreeText}>
              I agree to the{' '}
              <Text style={styles.link} onPress={() => open(termsUrl())}>Terms</Text> and the{' '}
              <Text style={styles.link} onPress={() => open(privacyUrl())}>Privacy Policy</Text>.{age === '13-17' ? ' If you’re under 18, check them with a parent or guardian.' : ''}
            </Text>
          </Pressable>
          <Button
            label={busy ? 'Making your account…' : 'Make my account'}
            disabled={busy || !agree || (age !== '13-17' && age !== '18+')}
            onPress={() => void go(() => finishSignUp(step.email, step.ticket, age as '13-17' | '18+', agree))}
          />
        </>
      )}

      {busy && <ActivityIndicator color={colors.ember} />}
      {!!error && <Text style={styles.error}>{error}</Text>}
      <Text style={styles.small}>Synced: tasks and the running timer. Never your chats, memory, links or keys.</Text>
    </ScrollView>
  );
}

const PLATFORM: Record<string, string> = { mac: 'Mac', windows: 'Windows PC', linux: 'Linux', web: 'Web browser', ios: 'iPhone' };

function Devices() {
  const [list, setList] = useState<Device[] | null>(null);
  const load = () => void listDevices().then(setList).catch(() => setList([]));
  useEffect(load, []);
  if (!list?.length) return null;
  return (
    <Card>
      <Eyebrow>Signed in on</Eyebrow>
      {list.map((d) => (
        <View key={d.id} style={styles.device}>
          <Text style={styles.deviceName}>{PLATFORM[d.platform] ?? d.platform}{d.current ? ' · this iPhone' : ''}</Text>
          {!d.current && (
            <Text style={styles.link} onPress={() => void removeDevice(d.id).then(load).catch((e) => Alert.alert('Couldn’t sign it out', msg(e)))}>
              Sign out
            </Text>
          )}
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  device: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 },
  deviceName: { fontFamily: fonts.medium, fontSize: 14, color: colors.ink },
  wrap: { padding: space(5), gap: space(4), backgroundColor: colors.paper, flexGrow: 1 },
  input: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm, padding: 12, fontFamily: fonts.regular, fontSize: 16, color: colors.ink, backgroundColor: colors.paper },
  code: { fontSize: 24, letterSpacing: 6, textAlign: 'center' },
  row: { flexDirection: 'row', gap: space(2), flexWrap: 'wrap' },
  pill: { borderWidth: 1, borderColor: colors.line, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 14 },
  pillOn: { borderColor: colors.ember, backgroundColor: colors.ember },
  pillText: { fontFamily: fonts.medium, color: colors.ink, fontSize: 14 },
  pillTextOn: { color: colors.paper },
  agree: { flexDirection: 'row', gap: space(3), alignItems: 'flex-start' },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  boxOn: { backgroundColor: colors.ember, borderColor: colors.ember },
  tick: { color: colors.paper, fontSize: 14, fontFamily: fonts.bold },
  agreeText: { flex: 1, fontFamily: fonts.regular, fontSize: 14, color: colors.inkMuted, lineHeight: 20 },
  link: { color: colors.ink, textDecorationLine: 'underline' },
  error: { color: colors.danger, fontFamily: fonts.medium, fontSize: 14 },
  small: { color: colors.inkFaint, fontFamily: fonts.regular, fontSize: 12 },
});
