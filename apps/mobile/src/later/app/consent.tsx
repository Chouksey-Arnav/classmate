// The AI consent sheet: opened by the first question after "Not now", or from Settings.
import { router } from 'expo-router';
import { useEffect } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { ConsentCard } from '@/components/Consent';
import { Body, Button, Title } from '@/components/ui';
import { resolveAiConsent } from '@/lib/consentGate';
import { colors, space } from '@/lib/theme';

export default function Consent() {
  // Swiping the sheet down counts as "not now".
  useEffect(() => () => resolveAiConsent(false), []);

  const done = (ok: boolean) => {
    resolveAiConsent(ok);
    if (router.canGoBack()) router.back();
  };

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <Title>Before Classmate answers</Title>
      <Body>Answers come from an AI service outside Classmate, so it needs your OK first.</Body>
      <ConsentCard />
      <View style={{ gap: space(2) }}>
        <Button label="Agree & continue" onPress={() => done(true)} />
        <Button label="Not now" variant="ghost" onPress={() => done(false)} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({ wrap: { padding: space(5), gap: space(4), paddingBottom: space(16), backgroundColor: colors.paper, flexGrow: 1 } });
