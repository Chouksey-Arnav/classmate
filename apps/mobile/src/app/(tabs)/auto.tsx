// Auto mode v1 = "Plan & prep while you're away": Classmate breaks a task into steps, drafts
// study materials (outlines, flashcards, research questions), and leaves a briefing.
// It does NOT log into school accounts or submit work — see docs/PRODUCT.md for why.
import { View } from 'react-native';
import { ChatView } from '@/components/ChatView';
import { Body, Card, Chip, Eyebrow, Title } from '@/components/ui';
import { useChat } from '@/lib/useChat';
import { colors, fonts, space } from '@/lib/theme';

export default function Auto() {
  const chat = useChat('auto');
  return (
    <ChatView
      {...chat}
      onSend={(t) => chat.send(t)}
      onStop={chat.stop}
      onConfirm={chat.confirm}
      placeholder="Describe the assignment…"
      empty={
        <View style={{ gap: space(3) }}>
          <Eyebrow>Auto mode · preview</Eyebrow>
          <Title>Hand it off. Come back to a plan.</Title>
          <Body>Tell Classmate what’s due. It builds a step-by-step plan, drafts your study materials, and gives you a briefing with the key ideas.</Body>
          <Card>
            <Body style={{ color: colors.ink, fontFamily: fonts.semibold }}>Coming next</Body>
            <Body>Background runs with a notification when your briefing is ready, and an optional summary to your inbox.</Body>
          </Card>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
            <Chip label="Social studies essay on the New Deal, due Friday" onPress={() => chat.send('Social studies essay on the New Deal, due Friday')} />
            <Chip label="Bio test on cells next Tuesday" onPress={() => chat.send('Bio test on cells next Tuesday')} />
          </View>
        </View>
      }
    />
  );
}
