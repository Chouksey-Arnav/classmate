import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import {
  ActionSheetIOS,
  Alert,
  Animated,
  Easing,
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
import { plainText, segments, stepsToBlocks, type Visual as V } from '@/lib/ai/rich';
import { sentencesOf } from '@/lib/voice/speakable';
import { toggleSpeak, useSpeakingId, useVoiceNote } from '@/lib/voice/session';
import { addBlocks } from '@/lib/plan/actions';
import type { Message } from '@/lib/useChat';
import { REPORT_REASONS, type ReportReason } from '@/lib/report';
import { colors, fonts, radius, shadow, space } from '@/lib/theme';
import { Icon } from './Icon';
import { PressableScale, Reveal, useReduceMotion } from './motion';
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
  report?: (id: string, reason: ReportReason) => void;
};

type ReportFn = NonNullable<Props['report']>;

export function ChatView({ messages, busy, onSend, onStop, onConfirm, placeholder, empty, accessory, report }: Props) {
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
          renderItem={({ item, index }) => {
            const bubble = <Bubble m={item} onConfirm={onConfirm} onChoose={busy ? undefined : onSend} onReport={report} isLast={index === messages.length - 1} />;
            // Only new messages animate in; scrolling back through history stays still.
            return index >= messages.length - 2 ? <Reveal distance={item.role === 'user' ? 6 : 10}>{bubble}</Reveal> : bubble;
          }}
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
          <PressableScale onPress={onStop} style={[styles.send, { backgroundColor: colors.ink }]} accessibilityLabel="Stop" accessibilityRole="button">
            <Icon name="stop.fill" size={14} color="#fff" />
          </PressableScale>
        ) : (
          <PressableScale onPress={submit} disabled={!text.trim()} style={styles.send} accessibilityLabel="Send" accessibilityRole="button">
            <Icon name="arrow.up" size={18} color="#fff" weight="bold" />
          </PressableScale>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

function Bubble({ m, onConfirm, onChoose, onReport, isLast }: { m: Message; onConfirm: (id: string) => void; onChoose?: (text: string) => void; onReport?: ReportFn; isLast: boolean }) {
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
  if (m.reported) {
    return (
      <View style={styles.reported} accessibilityLiveRegion="polite">
        <Icon name="flag.fill" size={13} color={colors.inkMuted} />
        <Text style={styles.reportedText}>
          {m.reported === 'sent' ? 'Reported. Thanks for flagging it. This reply is hidden.' : 'This reply is hidden. The report couldn’t be sent right now; you can also reach us from Settings → Contact support.'}
        </Text>
      </View>
    );
  }
  return (
    <View style={styles.model}>
      <View style={styles.modelHead} accessibilityElementsHidden>
        <View style={styles.avatar}>
          <View style={styles.avatarDot} />
        </View>
        <Text style={styles.modelName}>Classmate</Text>
      </View>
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
      {m.status === 'done' && !!plainText(m.text) && <Actions m={m} onReport={onReport} />}
    </View>
  );
}

/** Ask why, then report. Uses the native iOS action sheet. */
function askReport(id: string, onReport: ReportFn) {
  const title = 'Report this reply';
  const message = 'It will be hidden, and the reply text is sent to the Classmate team for review. Nothing else from your chat is sent.';
  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(
      { title, message, options: [...REPORT_REASONS, 'Cancel'], cancelButtonIndex: REPORT_REASONS.length, destructiveButtonIndex: 0 },
      (i) => i < REPORT_REASONS.length && onReport(id, REPORT_REASONS[i]),
    );
  } else {
    Alert.alert(title, message, [...REPORT_REASONS.slice(0, 2).map((r) => ({ text: r, onPress: () => onReport(id, r) })), { text: 'Cancel', style: 'cancel' }]);
  }
}

