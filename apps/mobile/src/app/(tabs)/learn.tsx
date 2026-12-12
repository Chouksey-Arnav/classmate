// Learn mode: work on paper, snap the page, get the NEXT step (not the answer sheet).
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useIsFocused } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChatView } from '@/components/ChatView';
import { Reveal } from '@/components/motion';
import { Icon } from '@/components/Icon';
import { Body, Button, Eyebrow, Title } from '@/components/ui';
import { useChat } from '@/lib/useChat';
import { colors, fonts, space } from '@/lib/theme';

export default function Learn() {
  const chat = useChat('learn');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();
  const cam = useRef<CameraView>(null);
  const [capturing, setCapturing] = useState(false);
  const focused = useIsFocused(); // only one camera may run; unmount when tab is hidden
  const insets = useSafeAreaInsets();

  const openCamera = async () => {
    if (!permission?.granted) {
      const r = await requestPermission();
      if (!r.granted) return;
    }
    setCameraOpen(true);
  };

  const snap = async () => {
    if (!cam.current || capturing) return;
    setCapturing(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    try {
      const photo = await cam.current.takePictureAsync({ quality: 0.8, skipProcessing: false });
      // Downscale: a 12MP photo is ~4MB base64 and slow to upload. 1280px is plenty to read handwriting.
      const img = await ImageManipulator.manipulate(photo.uri).resize({ width: 1280 }).renderAsync();
      const out = await img.saveAsync({ format: SaveFormat.JPEG, compress: 0.7, base64: true });
      setCameraOpen(false);
      if (out.base64) chat.send('Can you help me with this?', { uri: out.uri, base64: out.base64 });
    } finally {
      setCapturing(false);
    }
  };

  if (cameraOpen && focused) {
    return (
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        <CameraView ref={cam} style={StyleSheet.absoluteFill} facing="back" />
        <View style={[styles.frame, { top: insets.top + 60 }]} pointerEvents="none">
          <Text style={styles.hint}>Fit the problem inside the frame</Text>
        </View>
        <View style={[styles.camBar, { paddingBottom: insets.bottom + space(6) }]}>
          <Pressable onPress={() => setCameraOpen(false)} hitSlop={12}>
            <Text style={styles.camCancel}>Cancel</Text>
          </Pressable>
          <Pressable onPress={snap} style={styles.shutter} accessibilityLabel="Take picture">
            <View style={[styles.shutterInner, capturing && { backgroundColor: colors.inkFaint }]} />
          </Pressable>
          <View style={{ width: 56 }} />
        </View>
      </View>
    );
  }

  return (
    <ChatView
      {...chat}
      onSend={(t) => (/^(classmate,?\s*)?(take|snap)\s+(a\s+)?(picture|photo|pic)/i.test(t.trim()) ? openCamera() : chat.send(t))}
      onStop={chat.stop}
      onConfirm={chat.confirm}
      placeholder="Type, or say “take picture”"
      accessory={
        <Pressable onPress={openCamera} style={styles.camBtn} accessibilityLabel="Open camera">
          <Icon name="camera.fill" size={18} color={colors.ink} />
        </Pressable>
      }
      empty={
        <View style={{ gap: space(3) }}>
          <Reveal i={0}>
            <Eyebrow>Learn mode</Eyebrow>
          </Reveal>
          <Reveal i={1}>
            <Title>Stuck on paper?</Title>
          </Reveal>
          <Reveal i={2}>
            <Body>Snap the page. Classmate reads it, finds where you are, and gives you the next step — so you actually learn it.</Body>
          </Reveal>
          <Reveal i={3}>
            <View style={{ marginTop: space(3) }}>
              <Button label="Take picture" onPress={openCamera} />
            </View>
          </Reveal>
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  camBtn: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  frame: { position: 'absolute', left: 24, right: 24, bottom: 200, borderWidth: 2, borderColor: 'rgba(255,255,255,0.7)', borderRadius: 20, alignItems: 'center' },
  hint: { marginTop: -28, color: '#fff', fontFamily: fonts.medium, fontSize: 14 },
  camBar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space(8) },
  camCancel: { color: '#fff', fontFamily: fonts.medium, fontSize: 16, width: 56 },
  shutter: { width: 78, height: 78, borderRadius: 39, borderWidth: 4, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  shutterInner: { width: 62, height: 62, borderRadius: 31, backgroundColor: colors.ember },
});
