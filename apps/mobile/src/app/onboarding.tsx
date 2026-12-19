// One screen, one button. It says exactly what this build does (tasks with reminders, a focus timer) and nothing it
// doesn't (App Review 2.3.1). Notifications are not asked for here: iOS asks the first time a reminder or timer is
// set, when the student can see why (guideline 4.5.4 / Apple's HIG on permission timing).
import { router } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Body, Button, Card, Eyebrow, Title } from '@/components/ui';
import { actions } from '@/lib/store';
import { colors, fonts, space } from '@/lib/theme';

const POINTS = [
  { head: 'Type it the lazy way', body: '“bio test fri 8am”, “essay due Monday”, “remind me at 9 to submit English”. Classmate finds the time.' },
  { head: 'Reminders that actually reach you', body: 'A notification at the time you set, even with the app closed.' },
  { head: 'A focus timer that follows you', body: 'Pomodoro rounds with breaks. It stays at the bottom of the screen while you check your tasks.' },
];

export default function Onboarding() {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.paper }}>
      <ScrollView contentContainerStyle={styles.wrap}>
        <Eyebrow>Welcome</Eyebrow>
        <Title>Your tasks and focus timer.</Title>
        <Body>Everything stays on this iPhone. No account needed.</Body>

        <Card>
          {POINTS.map((p) => (
            <View key={p.head} style={{ gap: 2, paddingVertical: space(1) }}>
              <Text style={styles.head}>{p.head}</Text>
              <Body style={{ fontSize: 15 }}>{p.body}</Body>
            </View>
          ))}
        </Card>

        <Button
          label="Get started"
          onPress={() => {
            actions.finishPlannerOnboarding();
            router.replace('/');
          }}
        />
        <View style={{ height: space(8) }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: space(6), gap: space(4), paddingTop: space(12) },
  head: { fontFamily: fonts.semibold, fontSize: 16, color: colors.ink },
});
