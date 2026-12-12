// Classmate's voice. Two engines:
//  - iPhone voice: free, offline, nothing to set up. The default, so every student has a voice on day one.
//  - Fish Audio: a natural, expressive voice with the student's own FREE key (s3-pro-free model, no card).
// Fish's terms (fish.audio/terms, checked Dec 2026): 13+, and under-18s need a parent's or guardian's OK. That's a
// much lower bar than Gemini's 18+, so most high schoolers can use it; the gate below asks exactly that.
// The key lives in the iOS Keychain and goes only to Fish Audio, never to Classmate's servers.
import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Icon } from '@/components/Icon';
import { Reveal } from '@/components/motion';
import { Body, Button, Card, Eyebrow, Title } from '@/components/ui';
import { secrets } from '@/lib/secrets';
import { actions, useStore } from '@/lib/store';
import { colors, fonts, radius, shadow, space } from '@/lib/theme';
import { DEFAULT_FISH_VOICE, FISH_KEYS_URL, FISH_MODELS, FISH_VOICES_URL, findFishKey, fishVoiceId, validateFishKey } from '@/lib/voice/fish';
import { setCachedFishKey, stopSpeaking, toggleSpeak, useSpeakingId } from '@/lib/voice/session';

const STEPS = [
  { title: 'Open Fish Audio', body: 'Tap the button below. Sign up free with Google or email. No card needed.' },
  { title: 'Tap “Create API Key”', body: 'Any name works, like “Classmate”. Keep the default settings.' },
  { title: 'Copy the key', body: 'Fish shows it only once. Tap copy, then come back here.' },
];
const SAMPLE = ['Hey! I’m Classmate.', 'Ask me anything, and I’ll talk you through it, one step at a time.'];