/** Under every finished reply: hear it (or stop), copy it, report it. */
function Actions({ m, onReport }: { m: Message; onReport?: ReportFn }) {
  const speakingId = useSpeakingId();
  const note = useVoiceNote();
  const speaking = speakingId === m.id;
  const [copied, setCopied] = useState(false);
  return (
    <View style={{ gap: space(1) }}>
      <View style={styles.actions}>
        <Pressable
          hitSlop={8}
          onPress={() => toggleSpeak(m.id, sentencesOf(plainText(m.text)))}
          style={({ pressed }) => [styles.action, speaking && styles.actionOn, pressed && { opacity: 0.6 }]}
          accessibilityRole="button"
          accessibilityLabel={speaking ? 'Stop reading aloud' : 'Read aloud'}
        >
          {speaking ? <SpeakingBars /> : <Icon name="speaker.wave.2" size={14} color={colors.inkMuted} />}
          <Text style={[styles.actionText, speaking && { color: colors.ember }]}>{speaking ? 'Stop' : 'Listen'}</Text>
        </Pressable>
        <Pressable
          hitSlop={8}
          onPress={async () => {
            await Clipboard.setStringAsync(plainText(m.text)).catch(() => {});
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          style={({ pressed }) => [styles.action, pressed && { opacity: 0.6 }]}
          accessibilityRole="button"
          accessibilityLabel="Copy reply"
        >
          <Icon name={copied ? 'checkmark' : 'doc.on.doc'} size={13} color={copied ? colors.success : colors.inkMuted} />
          <Text style={[styles.actionText, copied && { color: colors.success }]}>{copied ? 'Copied' : 'Copy'}</Text>
        </Pressable>
        {onReport && m.ai && (
          <Pressable
            hitSlop={8}
            onPress={() => askReport(m.id, onReport)}
            style={({ pressed }) => [styles.action, pressed && { opacity: 0.6 }]}
            accessibilityRole="button"
            accessibilityLabel="Report reply"
          >
            <Icon name="flag" size={13} color={colors.inkMuted} />
            <Text style={styles.actionText}>Report</Text>
          </Pressable>
        )}
      </View>
      {note?.id === m.id && <Text style={styles.voiceNote}>{note.text}</Text>}
    </View>
  );
}

/** Three bars that bounce while Classmate is talking. */
function SpeakingBars() {
  const reduce = useReduceMotion();
  const bars = useRef([0, 1, 2].map(() => new Animated.Value(0.4))).current;
  useEffect(() => {
    if (reduce) return;
    const loops = bars.map((b, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 120),
          Animated.timing(b, { toValue: 1, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: true }),
          Animated.timing(b, { toValue: 0.4, duration: 260, easing: Easing.in(Easing.quad), useNativeDriver: true }),
        ]),
      ),
    );
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [reduce]);
  return (
    <View style={styles.bars} accessibilityElementsHidden>
      {bars.map((b, i) => (
        <Animated.View key={i} style={[styles.bar, { transform: [{ scaleY: b }] }]} />
      ))}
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
  reported: { flexDirection: 'row', alignItems: 'center', gap: space(2), alignSelf: 'flex-start', maxWidth: '95%', paddingHorizontal: 12, paddingVertical: 10, borderRadius: radius.md, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.line },
  reportedText: { flex: 1, fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  choice: { borderWidth: 1, borderColor: colors.ember, backgroundColor: colors.surface, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 10, minHeight: 40, justifyContent: 'center' },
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
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.ember, alignItems: 'center', justifyContent: 'center', ...shadow.card },
  actions: { flexDirection: 'row', gap: space(2), marginTop: 2 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, minHeight: 32 },
  actionOn: { borderColor: colors.ember, backgroundColor: colors.emberSoft },
  actionText: { fontFamily: fonts.medium, fontSize: 12, color: colors.inkMuted },
  voiceNote: { fontFamily: fonts.regular, fontSize: 12, color: colors.inkMuted },
  bars: { flexDirection: 'row', alignItems: 'center', gap: 2, height: 14 },
  bar: { width: 3, height: 14, borderRadius: 1.5, backgroundColor: colors.ember },
  modelHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  avatar: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: colors.ember, borderLeftColor: 'transparent', alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-30deg' }] },
  avatarDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: colors.ember },
  modelName: { fontFamily: fonts.semibold, fontSize: 12, color: colors.inkMuted, letterSpacing: 0.2 },
  userWrap: { alignItems: 'flex-end', gap: space(2) },
  user: { maxWidth: '85%', backgroundColor: colors.ink, borderRadius: 20, borderBottomRightRadius: 6, paddingHorizontal: 15, paddingVertical: 10, ...shadow.card },
  userText: { color: colors.paper, fontFamily: fonts.regular, fontSize: 16, lineHeight: 22 },
  photo: { width: 180, height: 240, borderRadius: radius.md, backgroundColor: colors.line, borderWidth: 1, borderColor: colors.line },
  model: { maxWidth: '95%', gap: space(2) },
  modelText: { color: colors.ink, fontFamily: fonts.regular, fontSize: 16, lineHeight: 24 },
  confirmRow: { flexDirection: 'row', gap: space(2) },
  chipPrimary: { backgroundColor: colors.ember, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 8 },
  chipPrimaryText: { color: '#fff', fontFamily: fonts.semibold, fontSize: 14 },
  savedPill: { alignSelf: 'flex-start', backgroundColor: colors.emberSoft, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  savedText: { color: colors.ember, fontFamily: fonts.medium, fontSize: 12 },
});
