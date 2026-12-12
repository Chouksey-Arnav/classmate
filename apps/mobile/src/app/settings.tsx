import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Alert, ScrollView, StyleSheet, Text } from 'react-native';
import { Body, Button, Card, Eyebrow } from '@/components/ui';
import { backendUrl } from '@/lib/ai/client';
import { secrets } from '@/lib/secrets';
import { actions, useStore } from '@/lib/store';
import { colors, fonts, space } from '@/lib/theme';

export default function Settings() {
  const transport = useStore((s) => s.transport);

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <Card>
        <Eyebrow>AI connection</Eyebrow>
        <Body style={{ color: colors.ink }}>{transport === 'direct' ? 'Developer key (Gemini, on-device)' : 'Classmate cloud'}</Body>
        {transport === 'proxy' && <Text style={styles.mono}>{backendUrl()}</Text>}
        {transport === 'direct' && (
          <Button
            label="Remove developer key"
            variant="ghost"
            onPress={async () => {
              await secrets.clearGeminiKey();
              actions.setTransport('proxy');
            }}
          />
        )}
      </Card>

      <Card>
        <Eyebrow>Privacy</Eyebrow>
        <Body>Memory and quick links are stored only on this device. Classmate never stores passwords or one-time codes.</Body>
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
                  await secrets.clearGeminiKey();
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
  mono: { fontFamily: 'Courier', fontSize: 12, color: colors.inkFaint },
  version: { textAlign: 'center', color: colors.inkFaint, fontFamily: fonts.regular, fontSize: 12 },
});
