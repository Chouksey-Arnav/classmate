import * as Haptics from 'expo-haptics';
import { Redirect, router, Tabs } from 'expo-router';
import type { SFSymbol } from 'expo-symbols';
import { Pressable, View, type ColorValue } from 'react-native';
import { Icon } from '@/components/Icon';
import { actions, useStore } from '@/lib/store';
import { colors, fonts } from '@/lib/theme';
import { stopSpeaking } from '@/lib/voice/session';

const icon = (name: SFSymbol) => ({ color }: { color: ColorValue }) => <Icon name={name} size={21} color={color} weight="medium" />;

/** One tap: Classmate reads every reply aloud (or stops). Voice settings are a long-press away. */
function VoiceToggle() {
  const on = useStore((s) => s.voice.auto);
  return (
    <Pressable
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        if (on) stopSpeaking();
        actions.setVoice({ auto: !on });
      }}
      onLongPress={() => router.push('/voice')}
      hitSlop={10}
      style={({ pressed }) => [{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.emberSoft : 'transparent' }, pressed && { opacity: 0.6 }]}
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      accessibilityLabel="Read replies aloud"
      accessibilityHint="Long-press for voice settings"
    >
      <Icon name={on ? 'speaker.wave.2.fill' : 'speaker.slash.fill'} size={17} color={on ? colors.ember : colors.inkMuted} />
    </Pressable>
  );
}

export default function TabsLayout() {
  const onboarded = useStore((s) => s.onboarded);
  if (!onboarded) return <Redirect href="/onboarding" />;

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.paper },
        headerShadowVisible: false,
        headerTitleStyle: { fontFamily: fonts.semibold, color: colors.ink, fontSize: 17 },
        tabBarActiveTintColor: colors.ember,
        tabBarInactiveTintColor: colors.inkFaint,
        tabBarStyle: { backgroundColor: colors.paper, borderTopColor: colors.line },
        tabBarLabelStyle: { fontFamily: fonts.medium, fontSize: 11 },
        sceneStyle: { backgroundColor: colors.paper },
        headerRight: () => (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginRight: 12 }}>
            <VoiceToggle />
            <Pressable
              onPress={() => router.push('/settings')}
              hitSlop={10}
              style={({ pressed }) => [{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.6 }]}
              accessibilityRole="button"
              accessibilityLabel="Settings"
            >
              <Icon name="gearshape" size={18} color={colors.inkMuted} />
            </Pressable>
          </View>
        ),
      }}
      screenListeners={{ tabPress: () => Haptics.selectionAsync().catch(() => {}) }}
    >
      <Tabs.Screen name="index" options={{ title: 'Ask', tabBarIcon: icon('sparkles') }} />
      <Tabs.Screen name="learn" options={{ title: 'Learn', tabBarIcon: icon('camera.viewfinder') }} />
      <Tabs.Screen name="plan" options={{ title: 'Plan', tabBarIcon: icon('calendar') }} />
      <Tabs.Screen name="auto" options={{ title: 'Auto', tabBarIcon: icon('wand.and.stars') }} />
      <Tabs.Screen name="memory" options={{ title: 'Memory', tabBarIcon: icon('brain.head.profile') }} />
    </Tabs>
  );
}
