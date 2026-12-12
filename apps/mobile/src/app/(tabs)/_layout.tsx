import { Redirect, router, Tabs } from 'expo-router';
import { Pressable, Text, type ColorValue } from 'react-native';
import { useStore } from '@/lib/store';
import { colors, fonts } from '@/lib/theme';

const icon = (glyph: string) => ({ color }: { color: ColorValue }) => <Text style={{ fontSize: 18, color }}>{glyph}</Text>;

export default function TabsLayout() {
  const onboarded = useStore((s) => s.onboarded);
  if (!onboarded) return <Redirect href="/onboarding" />;

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.paper },
        headerShadowVisible: false,
        headerTitleStyle: { fontFamily: fonts.semibold, color: colors.ink },
        tabBarActiveTintColor: colors.ember,
        tabBarInactiveTintColor: colors.inkFaint,
        tabBarStyle: { backgroundColor: colors.paper, borderTopColor: colors.line },
        tabBarLabelStyle: { fontFamily: fonts.medium, fontSize: 11 },
        sceneStyle: { backgroundColor: colors.paper },
        headerRight: () => (
          <Pressable onPress={() => router.push('/settings')} hitSlop={12} style={{ marginRight: 16 }} accessibilityLabel="Settings">
            <Text style={{ fontSize: 18, color: colors.inkMuted }}>⚙︎</Text>
          </Pressable>
        ),
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Ask', tabBarIcon: icon('✦') }} />
      <Tabs.Screen name="learn" options={{ title: 'Learn', tabBarIcon: icon('◎') }} />
      <Tabs.Screen name="plan" options={{ title: 'Plan', tabBarIcon: icon('▦') }} />
      <Tabs.Screen name="auto" options={{ title: 'Auto', tabBarIcon: icon('↻') }} />
      <Tabs.Screen name="memory" options={{ title: 'Memory', tabBarIcon: icon('◇') }} />
    </Tabs>
  );
}
