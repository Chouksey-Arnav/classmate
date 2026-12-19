// Draws a validated Visual (lib/ai/rich.ts) with plain native views: no WebView, no SVG dependency,
// no model-written code. Every type stays readable at phone width and with large Dynamic Type.
// Diagrams build up piece by piece (Reveal), the way Roamies draws its cards in beats, so the eye follows the
// explanation in order. Quiz and math cards are ported from Roamies' draw tool (CARDS: quiz, math).
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Reveal } from './motion';
import type { Visual as V } from '@/lib/ai/rich';
import { sketchLabels } from '@/lib/ai/sketch';
import { diagramWords } from '@/lib/ai/diagram';
import { colors, fonts, radius, shadow, space } from '@/lib/theme';

const TINTS = ['#FBE9E3', '#E6F0EC', '#E8EEF8', '#F6EFD9', '#EFE8F6', '#E5F2F5'];
const INKS = [colors.ember, '#2F7D5B', '#3D63A8', '#9A6B00', '#6E4BA3', '#1F7A8C'];

export function Visual({ v }: { v: V }) {
  // A quiz is interactive, so VoiceOver must reach its buttons; everything else reads as one image.
  const interactive = v.type === 'quiz';
  return (
    <Reveal style={s.card} distance={14}>
      <View style={{ gap: space(3) }} accessible={!interactive} accessibilityRole={interactive ? undefined : 'image'} accessibilityLabel={interactive ? undefined : describe(v)}>
        {!!v.title && (
          <View style={s.titleRow}>
            <View style={s.titleDot} />
            <Text style={s.title}>{v.title}</Text>
          </View>
        )}
        {body(v)}
      </View>
    </Reveal>
  );
}

