import type { PropsWithChildren } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { dark, light } from '@temply/design-tokens';

export type Palette = typeof light | typeof dark;

export function ActionButton({
  label, palette, onPress, disabled = false, variant = 'secondary', style,
}: {
  label: string; palette: Palette; onPress(): void; disabled?: boolean;
  variant?: 'secondary' | 'primary' | 'danger'; style?: StyleProp<ViewStyle>;
}) {
  const primary = variant === 'primary';
  const foreground = primary ? light.surface : variant === 'danger' ? palette.error : palette.ink;
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled}
    onPress={onPress} style={({ pressed }) => [{
      minHeight: 44, borderRadius: 12, borderWidth: 1,
      borderColor: primary ? palette.primary : palette.control,
      backgroundColor: primary ? palette.primary : palette.surface,
      opacity: disabled ? 0.58 : pressed ? 0.82 : 1,
      alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 9,
    }, style]}>
    <Text style={{ color: foreground, fontSize: 15, fontWeight: '700', textAlign: 'center' }}>{label}</Text>
  </Pressable>;
}

export function Panel({ children, palette }: PropsWithChildren<{ palette: Palette }>) {
  return <View style={{
    backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, borderRadius: 16,
    padding: 16, gap: 12,
  }}>{children}</View>;
}

export function StatusText({ text, palette, issue = false }: { text: string; palette: Palette; issue?: boolean }) {
  return <Text accessibilityRole={issue ? 'alert' : 'text'} accessibilityLiveRegion="polite"
    style={{ color: issue ? palette.error : palette.muted, fontSize: 15, lineHeight: 22 }}>{text}</Text>;
}
