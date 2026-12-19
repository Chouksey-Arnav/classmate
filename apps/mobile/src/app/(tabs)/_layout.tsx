// Two tabs, the whole App Store build: Tasks and Focus. The running timer stays pinned above the tab bar on Tasks
// (MiniTimer), so the student can switch tabs freely and never lose the clock; Focus shows the big one instead.
import * as Haptics from 'expo-haptics';
import { Redirect, router, Tabs, usePathname } from 'expo-router';
import type { SFSymbol } from 'expo-symbols';
import { Pressable, View, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/components/Icon';
import { MiniTimer } from '@/components/MiniTimer';
import { useStore } from '@/lib/store';
import { colors, fonts } from '@/lib/theme';

const icon = (name: SFSymbol) => ({ color }: { color: ColorValue }) => <Icon name={name} size={21} color={color} weight="medium" />;

/** iOS tab bar: 49 pt plus the home-indicator inset. */
const TAB_BAR = 49;

export default function TabsLayout() {
  const onboarded = useStore((s) => s.onboarded);
  const insets = useSafeAreaInsets();
  const path = usePathname();
  if (!onboarded) return <Redirect href="/onboarding" />;

  return (
    <View style={{ flex: 1, backgroundColor: colors.paper }}>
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
            <Pressable
              onPress={() => router.push('/settings')}
              hitSlop={10}
              style={({ pressed }) => [{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: 6 }, pressed && { opacity: 0.6 }]}
              accessibilityRole="button"
              accessibilityLabel="Settings"
            >
              <Icon name="gearshape" size={18} color={colors.inkMuted} />
            </Pressable>
          ),
        }}
        screenListeners={{ tabPress: () => Haptics.selectionAsync().catch(() => {}) }}
      >
        <Tabs.Screen name="index" options={{ title: 'Tasks', tabBarIcon: icon('checklist') }} />
        <Tabs.Screen name="focus" options={{ title: 'Focus', tabBarIcon: icon('timer') }} />
      </Tabs>
      {path !== '/focus' && <MiniTimer bottom={TAB_BAR + insets.bottom + 8} />}
    </View>
  );
}