function body(v: V) {
  switch (v.type) {
    case 'flow':
      return (
        <View>
          {v.steps.map((step, i) => (
            <Reveal key={i} i={i + 1}>
              <View style={[s.node, { backgroundColor: TINTS[i % TINTS.length] }]}>
                <Text style={[s.nodeNum, { color: INKS[i % INKS.length] }]}>{i + 1}</Text>
                <Text style={s.nodeText}>{step}</Text>
              </View>
              {i < v.steps.length - 1 && <Text style={s.arrow}>↓</Text>}
            </Reveal>
          ))}
          {v.cycle && (
            <Reveal i={v.steps.length + 1}>
              <Text style={s.cycle}>↻ back to step 1</Text>
            </Reveal>
          )}
        </View>
      );
    case 'steps': {
      const total = v.items.reduce((n, i) => n + (i.minutes ?? 0), 0);
      return (
        <View style={{ gap: space(2) }}>
          {v.items.map((it, i) => (
            <Reveal key={i} i={i + 1} style={s.stepRow}>
              <View style={s.stepDot}>
                <Text style={s.stepDotText}>{i + 1}</Text>
              </View>
              <Text style={s.stepText}>{it.text}</Text>
              {!!it.minutes && <Text style={s.pill}>{it.minutes}m</Text>}
            </Reveal>
          ))}
          {total > 0 && <Text style={s.meta}>About {total >= 60 ? `${Math.floor(total / 60)}h ${total % 60}m` : `${total} min`} total</Text>}
        </View>
      );
    }
    case 'timeline':
      return (
        <View style={s.timeline}>
          {v.events.map((e, i) => (
            <Reveal key={i} i={i + 1} style={s.tlRow}>
              <Text style={s.tlWhen}>{e.when}</Text>
              <View style={s.tlRail}>
                <View style={[s.tlDot, { backgroundColor: INKS[i % INKS.length] }]} />
                {i < v.events.length - 1 && <View style={s.tlLine} />}
              </View>
              <Text style={s.tlText}>{e.text}</Text>
            </Reveal>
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
              <Reveal key={ri} i={ri + 1} style={[s.tr, ri % 2 === 1 && { backgroundColor: colors.paper }]}>
                {r.map((cell, ci) => (
                  <Text key={ci} style={[s.td, s.tdText, ci === 0 && [s.firstCol, { fontFamily: fonts.semibold }]]}>
                    {cell}
                  </Text>
                ))}
              </Reveal>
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
              <Reveal key={i} i={i + 1} style={[s.branch, { backgroundColor: TINTS[i % TINTS.length] }]}>
                <Text style={[s.branchTitle, { color: INKS[i % INKS.length] }]}>{b.text}</Text>
                {b.items?.map((it, j) => (
                  <Text key={j} style={s.branchItem}>
                    · {it}
                  </Text>
                ))}
              </Reveal>
            ))}
          </View>
        </View>
      );
    case 'bars': {
      const max = Math.max(...v.bars.map((b) => b.value), 1e-9);
      return (
        <View style={{ gap: space(2) }}>
          {v.bars.map((b, i) => (
            <Reveal key={i} i={i + 1} style={{ gap: 4 }}>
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
            </Reveal>
          ))}
        </View>
      );
    }
    case 'math':
      return (
        <View style={{ gap: space(2) }}>
          {v.steps.map((st, i) => {
            const last = i === v.steps.length - 1;
            return (
              <Reveal key={i} i={i + 1} style={[s.mathRow, last && s.mathLast]}>
                <Text style={[s.mathEq, last && { color: colors.ember }]}>{st.eq}</Text>
                {!!st.note && <Text style={s.mathNote}>{st.note}</Text>}
              </Reveal>
            );
          })}
        </View>
      );
    case 'quiz':
      return <Quiz v={v} />;
    case 'sketch':
      // Drawings are made for the Mac/PC app; the phone lists what the picture labels.
      return (
        <View>
          {sketchLabels(v).map((t, i) => (
            <Text key={i} style={s.sketchLabel}>• {t}</Text>
          ))}
        </View>
      );
    case 'diagram':
    case 'plot':
    case 'geometry':
      // Laid-out diagrams (flowcharts, graphs, figures) are drawn by the Mac/PC app; the phone lists their words.
      return (
        <View>
          {diagramWords(v).map((t, i) => (
            <Text key={i} style={s.sketchLabel}>• {t}</Text>
          ))}
        </View>
      );
  }
}

