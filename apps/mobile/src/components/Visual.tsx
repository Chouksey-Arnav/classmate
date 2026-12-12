// Draws a validated Visual (lib/ai/rich.ts) with plain native views: no WebView, no SVG dependency,
// no model-written code. Every type stays readable at phone width and with large Dynamic Type.
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Visual as V } from '@/lib/ai/rich';
import { colors, fonts, radius, space } from '@/lib/theme';

const TINTS = ['#FBE9E3', '#E6F0EC', '#E8EEF8', '#F6EFD9', '#EFE8F6', '#E5F2F5'];
const INKS = [colors.ember, '#2F7D5B', '#3D63A8', '#9A6B00', '#6E4BA3', '#1F7A8C'];

export function Visual({ v }: { v: V }) {
  return (
    <View style={s.card} accessibilityRole="image" accessibilityLabel={describe(v)}>
      {!!v.title && <Text style={s.title}>{v.title}</Text>}
      {body(v)}
    </View>
  );
}

function body(v: V) {
  switch (v.type) {
    case 'flow':
      return (
        <View>
          {v.steps.map((step, i) => (
            <View key={i}>
              <View style={[s.node, { backgroundColor: TINTS[i % TINTS.length] }]}>
                <Text style={[s.nodeNum, { color: INKS[i % INKS.length] }]}>{i + 1}</Text>
                <Text style={s.nodeText}>{step}</Text>
              </View>
              {i < v.steps.length - 1 && <Text style={s.arrow}>↓</Text>}
            </View>
          ))}
          {v.cycle && <Text style={s.cycle}>↻ back to step 1</Text>}
        </View>
      );
    case 'steps': {
      const total = v.items.reduce((n, i) => n + (i.minutes ?? 0), 0);
      return (
        <View style={{ gap: space(2) }}>
          {v.items.map((it, i) => (
            <View key={i} style={s.stepRow}>
              <View style={s.stepDot}>
                <Text style={s.stepDotText}>{i + 1}</Text>
              </View>
              <Text style={s.stepText}>{it.text}</Text>
              {!!it.minutes && <Text style={s.pill}>{it.minutes}m</Text>}
            </View>
          ))}
          {total > 0 && <Text style={s.meta}>About {total >= 60 ? `${Math.floor(total / 60)}h ${total % 60}m` : `${total} min`} total</Text>}
        </View>
      );
    }
    case 'timeline':
      return (
        <View style={s.timeline}>
          {v.events.map((e, i) => (
            <View key={i} style={s.tlRow}>
              <Text style={s.tlWhen}>{e.when}</Text>
              <View style={s.tlRail}>
                <View style={[s.tlDot, { backgroundColor: INKS[i % INKS.length] }]} />
                {i < v.events.length - 1 && <View style={s.tlLine} />}
              </View>
              <Text style={s.tlText}>{e.text}</Text>
            </View>
          ))}
        </View>
      );
    case 'table':
      return (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View>
            <View style={[s.tr, s.th]}>
              {v.columns.map((c, i) => (
                <Text key={i} style={[s.td, s.thText, i === 0 && s.firstCol]}>
                  {c}
                </Text>
              ))}
            </View>
            {v.rows.map((r, ri) => (
              <View key={ri} style={[s.tr, ri % 2 === 1 && { backgroundColor: colors.paper }]}>
                {r.map((cell, ci) => (
                  <Text key={ci} style={[s.td, s.tdText, ci === 0 && [s.firstCol, { fontFamily: fonts.semibold }]]}>
                    {cell}
                  </Text>
                ))}
              </View>
            ))}
          </View>
        </ScrollView>
      );
    case 'mindmap':
      return (
        <View style={{ gap: space(3) }}>
          <View style={s.center}>
            <Text style={s.centerText}>{v.center}</Text>
          </View>
          <View style={s.branches}>
            {v.branches.map((b, i) => (
              <View key={i} style={[s.branch, { backgroundColor: TINTS[i % TINTS.length] }]}>
                <Text style={[s.branchTitle, { color: INKS[i % INKS.length] }]}>{b.text}</Text>
                {b.items?.map((it, j) => (
                  <Text key={j} style={s.branchItem}>
                    · {it}
                  </Text>
                ))}
              </View>
            ))}
          </View>
        </View>
      );
    case 'bars': {
      const max = Math.max(...v.bars.map((b) => b.value), 1e-9);
      return (
        <View style={{ gap: space(2) }}>
          {v.bars.map((b, i) => (
            <View key={i} style={{ gap: 4 }}>
              <View style={s.barHead}>
                <Text style={s.barLabel}>{b.label}</Text>
                <Text style={s.barValue}>
                  {fmt(b.value)}
                  {v.unit ? ` ${v.unit}` : ''}
                </Text>
              </View>
              <View style={s.barTrack}>
                <View style={[s.barFill, { width: `${Math.max(2, (b.value / max) * 100)}%`, backgroundColor: INKS[i % INKS.length] }]} />
              </View>
            </View>
          ))}
        </View>
      );
    }
  }
}