export default function VoiceSettings() {
  const voice = useStore((s) => s.voice);
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const [allowed, setAllowed] = useState(false);
  const [key, setKey] = useState('');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [voiceInput, setVoiceInput] = useState(voice.fishVoice === DEFAULT_FISH_VOICE ? '' : voice.fishVoice);
  const testing = useSpeakingId() === 'voice-test';

  useEffect(() => {
    secrets.getFishKey().then((k) => setHasKey(!!k), () => setHasKey(false));
    return () => stopSpeaking();
  }, []);

  const paste = async () => {
    const found = findFishKey((await Clipboard.getStringAsync().catch(() => '')) ?? '');
    if (found) {
      setKey(found);
      setError(null);
    } else setError('No key on your clipboard. On fish.audio, tap copy next to your new key, then come back.');
  };

  const save = async () => {
    setChecking(true);
    setError(null);
    const r = await validateFishKey(key);
    setChecking(false);
    if (!r.ok) return setError(r.reason);
    await secrets.setFishKey(key);
    setCachedFishKey(key.trim());
    setHasKey(true);
    setKey('');
    actions.setVoice({ engine: 'fish', auto: true });
    toggleSpeak('voice-test', SAMPLE);
  };

  const removeKey = async () => {
    stopSpeaking();
    await secrets.clearFishKey();
    setCachedFishKey(null);
    setHasKey(false);
    actions.setVoice({ engine: 'device' });
  };

  const fish = voice.engine === 'fish' && !!hasKey;

  return (
    <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
      <Reveal>
        <Eyebrow>Voice</Eyebrow>
      </Reveal>
      <Reveal i={1}>
        <Title>Hear your answers.</Title>
      </Reveal>
      <Reveal i={2}>
        <Body>Classmate reads replies out loud as they arrive, so you can keep your eyes on your paper. Diagrams and lists stay on screen.</Body>
      </Reveal>

      <Reveal i={3}>
        <View style={styles.toggleRow}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.toggleTitle}>Read every reply aloud</Text>
            <Text style={styles.toggleSub}>Or tap Listen under any reply. The speaker at the top turns this on and off.</Text>
          </View>
          <Switch
            value={voice.auto}
            onValueChange={(auto) => {
              if (!auto) stopSpeaking();
              actions.setVoice({ auto });
            }}
            trackColor={{ true: colors.ember, false: colors.line }}
            accessibilityLabel="Read every reply aloud"
          />
        </View>
      </Reveal>

      <Reveal i={4} style={{ gap: space(2) }}>
        <Eyebrow style={{ marginTop: space(2) }}>Which voice</Eyebrow>
        <Engine
          selected={!fish}
          title="iPhone voice"
          body="Free, works offline, nothing to set up."
          onPress={() => actions.setVoice({ engine: 'device' })}
        />
        <Engine
          selected={fish}
          title="Fish Audio"
          badge="Natural · free key"
          body={hasKey ? 'Your key is saved on this iPhone.' : 'Sounds like a real person. Takes about a minute to set up.'}
          onPress={() => (hasKey ? actions.setVoice({ engine: 'fish' }) : undefined)}
          disabled={!hasKey}
        />
      </Reveal>

      <Reveal i={5}>
        <Button
          label={testing ? 'Stop' : 'Play a sample'}
          variant="ghost"
          onPress={() => toggleSpeak('voice-test', SAMPLE)}
        />
      </Reveal>

      {hasKey === false && (
        <Reveal i={6} style={{ gap: space(4) }}>
          <Card>
            <Text style={styles.cardTitle}>Get a free Fish Audio key</Text>
            <Pressable style={styles.gate} onPress={() => setAllowed((a) => !a)} accessibilityRole="checkbox" accessibilityState={{ checked: allowed }}>
              <View style={[styles.box, allowed && styles.boxOn]}>{allowed && <Icon name="checkmark" size={12} color={colors.paper} weight="bold" />}</View>
              <Text style={styles.gateText}>I’m 13 or older, and if I’m under 18, a parent or guardian said it’s OK. (Fish Audio’s terms require this.)</Text>
            </Pressable>
          </Card>

          {allowed && (
            <>
              {STEPS.map((s, i) => (
                <Reveal key={s.title} i={i} style={styles.step}>
                  <View style={styles.num}>
                    <Text style={styles.numText}>{i + 1}</Text>
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.stepTitle}>{s.title}</Text>
                    <Text style={styles.stepBody}>{s.body}</Text>
                  </View>
                </Reveal>
              ))}
              <Button label="Get my free key at fish.audio ↗" onPress={() => Linking.openURL(FISH_KEYS_URL)} />
              <Card>
                <Text style={styles.stepTitle}>4. Paste it here</Text>
                <View style={{ flexDirection: 'row', gap: space(2) }}>
                  <TextInput
                    value={key}
                    onChangeText={(t) => {
                      setKey(t.trim());
                      setError(null);
                    }}
                    placeholder="sk-fish-…"
                    placeholderTextColor={colors.inkFaint}
                    autoCapitalize="none"
                    autoCorrect={false}
                    secureTextEntry
                    style={styles.input}
                    accessibilityLabel="Fish Audio API key"
                  />
                  <Pressable onPress={paste} style={({ pressed }) => [styles.pasteBtn, pressed && { opacity: 0.7 }]} accessibilityRole="button">
                    <Text style={styles.pasteText}>Paste</Text>
                  </Pressable>
                </View>
                {error && <Body style={{ color: colors.danger, fontSize: 14 }}>{error}</Body>}
                <Button label={checking ? 'Checking with Fish Audio…' : 'Verify & turn on'} disabled={checking || !key} onPress={save} />
              </Card>
            </>
          )}
        </Reveal>
      )}

      {hasKey && (
        <Reveal i={6} style={{ gap: space(4) }}>
          <Card>
            <Text style={styles.cardTitle}>Fish Audio model</Text>
            <View style={{ gap: space(2) }}>
              {FISH_MODELS.map((m) => (
                <Engine key={m.id} compact selected={voice.fishModel === m.id} title={m.name} body={m.note} onPress={() => actions.setVoice({ fishModel: m.id })} />
              ))}
            </View>
          </Card>
          <Card>
            <Text style={styles.cardTitle}>Pick a different voice (optional)</Text>
            <Body style={{ fontSize: 14 }}>Find a voice you like on fish.audio, copy its link, and paste it here.</Body>
            <TextInput
              value={voiceInput}
              onChangeText={(t) => {
                setVoiceInput(t);
                const id = fishVoiceId(t);
                if (id) actions.setVoice({ fishVoice: id });
                else if (!t.trim()) actions.setVoice({ fishVoice: DEFAULT_FISH_VOICE });
              }}
              placeholder="fish.audio voice link (blank = Classmate’s voice)"
              placeholderTextColor={colors.inkFaint}
              autoCapitalize="none"
              autoCorrect={false}
              style={[styles.input, { flex: 0 }]}
              accessibilityLabel="Fish Audio voice link"
            />
            {!!voiceInput.trim() && !fishVoiceId(voiceInput) && <Text style={styles.warn}>That link doesn’t have a voice ID in it. Copy the link from the voice’s own page.</Text>}
            <Button label="Browse voices ↗" variant="ghost" onPress={() => Linking.openURL(FISH_VOICES_URL)} />
          </Card>
          <Button label="Remove my Fish key" variant="ghost" onPress={removeKey} />
        </Reveal>
      )}

      <Text style={styles.fine}>
        With Fish Audio on, the text of each reply goes to Fish Audio to make the audio. Your key stays in this iPhone’s Keychain and is never sent to Classmate. The iPhone voice never leaves your phone.
      </Text>
    </ScrollView>
  );
}

