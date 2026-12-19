import { StyleSheet, View } from 'react-native';
import { ChatView } from '@/components/ChatView';
import { Reveal } from '@/components/motion';
import { Body, Chip, Eyebrow, Title } from '@/components/ui';
import { useStore } from '@/lib/store';
import { useChat } from '@/lib/useChat';
import { space } from '@/lib/theme';

export default function Ask() {
  const chat = useChat('ask');
  const links = useStore((s) => s.links);

  const suggestions = [
    'How does photosynthesis work?',
    'Quiz me on the cell cycle',
    ...links.slice(0, 2).map((l) => `Open ${l.name}`),
    'Pomodoro 25/5',
    'Remind me at 9 to submit',
    'Open my schedule',
  ].slice(0, 6);

  return (
    <ChatView
      {...chat}
      onSend={(t) => chat.send(t)}
      onStop={chat.stop}
      onConfirm={chat.confirm}
      placeholder="Ask anything, or “open my TED Talk”"
      empty={
        <View style={{ gap: space(3) }}>
          <Reveal i={0}>
            <Eyebrow>Quick answers</Eyebrow>
          </Reveal>
          <Reveal i={1}>
            <Title>What do you need?</Title>
          </Reveal>
          <Reveal i={2}>
            <Body>Quick facts come back in a second or two. Bigger ideas come with a diagram or a quiz. Tap the speaker up top and Classmate reads its answers out loud.</Body>
          </Reveal>
          <Reveal i={3}>
            <View style={styles.chips}>
              {suggestions.map((s) => (
                <Chip key={s} label={s} onPress={() => chat.send(s)} />
              ))}
            </View>
          </Reveal>
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({ chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginTop: space(2) } });
