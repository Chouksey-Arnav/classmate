import { useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Message } from '@/lib/useChat';
import { colors, fonts, radius, space } from '@/lib/theme';
import { Thinking } from './Thinking';

type Props = {
  messages: Message[];
  busy: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
  onConfirm: (id: string) => void;
  placeholder: string;
  empty: React.ReactNode;
  accessory?: React.ReactNode; // e.g. camera button in Learn mode
};

export function ChatView({ messages, busy, onSend, onStop, onConfirm, placeholder, empty, accessory }: Props) {
  const [text, setText] = useState('');
  const list = useRef<FlatList<Message>>(null);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (messages.length) requestAnimationFrame(() => list.current?.scrollToEnd({ animated: true }));
  }, [messages]);

  const submit = () => {
    if (!text.trim()) return;
    onSend(text);
    setText('');
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={insets.top + 44}>
      {messages.length === 0 ? (
        <View style={styles.empty}>{empty}</View>
      ) : (
        <FlatList
          ref={list}
          data={messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: space(4), gap: space(3) }}
          keyboardDismissMode="interactive"
          renderItem={({ item }) => <Bubble m={item} onConfirm={onConfirm} />}
        />
      )}
      <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, space(2)) }]}>
        {accessory}
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={placeholder}
          placeholderTextColor={colors.inkFaint}
          style={styles.input}
          multiline
          onSubmitEditing={submit}
          submitBehavior="submit"
          returnKeyType="send"
          accessibilityLabel="Message Classmate"
        />
        {busy ? (
          <Pressable onPress={onStop} style={[styles.send, { backgroundColor: colors.ink }]} accessibilityLabel="Stop">
            <View style={styles.stopSquare} />
          </Pressable>
        ) : (
          <Pressable onPress={submit} disabled={!text.trim()} style={[styles.send, !text.trim() && { opacity: 0.35 }]} accessibilityLabel="Send">
            <Text style={styles.sendArrow}>↑</Text>
          </Pressable>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

function Bubble({ m, onConfirm }: { m: Message; onConfirm: (id: string) => void }) {
  if (m.role === 'user') {
    return (
      <View style={styles.userWrap}>
        {m.imageUri && <Image source={{ uri: m.imageUri }} style={styles.photo} />}
        {!!m.text && (
          <View style={styles.user}>
            <Text style={styles.userText}>{m.text}</Text>
          </View>
        )}
      </View>
    );
  }
  if (m.status === 'thinking') return <Thinking kind={m.thinkingKind} />;
  return (
    <View style={styles.model}>
      <Text selectable style={[styles.modelText, m.status === 'error' && { color: colors.danger }]}>
        {m.text}
        {m.status === 'streaming' && <Text style={{ color: colors.ember }}> ▍</Text>}
      </Text>
      {m.confirm && (
        <View style={styles.confirmRow}>
          <Pressable style={styles.chipPrimary} onPress={() => onConfirm(m.id)}>
            <Text style={styles.chipPrimaryText}>{m.confirm.label}</Text>
          </Pressable>
        </View>
      )}
      {!!m.saved?.length && (
        <View style={styles.savedPill}>
          <Text style={styles.savedText}>✦ Remembered: {m.saved.join(' · ')}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { flex: 1, padding: space(6), justifyContent: 'center' },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space(2),
    paddingHorizontal: space(3),
    paddingTop: space(2),
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    backgroundColor: colors.paper,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 140,
    paddingHorizontal: space(4),
    paddingTop: 12,
    paddingBottom: 12,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.ink,
  },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.ember, alignItems: 'center', justifyContent: 'center' },
  sendArrow: { color: '#fff', fontSize: 20, fontFamily: fonts.bold, marginTop: -2 },
  stopSquare: { width: 14, height: 14, borderRadius: 3, backgroundColor: '#fff' },
  userWrap: { alignItems: 'flex-end', gap: space(2) },
  user: { maxWidth: '85%', backgroundColor: colors.ink, borderRadius: radius.md, borderBottomRightRadius: 4, paddingHorizontal: 14, paddingVertical: 10 },
  userText: { color: colors.paper, fontFamily: fonts.regular, fontSize: 16, lineHeight: 22 },
  photo: { width: 180, height: 240, borderRadius: radius.md, backgroundColor: colors.line },
  model: { maxWidth: '95%', gap: space(2) },
  modelText: { color: colors.ink, fontFamily: fonts.regular, fontSize: 16, lineHeight: 24 },
  confirmRow: { flexDirection: 'row', gap: space(2) },
  chipPrimary: { backgroundColor: colors.ember, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 8 },
  chipPrimaryText: { color: '#fff', fontFamily: fonts.semibold, fontSize: 14 },
  savedPill: { alignSelf: 'flex-start', backgroundColor: colors.emberSoft, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  savedText: { color: colors.ember, fontFamily: fonts.medium, fontSize: 12 },
});
