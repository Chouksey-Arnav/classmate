// Everything Classmate knows about you, in one place. Visible, editable, deletable — that's the trust model.
import * as Linking from 'expo-linking';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Body, Eyebrow, Title } from '@/components/ui';
import { actions, useStore, type Fact, type QuickLink } from '@/lib/store';
import { colors, fonts, radius, space } from '@/lib/theme';

const host = (url: string) => {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return url;
  }
};

export default function Memory() {
  const facts = useStore((s) => s.facts);
  const links = useStore((s) => s.links);

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <Eyebrow>Memory</Eyebrow>
      <Title>What Classmate knows</Title>
      <Body>Stored only on this phone. Long-press anything to delete it. Passwords are never saved.</Body>

      <Text style={styles.section}>Quick links</Text>
      {links.length === 0 ? (
        <Empty text="Copy a link, then tell Classmate “save this link as my TED Talk”." />
      ) : (
        <View style={styles.grid}>
          {links.map((l) => (
            <LinkTile key={l.id} l={l} />
          ))}
        </View>
      )}

      <Text style={styles.section}>About you</Text>
      {facts.length === 0 ? (
        <Empty text="Try: “remember my social studies teacher is Mr. Garver”." />
      ) : (
        <View style={{ gap: space(2) }}>
          {facts.map((f) => (
            <FactRow key={f.id} f={f} />
          ))}
        </View>
      )}
    </ScrollView>
  );
}

function LinkTile({ l }: { l: QuickLink }) {
  return (
    <Pressable
      style={({ pressed }) => [styles.tile, pressed && { transform: [{ scale: 0.98 }] }]}
      onPress={() => {
        actions.bumpLink(l.id);
        Linking.openURL(l.url);
      }}
      onLongPress={() => confirmDelete(`Delete “${l.name}”?`, () => actions.removeLink(l.id))}
    >
      <View style={styles.tileDot} />
      <Text style={styles.tileName} numberOfLines={2}>
        {l.name}
      </Text>
      <Text style={styles.tileHost} numberOfLines={1}>
        {host(l.url)}
      </Text>
    </Pressable>
  );
}

function FactRow({ f }: { f: Fact }) {
  return (
    <Pressable style={styles.fact} onLongPress={() => confirmDelete('Forget this?', () => actions.removeFact(f.id))}>
      <Text style={styles.factText}>{f.text}</Text>
      <Text style={styles.factMeta}>{f.source === 'you' ? 'You told me' : 'Picked up in chat'}</Text>
    </Pressable>
  );
}

const Empty = ({ text }: { text: string }) => (
  <View style={styles.empty}>
    <Text style={styles.emptyText}>{text}</Text>
  </View>
);

const confirmDelete = (title: string, run: () => void) =>
  Alert.alert(title, undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: run },
  ]);

const styles = StyleSheet.create({
  wrap: { padding: space(5), gap: space(3), paddingBottom: space(16) },
  section: { marginTop: space(4), fontFamily: fonts.semibold, fontSize: 13, color: colors.inkMuted, letterSpacing: 0.4, textTransform: 'uppercase' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space(3) },
  tile: { width: '47.5%', minHeight: 104, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, padding: space(4), gap: 6 },
  tileDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.ember },
  tileName: { fontFamily: fonts.semibold, fontSize: 16, color: colors.ink },
  tileHost: { fontFamily: fonts.regular, fontSize: 12, color: colors.inkFaint, marginTop: 'auto' },
  fact: { backgroundColor: colors.surface, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, padding: space(4), gap: 4 },
  factText: { fontFamily: fonts.medium, fontSize: 15, color: colors.ink },
  factMeta: { fontFamily: fonts.regular, fontSize: 12, color: colors.inkFaint },
  empty: { borderRadius: radius.md, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.line, padding: space(5) },
  emptyText: { fontFamily: fonts.regular, fontSize: 14, color: colors.inkMuted, lineHeight: 20 },
});