const fmt = (n: number) => (Math.abs(n) >= 1000 ? n.toLocaleString() : String(Math.round(n * 100) / 100));

/** VoiceOver reads the diagram as text. */
function describe(v: V): string {
  const head = v.title ? `${v.title}. ` : '';
  switch (v.type) {
    case 'flow':
      return `${head}Flow: ${v.steps.join(', then ')}${v.cycle ? ', then back to the start' : ''}.`;
    case 'steps':
      return `${head}Steps: ${v.items.map((i, n) => `${n + 1}, ${i.text}${i.minutes ? `, ${i.minutes} minutes` : ''}`).join('. ')}.`;
    case 'timeline':
      return `${head}Timeline: ${v.events.map((e) => `${e.when}, ${e.text}`).join('. ')}.`;
    case 'table':
      return `${head}Table comparing ${v.columns.join(', ')}. ${v.rows.map((r) => r.join(', ')).join('. ')}.`;
    case 'mindmap':
      return `${head}Mind map of ${v.center}: ${v.branches.map((b) => b.text).join(', ')}.`;
    case 'bars':
      return `${head}Bar chart: ${v.bars.map((b) => `${b.label} ${b.value}${v.unit ? ` ${v.unit}` : ''}`).join(', ')}.`;
  }
}

const s = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, padding: space(4), gap: space(3) },
  title: { fontFamily: fonts.semibold, fontSize: 15, color: colors.ink },
  node: { flexDirection: 'row', alignItems: 'center', gap: space(3), borderRadius: radius.sm, paddingVertical: 10, paddingHorizontal: 12 },
  nodeNum: { fontFamily: fonts.bold, fontSize: 14, width: 16 },
  nodeText: { flex: 1, fontFamily: fonts.medium, fontSize: 15, color: colors.ink, lineHeight: 20 },
  arrow: { textAlign: 'center', color: colors.inkFaint, fontSize: 16, lineHeight: 20 },
  cycle: { textAlign: 'center', color: colors.ember, fontFamily: fonts.medium, fontSize: 13, marginTop: space(2) },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  stepDot: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.emberSoft, alignItems: 'center', justifyContent: 'center' },
  stepDotText: { fontFamily: fonts.bold, fontSize: 12, color: colors.ember },
  stepText: { flex: 1, fontFamily: fonts.regular, fontSize: 15, color: colors.ink, lineHeight: 20 },
  pill: { fontFamily: fonts.semibold, fontSize: 12, color: colors.inkMuted, backgroundColor: colors.paper, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' },
  meta: { fontFamily: fonts.medium, fontSize: 12, color: colors.inkFaint },
  timeline: { gap: 0 },
  tlRow: { flexDirection: 'row', gap: space(3), minHeight: 44 },
  tlWhen: { width: 64, textAlign: 'right', fontFamily: fonts.semibold, fontSize: 13, color: colors.inkMuted, paddingTop: 1 },
  tlRail: { width: 12, alignItems: 'center' },
  tlDot: { width: 10, height: 10, borderRadius: 5, marginTop: 4 },
  tlLine: { flex: 1, width: 2, backgroundColor: colors.line, marginVertical: 2 },
  tlText: { flex: 1, fontFamily: fonts.regular, fontSize: 15, color: colors.ink, lineHeight: 20, paddingBottom: space(3) },
  tr: { flexDirection: 'row' },
  th: { borderBottomWidth: 1, borderBottomColor: colors.line },
  td: { width: 132, paddingVertical: 8, paddingHorizontal: 8 },
  firstCol: { width: 112 },
  thText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.inkMuted },
  tdText: { fontFamily: fonts.regular, fontSize: 14, color: colors.ink, lineHeight: 19 },
  center: { alignSelf: 'center', backgroundColor: colors.ink, borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 8 },
  centerText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.paper },
  branches: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  branch: { width: '48.5%', borderRadius: radius.sm, padding: 10, gap: 3 },
  branchTitle: { fontFamily: fonts.semibold, fontSize: 14 },
  branchItem: { fontFamily: fonts.regular, fontSize: 13, color: colors.ink, lineHeight: 18 },
  barHead: { flexDirection: 'row', justifyContent: 'space-between' },
  barLabel: { fontFamily: fonts.medium, fontSize: 14, color: colors.ink },
  barValue: { fontFamily: fonts.semibold, fontSize: 13, color: colors.inkMuted },
  barTrack: { height: 10, borderRadius: 5, backgroundColor: colors.paper, overflow: 'hidden' },
  barFill: { height: 10, borderRadius: 5 },
});
