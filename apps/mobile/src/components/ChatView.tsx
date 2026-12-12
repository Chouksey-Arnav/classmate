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
import { segments, stepsToBlocks, type Visual as V } from '@/lib/ai/rich';
import { addBlocks } from '@/lib/plan/actions';
import type { Message } from '@/lib/useChat';
import { colors, fonts, radius, space } from '@/lib/theme';
import { Thinking } from './Thinking';
import { Visual } from './Visual';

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
          renderItem={({ item, index }) => (
            <Bubble m={item} onConfirm={onConfirm} onChoose={busy ? undefined : onSend} isLast={index === messages.length - 1} />
          )}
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

function Bubble({ m, onConfirm, onChoose, isLast }: { m: Message; onConfirm: (id: string) => void; onChoose?: (text: string) => void; isLast: boolean }) {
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
      {m.status === 'streaming' || m.status === 'error' || !m.visuals?.length ? (
        <Text selectable style={[styles.modelText, m.status === 'error' && { color: colors.danger }]}>
          {m.text}
          {m.status === 'streaming' && <Text style={{ color: colors.ember }}> ▍</Text>}
        </Text>
      ) : (
        segments(m.text).map((seg, i) => {
          if ('text' in seg) {
            return (
              <Text key={i} selectable style={styles.modelText}>
                {seg.text}
              </Text>
            );
          }
          const v = m.visuals![seg.visual];
          return v ? (
            <View key={i} style={{ gap: space(2) }}>
              <Visual v={v} />
              {v.type === 'steps' && <AddToPlan v={v} />}
            </View>
          ) : null;
        })
      )}
      {isLast && !!onChoose && !!m.choices?.length && m.status === 'done' && (
        <View style={styles.choices}>
          {m.choices.map((c) => (
            <Pressable key={c} style={({ pressed }) => [styles.choice, pressed && { backgroundColor: colors.line }]} onPress={() => onChoose(c)} accessibilityRole="button">
              <Text style={styles.choiceText}>{c}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {!!m.note && <Text style={styles.note}>⏱ {m.note}</Text>}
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

/** One tap turns an Auto plan into timed blocks in the Plan tab, each with a reminder. */
function AddToPlan({ v }: { v: V }) {
  const [state, setState] = useState<'idle' | 'busy' | string>('idle');
  const start = Math.ceil(Date.now() / 300_000) * 300_000; // next 5-minute mark
  const blocks = stepsToBlocks(v, start);
  if (!blocks.length) return null;
  if (state !== 'idle' && state !== 'busy') return <Text style={styles.note}>✓ {state}</Text>;
  return (
    <Pressable
      disabled={state === 'busy'}
      style={({ pressed }) => [styles.chipPrimary, { alignSelf: 'flex-start' }, (pressed || state === 'busy') && { opacity: 0.7 }]}
      onPress={async () => {
        setState('busy');
        setState(await addBlocks(blocks).catch(() => 'Couldn’t add that. Try again.'));
      }}
      accessibilityRole="button"
    >
      <Text style={styles.chipPrimaryText}>Add to my plan + remind me</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  choice: { borderWidth: 1, borderColor: colors.ember, backgroundColor: colors.surface, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 8 },
  choiceText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.ember },
  note: { fontFamily: fonts.medium, fontSize: 13, color: colors.success },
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
