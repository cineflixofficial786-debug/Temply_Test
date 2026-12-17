import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { PropsWithChildren } from 'react';
import * as SecureStore from 'expo-secure-store';

export type Appearance = 'system' | 'light' | 'dark';
export type UseCase = 'codes' | 'signups' | 'shopping' | 'browsing';
export type InboxLifetime = 600 | 1800 | 3600 | 7200;
export type AppPreferences = {
  appearance: Appearance;
  useCase: UseCase;
  lifetimeSeconds: InboxLifetime;
  alerts: boolean;
  expiringAlerts: boolean;
  emphasizeCodes: boolean;
  clipboardAutoClear: boolean;
  onboardingStarted: boolean;
  onboardingComplete: boolean;
};

const key = 'temply.native.preferences.v2';
const legacyAppearanceKey = 'temply.native.appearance.v1';
const defaults: AppPreferences = {
  appearance: 'dark', useCase: 'codes', lifetimeSeconds: 3600,
  alerts: true, expiringAlerts: false, emphasizeCodes: true,
  clipboardAutoClear: false, onboardingStarted: false, onboardingComplete: false,
};
type PreferenceContext = { value: AppPreferences; loaded: boolean; update(patch: Partial<AppPreferences>): void };
const Context = createContext<PreferenceContext | null>(null);

function validPreferences(value: unknown): AppPreferences | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Record<string, unknown>;
  if (!['system', 'light', 'dark'].includes(String(candidate.appearance)) ||
      !['codes', 'signups', 'shopping', 'browsing'].includes(String(candidate.useCase)) ||
      ![600, 1800, 3600, 7200].includes(Number(candidate.lifetimeSeconds))) return null;
  return {
    ...defaults, ...candidate,
    alerts: candidate.alerts !== false,
    expiringAlerts: candidate.expiringAlerts === true,
    emphasizeCodes: candidate.emphasizeCodes !== false,
    clipboardAutoClear: candidate.clipboardAutoClear === true,
    onboardingStarted: candidate.onboardingStarted === true,
    onboardingComplete: candidate.onboardingComplete === true,
  } as AppPreferences;
}

export function PreferencesProvider({ children }: PropsWithChildren) {
  const [value, setValue] = useState(defaults);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let active = true;
    void Promise.all([SecureStore.getItemAsync(key), SecureStore.getItemAsync(legacyAppearanceKey)])
      .then(([saved, legacy]) => {
        if (!active) return;
        const parsed = saved ? validPreferences(JSON.parse(saved)) : null;
        const oldAppearance = legacy === 'light' || legacy === 'dark' || legacy === 'system' ? legacy : null;
        setValue(parsed ?? { ...defaults, appearance: oldAppearance ?? defaults.appearance });
      }).catch(() => undefined).finally(() => { if (active) setLoaded(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (loaded) void SecureStore.setItemAsync(key, JSON.stringify(value)).catch(() => undefined);
  }, [loaded, value]);

  const update = useCallback((patch: Partial<AppPreferences>) => {
    setValue((current) => Object.entries(patch).every(([field, value]) => current[field as keyof AppPreferences] === value)
      ? current : { ...current, ...patch });
  }, []);
  return <Context.Provider value={{ value, loaded, update }}>{children}</Context.Provider>;
}

export function usePreferences() {
  const preferences = useContext(Context);
  if (!preferences) throw new Error('PreferencesProvider is required');
  return preferences;
}

export const onboardingDefaults = defaults;
