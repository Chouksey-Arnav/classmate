// Plays the launch intro (first run, ~12s, skippable) or the signature intro (every cold start, ~3s).
// Background is the exact intro paper color so the hand-off into the app has no flash.
import { useEventListener } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, useWindowDimensions } from 'react-native';
import { colors, fonts } from '@/lib/theme';

const SOURCES = {
  launch: require('../../assets/video/launch-intro.mp4'),
  signature: require('../../assets/video/signature-intro.mp4'),
};

export function IntroVideo({ variant, onDone }: { variant: 'launch' | 'signature'; onDone: () => void }) {
  const { width } = useWindowDimensions();
  const fade = useRef(new Animated.Value(1)).current;
  const finished = useRef(false);

  const player = useVideoPlayer(SOURCES[variant], (p) => {
    p.muted = true;
    p.loop = false;
    p.play();
  });

  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    Animated.timing(fade, { toValue: 0, duration: 280, useNativeDriver: true }).start(() => onDone());
  };

  useEventListener(player, 'playToEnd', finish);
  useEventListener(player, 'statusChange', ({ status }) => {
    if (status === 'error') finish(); // never trap the user behind a broken video
  });
  // Hard ceiling in case the end event is missed.
  useEffect(() => {
    const t = setTimeout(finish, variant === 'launch' ? 14000 : 4500);
    return () => clearTimeout(t);
  }, [variant]);

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.root, { opacity: fade }]}>
      <VideoView
        player={player}
        nativeControls={false}
        contentFit="contain"
        allowsPictureInPicture={false}
        style={{ width, height: (width * 9) / 16 }}
      />
      {variant === 'launch' && (
        <Pressable onPress={finish} hitSlop={16} style={styles.skip} accessibilityRole="button">
          <Text style={styles.skipText}>Skip</Text>
        </Pressable>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: colors.paper, alignItems: 'center', justifyContent: 'center', zIndex: 100 },
  skip: { position: 'absolute', top: 64, right: 24, paddingVertical: 6, paddingHorizontal: 14, borderRadius: 999, backgroundColor: colors.line },
  skipText: { fontFamily: fonts.medium, color: colors.inkMuted, fontSize: 14 },
});
