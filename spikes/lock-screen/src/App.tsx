import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { EMPTY, verdict } from './answers.ts';
import { ask, clear, load, onSaved } from './inbox.ts';

const mark = (ok: boolean | null) => (ok === null ? '…' : ok ? 'PASS' : 'FAIL');

export default function App() {
  const [saved, setSaved] = useState(EMPTY);
  const [note, setNote] = useState('');
  useEffect(() => {
    const off = onSaved(setSaved);
    load().then(setSaved);
    return off;
  }, []);
  const start = (labels: string[]) => ask(labels, 30).then(setNote, (e: Error) => setNote(`Didn’t work: ${e.message}`));
  return (
    <ScrollView style={s.page} contentContainerStyle={s.inner}>
      <Text style={s.title}>Lock screen test</Text>
      <Text style={s.text}>Press a button, swipe the app away, then lock your phone. Answer from the lock screen, wait 20 seconds, then open this again.</Text>
      <Pressable accessibilityRole="button" style={s.button} onPress={() => void start(['Biology'])}><Text style={s.buttonText}>Ask me once</Text></Pressable>
      <Pressable accessibilityRole="button" style={s.button} onPress={() => void start(['Biology', 'AP World', 'Math'])}><Text style={s.buttonText}>Ask me three times</Text></Pressable>
      {!!note && <Text style={s.note}>{note}</Text>}
      <Text style={s.head}>Answers saved: {saved.answers.length}</Text>
      {[...saved.answers].reverse().map((a) => {
        const v = verdict(a, saved.opens);
        return (
          <View key={a.key} style={s.row}>
            <Text style={s.bold}>{mark(v.ok)}  {a.label}: {a.action === 'none' ? 'No homework' : a.text || '(nothing typed)'}</Text>
            <Text style={s.text}>{v.line}</Text>
            <Text style={s.text}>{new Date(a.savedAt).toLocaleTimeString()}</Text>
          </View>
        );
      })}
      <Pressable accessibilityRole="button" style={s.clear} onPress={() => void clear()}><Text style={s.text}>Clear answers</Text></Pressable>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#FAFAF7' },
  inner: { padding: 24, paddingTop: 80, paddingBottom: 60, gap: 12 },
  title: { fontSize: 28, fontWeight: '700' },
  head: { fontSize: 17, fontWeight: '600', marginTop: 16 },
  text: { fontSize: 15, lineHeight: 21, color: '#55585c' },
  bold: { fontSize: 16, fontWeight: '600' },
  note: { fontSize: 16, color: '#d85934' },
  button: { backgroundColor: '#101214', borderRadius: 12, padding: 16, alignItems: 'center' },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  row: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: '#bbb', paddingVertical: 10, gap: 2 },
  clear: { paddingVertical: 16 },
});
