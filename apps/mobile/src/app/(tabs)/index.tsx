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
    'Define photosynthesis',
    ...links.slice(0, 2).map((l) => `Open ${l.name}`),
    'Take picture',
    'Open Claude',
  ].slice(0, 4);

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
          <Body>Vocab, a quick fact, or a shortcut — simple questions get answered in a couple of seconds.</Body>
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
