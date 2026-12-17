import { createContext, useContext } from 'react';
import type { PropsWithChildren } from 'react';
import { useColorScheme } from 'react-native';
import { dark, light } from '@temply/design-tokens';
import type { Palette } from '@temply/ui';
import { PreferencesProvider, usePreferences } from './preferences';
import type { Appearance } from './preferences';

type Theme = { appearance: Appearance; choose(value: Appearance): void; palette: Palette; isDark: boolean };
const ThemeContext = createContext<Theme | undefined>(undefined);

function ThemeContent({ children }: PropsWithChildren) {
  const { value, update } = usePreferences();
  const system = useColorScheme();
  const isDark = value.appearance === 'dark' || (value.appearance === 'system' && system === 'dark');
  return <ThemeContext.Provider value={{ appearance: value.appearance, choose: (appearance) => update({ appearance }),
    isDark, palette: isDark ? dark : light }}>{children}</ThemeContext.Provider>;
}

export function ThemeProvider({ children }: PropsWithChildren) {
  return <PreferencesProvider><ThemeContent>{children}</ThemeContent></PreferencesProvider>;
}

export function useTheme() {
  const theme = useContext(ThemeContext);
  if (!theme) throw new Error('ThemeProvider is required');
  return theme;
}

export type { Appearance } from './preferences';
