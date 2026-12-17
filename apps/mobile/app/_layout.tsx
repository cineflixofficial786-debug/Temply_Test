import '../global.css';
import { Stack } from 'expo-router';
import { ThemeProvider, useTheme } from '../src/theme';
import { MailboxProvider } from '../src/mailbox';
import { PushSettingsProvider } from '../src/notifications';
import { Onboarding } from '../src/Onboarding';
import { usePreferences } from '../src/preferences';

function Navigator() {
  const { palette } = useTheme();
  const { value, loaded } = usePreferences();
  if (!loaded) return null;
  if (!value.onboardingComplete) return <Onboarding />;
  return <Stack screenOptions={{ headerStyle: { backgroundColor: palette.surface }, headerTintColor: palette.ink }}>
    <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
    <Stack.Screen name="message/[id]" options={{ title: 'Message' }} />
    <Stack.Screen name="message/codes/[id]" options={{ title: 'Choose a code' }} />
    <Stack.Screen name="notification-preview" options={{ title: 'Code notification' }} />
    <Stack.Screen name="offline" options={{ title: 'Offline' }} />
    <Stack.Screen name="waiting" options={{ title: 'Waiting for mail' }} />
    <Stack.Screen name="expiring" options={{ title: 'Expiring soon' }} />
    <Stack.Screen name="expired" options={{ title: 'Inbox expired' }} />
    <Stack.Screen name="extend" options={{ title: 'Extend inbox', presentation: 'modal' }} />
  </Stack>;
}

export default function MobileLayout() {
  return <ThemeProvider><MailboxProvider><PushSettingsProvider><Navigator /></PushSettingsProvider></MailboxProvider></ThemeProvider>;
}
