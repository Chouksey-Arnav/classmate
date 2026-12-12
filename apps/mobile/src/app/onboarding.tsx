import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Body, Button, Card, Eyebrow, Title } from '@/components/ui';
import { actions } from '@/lib/store';
import { colors, fonts, radius, space } from '@/lib/theme';

// One screen, one optional field, one button. Every extra onboarding step loses students.
export default function Onboarding() {
  const [name, setName] = useState('');

  const start = () => {
    actions.setName(name);
    actions.finishOnboarding('proxy');
    router.replace('/');
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.paper }}>
      <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
        <Eyebrow>Welcome</Eyebrow>
        <Title>Your study partner, ready.</Title>
        <Body>
          Quick answers it can say out loud, snap-a-worksheet help, diagrams and quizzes, a plan that pings you before things are due, and focus timers. It remembers your classes so you never explain twice.
        </Body>

        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Your first name (optional)"
          placeholderTextColor={colors.inkFaint}
          autoCapitalize="words"
          autoCorrect={false}
          textContentType="givenName"
          returnKeyType="go"
          onSubmitEditing={start}
          style={styles.input}
        />

        <Button label="Get started" onPress={start} />

        <Card>
          <Body style={{ color: colors.ink, fontFamily: fonts.semibold }}>Guided steps, never shortcuts.</Body>
          <Body>Classmate preps, plans and coaches. You do the graded work, so you actually know it on the test.</Body>
        </Card>

        <View style={{ gap: space(2) }}>
          <Button
            label="18+? Use your own free Gemini key"
            variant="ghost"
            onPress={() => {
              actions.setName(name);
              router.push({ pathname: '/key', params: { from: 'onboarding' } });
            }}
          />
        </View>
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
    borderRadius: radius.lg,
    paddingHorizontal: space(4),
    minHeight: 50,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.ink,
    backgroundColor: colors.surface,
  },
});
