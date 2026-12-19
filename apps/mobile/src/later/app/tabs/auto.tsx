// Auto mode = "hand it off, come back to a head start". Classmate asks at most 2 quick questions (with one-tap
// answers), then thinks hard and delivers a timed plan + the prep (thesis options, outline, flashcards, a worked
// similar example). One tap puts the plan in the Plan tab with reminders; "back in 10" sets a real timer.
// It does NOT log into school accounts or submit work — see docs/PRODUCT.md for why.
import { View } from 'react-native';
import { ChatView } from '@/components/ChatView';
import { Reveal } from '@/components/motion';
import { Body, Card, Chip, Eyebrow, Title } from '@/components/ui';
import { useChat } from '@/lib/useChat';
import { colors, fonts, space } from '@/lib/theme';

const STARTERS = [
  'APUSH essay on the New Deal, due Friday',
  'Bio test on cells Tuesday. Prep me',
  'Chem lab report. Going to shower, back in 10',
];

export default function Auto() {
  const chat = useChat('auto');
  return (
    <ChatView
      {...chat}
      onSend={(t) => chat.send(t)}
      onStop={chat.stop}
      onConfirm={chat.confirm}
      placeholder="What’s due, and how long do you have?"
      empty={
        <View style={{ gap: space(3) }}>
          <Reveal i={0}>
            <Eyebrow>Auto mode</Eyebrow>
          </Reveal>
          <Reveal i={1}>
            <Title>Hand it off. Come back to a head start.</Title>
          </Reveal>
          <Reveal i={2}>
            <Body>Say what’s due. Classmate asks one quick question at most, then builds a timed plan and does the prep: thesis options, outlines, flashcards, practice questions.</Body>
          </Reveal>
          <Reveal i={3}>
            <Card>
              <Body style={{ color: colors.ink, fontFamily: fonts.semibold }}>Stepping away?</Body>
              <Body>Say “back in 10” and you get a timer that pings you. Leave Classmate open while it works; if your phone locks first, it picks up the moment you’re back. One tap puts the plan in your schedule with reminders.</Body>
            </Card>
          </Reveal>
          <Reveal i={4}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
              {STARTERS.map((s) => (
                <Chip key={s} label={s} onPress={() => chat.send(s)} />
              ))}
            </View>
          </Reveal>
        </View>
      }
    />
  );
}
