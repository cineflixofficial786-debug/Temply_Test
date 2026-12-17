import type { PropsWithChildren } from 'react';
import { ScrollView, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from './theme';

export function Screen({ title, children }: PropsWithChildren<{ title: string }>) {
  const { palette } = useTheme();
  return <SafeAreaView edges={['left', 'right']} style={{ flex: 1, backgroundColor: palette.background }}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 16, padding: 18, paddingBottom: 32 }}>
      <Text accessibilityRole="header" style={{ color: palette.ink, fontSize: 28, lineHeight: 34, fontWeight: '700' }}>{title}</Text>
      {children}
    </ScrollView>
  </SafeAreaView>;
}
