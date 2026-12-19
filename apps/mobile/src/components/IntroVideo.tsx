// Plays the signature intro (every cold start, ~3s). A tap anywhere skips it.
// The App Store build (Tasks + Focus) never plays the launch intro: it shows Camera Vision, which that build doesn't
// have (2.3.1). It isn't required here, so it isn't bundled; put `launch` back in SOURCES when Learn ships.
// Background is the exact intro paper color so the hand-off into the app has no flash.
//
// The app's launch-intro.mp4 starts at 3.85s of brand/animations/launch-intro.webm: the original opens on a
// "01 · Voice Wake — Hey, Classmate." slide, and the app has no wake word or voice input. Showing a feature the app
// doesn't have is an App Review 2.3.1 problem. When voice input ships, re-export the full intro and restore it:
//   ffmpeg -i brand/animations/launch-intro.webm -c:v libx264 -profile:v high -pix_fmt yuv420p -movflags +faststart -an launch-intro.mp4
import { useEventListener } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, useWindowDimensions } from 'react-native';
import { colors, fonts } from '@/lib/theme';

const SOURCES = {
  signature: require('../../assets/video/signature-intro.mp4'),
};

export function IntroVideo({ variant, onDone }: { variant: keyof typeof SOURCES | 'launch'; onDone: () => void }) {
  const { width } = useWindowDimensions();
  const fade = useRef(new Animated.Value(1)).current;
  const finished = useRef(false);

  const player = useVideoPlayer(SOURCES[variant === 'launch' ? 'signature' : variant], (p) => {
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
    const t = setTimeout(finish, variant === 'launch' ? 10500 : 4500);
    return () => clearTimeout(t);
  }, [variant]);

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.root, { opacity: fade }]}>
      <Pressable onPress={finish} style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Classmate intro. Tap to skip." />
      <VideoView
        player={player}
        nativeControls={false}
        contentFit="contain"
        allowsPictureInPicture={false}
        style={{ width, height: (width * 9) / 16 }}
        pointerEvents="none"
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
