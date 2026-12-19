import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  useFonts,
} from '@expo-google-fonts/plus-jakarta-sans';
import * as Notifications from 'expo-notifications';
import { router, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { IntroVideo } from '@/components/IntroVideo';
import { resumeAccount } from '@/lib/account';
import { routeFromData } from '@/lib/plan/route';
import { hydrate, useStore } from '@/lib/store';
import { colors, fonts } from '@/lib/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
  });
  const hydrated = useStore((s) => s.hydrated);
  const onboarded = useStore((s) => s.onboarded);
  const [introDone, setIntroDone] = useState(false);
  // Platform never changes at run time, so the hook order is stable. (The web preview has no notifications.)
  const tapped = Platform.OS === 'web' ? null : Notifications.useLastNotificationResponse();

  useEffect(() => {
    hydrate().then(resumeAccount); // signed in → tasks and the timer start syncing with the Mac and the web
  }, []);

  const ready = fontsLoaded && hydrated;
  // Tapping a reminder opens Tasks; tapping a break / session-done / timer notification opens Focus. Works from a cold
  // start too (useLastNotificationResponse keeps the tap that launched the app). Each tap is handled once.
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (!ready || !onboarded || !tapped) return;
    const id = tapped.notification.request.identifier;
    if (handled.current === id) return;
    handled.current = id;
    router.navigate(routeFromData(tapped.notification.request.content.data));
  }, [ready, onboarded, tapped]);
  useEffect(() => {
    // The splash is the same paper color + mark, so splash → intro video is seamless.
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  if (!ready) return <View style={{ flex: 1, backgroundColor: colors.paper }} />;

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.paper },
          headerStyle: { backgroundColor: colors.paper },
          headerShadowVisible: false,
          headerTitleStyle: { fontFamily: fonts.semibold, color: colors.ink },
          headerTintColor: colors.ember,
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="onboarding" options={{ gestureEnabled: false }} />
        <Stack.Screen name="settings" options={{ presentation: 'modal', headerShown: true, title: 'Settings' }} />
        <Stack.Screen name="account" options={{ presentation: 'modal', headerShown: true, title: 'Account' }} />
      </Stack>
      {/* Only the 3-second logo intro: the long launch intro shows Camera Vision, which this build doesn't have
          (App Review 2.3.1). Play it again once Learn ships. */}
      {!introDone && <IntroVideo variant="signature" onDone={() => setIntroDone(true)} />}
    </SafeAreaProvider>
  );
}