function Engine({ selected, title, body, badge, onPress, disabled, compact }: { selected: boolean; title: string; body: string; badge?: string; onPress: () => void; disabled?: boolean; compact?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled }}
      style={({ pressed }) => [styles.engine, compact && styles.engineCompact, selected && styles.engineOn, pressed && { opacity: 0.8 }]}
    >
      <View style={[styles.radio, selected && styles.radioOn]}>{selected && <View style={styles.radioDot} />}</View>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
          <Text style={styles.engineTitle}>{title}</Text>
          {!!badge && <Text style={styles.badge}>{badge}</Text>}
        </View>
        <Text style={[styles.engineBody, disabled && { color: colors.inkFaint }]}>{body}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: space(5), gap: space(4), paddingBottom: space(16), backgroundColor: colors.paper, flexGrow: 1 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: space(3), backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, padding: space(4), ...shadow.card },
  toggleTitle: { fontFamily: fonts.semibold, fontSize: 16, color: colors.ink },
  toggleSub: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  engine: { flexDirection: 'row', alignItems: 'center', gap: space(3), backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, padding: space(4) },
  engineCompact: { padding: space(3), backgroundColor: colors.paper },
  engineOn: { borderColor: colors.ember, backgroundColor: colors.emberSoft },
  engineTitle: { fontFamily: fonts.semibold, fontSize: 15, color: colors.ink },
  engineBody: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  badge: { fontFamily: fonts.semibold, fontSize: 11, color: colors.ember, backgroundColor: colors.surface, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2, overflow: 'hidden' },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.inkFaint, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.ember },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.ember },
  cardTitle: { fontFamily: fonts.semibold, fontSize: 16, color: colors.ink },
  gate: { flexDirection: 'row', gap: space(3), alignItems: 'flex-start' },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: colors.inkFaint, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  boxOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  gateText: { flex: 1, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.ink },
  step: { flexDirection: 'row', gap: space(3) },
  num: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.emberSoft, alignItems: 'center', justifyContent: 'center' },
  numText: { fontFamily: fonts.bold, fontSize: 13, color: colors.ember },
  stepTitle: { fontFamily: fonts.semibold, fontSize: 15, color: colors.ink },
  stepBody: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.inkMuted },
  input: { flex: 1, borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm, padding: 12, fontFamily: fonts.regular, fontSize: 16, color: colors.ink, backgroundColor: colors.paper },
  pasteBtn: { borderRadius: radius.sm, backgroundColor: colors.ink, paddingHorizontal: 16, justifyContent: 'center' },
  pasteText: { fontFamily: fonts.semibold, color: colors.paper, fontSize: 15 },
  warn: { fontFamily: fonts.regular, fontSize: 13, color: colors.danger },
  fine: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: colors.inkFaint, marginTop: space(2) },
});
