import { Tabs } from 'expo-router';
import { useTheme } from '../../src/theme';

export default function TabsLayout() {
  const { palette } = useTheme();
  return <Tabs screenOptions={{
    headerStyle: { backgroundColor: palette.surface },
    headerTintColor: palette.ink,
    tabBarStyle: { backgroundColor: palette.surface, borderTopColor: palette.line },
    tabBarActiveTintColor: palette.link,
    tabBarInactiveTintColor: palette.muted,
    tabBarLabelStyle: { fontWeight: '700', fontSize: 13 },
  }}>
    <Tabs.Screen name="index" options={{ title: 'Home', headerTitle: 'Temply' }} />
    <Tabs.Screen name="inbox" options={{ title: 'Inbox' }} />
    <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
  </Tabs>;
}
