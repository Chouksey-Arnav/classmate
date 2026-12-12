import { StyleSheet, View } from 'react-native';
import { ChatView } from '@/components/ChatView';
import { Body, Chip, Eyebrow, Title } from '@/components/ui';
import { useStore } from '@/lib/store';
import { useChat } from '@/lib/useChat';
import { space } from '@/lib/theme';

export default function Ask() {
  const chat = useChat('ask');
  const links = useStore((s) => s.links);

  const suggestions = [
    'How does photosynthesis work?',
    ...links.slice(0, 2).map((l) => `Open ${l.name}`),
    'Pomodoro 25/5',
    'Remind me at 9 to submit',
    'Open my schedule',
  ].slice(0, 5);

  return (
    <ChatView
      {...chat}
      onSend={(t) => chat.send(t)}
      onStop={chat.stop}
      onConfirm={chat.confirm}
      placeholder="Ask anything, or “open my TED Talk”"
      empty={
        <View style={{ gap: space(3) }}>
          <Eyebrow>Quick answers</Eyebrow>
          <Title>What do you need?</Title>
          <Body>Quick facts come back in a second or two. Bigger ideas come with a diagram. Reminders and timers are instant.</Body>
          <View style={styles.chips}>
            {suggestions.map((s) => (
              <Chip key={s} label={s} onPress={() => chat.send(s)} />
            ))}
          </View>
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({ chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginTop: space(2) } });