/** Tap an answer: right or wrong shows at once, with the why. Ported from Roamies' quiz card. */
function Quiz({ v }: { v: Extract<V, { type: 'quiz' }> }) {
  const [picks, setPicks] = useState<(number | null)[]>(() => v.questions.map(() => null));
  const answered = picks.filter((p) => p !== null).length;
  const right = picks.filter((p, i) => p === v.questions[i].answer).length;
  const pick = (qi: number, oi: number) => {
    if (picks[qi] !== null) return;
    const ok = oi === v.questions[qi].answer;
    Haptics.notificationAsync(ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning).catch(() => {});
    setPicks((p) => p.map((x, i) => (i === qi ? oi : x)));
  };
  return (
    <View style={{ gap: space(4) }}>
      {v.questions.map((q, qi) => {
        const chosen = picks[qi];
        return (
          <Reveal key={qi} i={qi + 1} style={{ gap: space(2) }}>
            <Text style={s.quizQ}>
              {v.questions.length > 1 ? `${qi + 1}. ` : ''}
              {q.q}
            </Text>
            {q.options.map((op, oi) => {
              const isAnswer = oi === q.answer;
              const state = chosen === null ? 'idle' : isAnswer ? 'right' : chosen === oi ? 'wrong' : 'dim';
              return (
                <Pressable
                  key={oi}
                  onPress={() => pick(qi, oi)}
                  disabled={chosen !== null}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: chosen !== null, selected: chosen === oi }}
                  accessibilityLabel={`${op}${state === 'right' ? ', correct answer' : state === 'wrong' ? ', wrong' : ''}`}
                  style={({ pressed }) => [s.opt, s[`opt_${state}`], pressed && { opacity: 0.7 }]}
                >
                  <Text style={[s.optLetter, state === 'right' && { color: colors.success }, state === 'wrong' && { color: colors.danger }]}>
                    {state === 'right' ? '✓' : state === 'wrong' ? '✕' : String.fromCharCode(65 + oi)}
                  </Text>
                  <Text style={[s.optText, state === 'dim' && { color: colors.inkFaint }]}>{op}</Text>
                </Pressable>
              );
            })}
            {chosen !== null && !!q.explain && (
              <Reveal>
                <Text style={s.quizWhy}>{q.explain}</Text>
              </Reveal>
            )}
          </Reveal>
        );
      })}
      {answered === v.questions.length && v.questions.length > 1 && (
        <Reveal>
          <Text style={s.quizScore}>
            {right}/{v.questions.length} right{right === v.questions.length ? '. Nailed it.' : '. Ask me to explain the ones you missed.'}
          </Text>
        </Reveal>
      )}
    </View>
  );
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
    case 'math':
      return `${head}Worked steps: ${v.steps.map((st) => `${st.eq}${st.note ? `, ${st.note}` : ''}`).join('. ')}.`;
    case 'quiz':
      return `${head}Quiz with ${v.questions.length} questions.`;
    case 'bars':
      return `${head}Bar chart: ${v.bars.map((b) => `${b.label} ${b.value}${v.unit ? ` ${v.unit}` : ''}`).join(', ')}.`;
    case 'sketch':
      return `${head}Drawing labelled: ${sketchLabels(v).join(', ')}.`;
    case 'diagram':
    case 'plot':
    case 'geometry':
      return `${head}${v.type === 'plot' ? 'Graph' : v.type === 'geometry' ? 'Figure' : 'Diagram'}: ${diagramWords(v).join(', ')}.`;
  }
}

const s = StyleSheet.create({
  sketchLabel: { fontFamily: fonts.regular, fontSize: 14, color: colors.ink, lineHeight: 20 },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, padding: space(4), ...shadow.card },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  titleDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.ember },
  title: { flex: 1, fontFamily: fonts.semibold, fontSize: 15, color: colors.ink, letterSpacing: -0.2 },
  mathRow: { borderLeftWidth: 2, borderLeftColor: colors.line, paddingLeft: space(3), paddingVertical: 2, gap: 2 },
  mathLast: { borderLeftColor: colors.ember },
  mathEq: { fontFamily: 'Menlo', fontSize: 16, color: colors.ink, lineHeight: 22 },
  mathNote: { fontFamily: fonts.regular, fontSize: 13, color: colors.inkMuted, lineHeight: 18 },
  quizQ: { fontFamily: fonts.semibold, fontSize: 15, color: colors.ink, lineHeight: 21 },
  opt: { flexDirection: 'row', alignItems: 'center', gap: space(3), borderWidth: 1, borderRadius: radius.sm, paddingVertical: 11, paddingHorizontal: 12, minHeight: 44 },
  opt_idle: { borderColor: colors.line, backgroundColor: colors.paper },
  opt_right: { borderColor: colors.success, backgroundColor: '#E6F0EC' },
  opt_wrong: { borderColor: colors.danger, backgroundColor: '#F8E5E3' },
  opt_dim: { borderColor: colors.line, backgroundColor: colors.surface },
  optLetter: { width: 18, fontFamily: fonts.bold, fontSize: 13, color: colors.inkMuted, textAlign: 'center' },
  optText: { flex: 1, fontFamily: fonts.regular, fontSize: 15, color: colors.ink, lineHeight: 20 },
  quizWhy: { fontFamily: fonts.regular, fontSize: 14, color: colors.inkMuted, lineHeight: 20, backgroundColor: colors.paper, borderRadius: radius.sm, padding: space(3) },
  quizScore: { fontFamily: fonts.semibold, fontSize: 14, color: colors.ember },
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
