// SF Symbols on iOS (crisp at every Dynamic Type size, match the system); a text glyph elsewhere (web preview).
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { Text, type ColorValue } from 'react-native';

const FALLBACK: Partial<Record<string, string>> = {
  sparkles: '✦', 'camera.viewfinder': '◎', calendar: '▦', 'wand.and.stars': '↻', 'brain.head.profile': '◇', gearshape: '⚙︎',
  'speaker.wave.2.fill': '🔊', 'speaker.wave.2': '🔈', 'speaker.slash.fill': '🔇', 'stop.fill': '■', 'arrow.up': '↑', 'doc.on.doc': '⧉',
  checkmark: '✓', 'camera.fill': '◎', waveform: '≋', 'key.fill': '⚿', 'chevron.right': '›', xmark: '✕', flag: '⚑', 'flag.fill': '⚑',
  checklist: '☑︎', timer: '◷', 'pause.fill': '❚❚', 'play.fill': '▶', 'bell.fill': '🔔',
};

export function Icon({ name, size = 18, color, weight = 'semibold' }: { name: SFSymbol; size?: number; color: ColorValue; weight?: 'regular' | 'medium' | 'semibold' | 'bold' }) {
  return (
    <SymbolView
      name={name}
      size={size}
      tintColor={color}
      weight={weight}
      resizeMode="scaleAspectFit"
      fallback={<Text style={{ fontSize: size * 0.9, color, lineHeight: size * 1.1 }}>{FALLBACK[name] ?? '•'}</Text>}
    />
  );
}
