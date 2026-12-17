import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { AppState, Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import * as Clipboard from 'expo-clipboard';
import { useRootNavigationState, useRouter } from 'expo-router';
import { ApiError } from '@temply/api-client';
import { idSchema } from '@temply/contracts';
import { nativeApiClient, useNativeMailbox } from './mailbox';
import { usePreferences } from './preferences';
import { findCodeCandidates } from './code-extraction';

const projectId = Constants.easConfig?.projectId ?? process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
const key = 'temply.native.push-device.v1';
type Registration = { sessionId: string; id: string };
type Settings = { enabled: boolean; registered: boolean; busy: boolean; available: boolean; feedback: string | null; toggle(): void };
const SettingsContext = createContext<Settings | null>(null);
const copyAction = 'COPY_CODE';
let notificationsEnabled = true;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: notificationsEnabled, shouldShowList: notificationsEnabled, shouldPlaySound: false, shouldSetBadge: false,
  }),
});

async function persist(registration: Registration | null) {
  if (registration) await SecureStore.setItemAsync(key, JSON.stringify(registration));
  else await SecureStore.deleteItemAsync(key);
}

export function PushSettingsProvider({ children }: PropsWithChildren) {
  const { inbox, session, phase, messages, notify } = useNativeMailbox();
  const { value: preferences, update } = usePreferences();
  const client = nativeApiClient;
  const router = useRouter();
  const navigationReady = Boolean(useRootNavigationState()?.key);
  const [stored, setStored] = useState<Registration | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [pending, setPending] = useState<Notifications.NotificationResponse | null>(null);
  const running = useRef(false);
  const lastHandled = useRef<string | undefined>(undefined);
  const tapCheck = useRef<AbortController | null>(null);
  const knownMessages = useRef<Set<string> | null>(null);
  const firstArrivalHandled = useRef(false);
  const pendingArrival = useRef(false);
  const registration = stored?.sessionId === session?.id ? stored : null;
  const available = Boolean(client && projectId && session && (Platform.OS === 'android' || Platform.OS === 'ios'));

  useEffect(() => {
    notificationsEnabled = preferences.alerts;
    if (!preferences.alerts) void Notifications.dismissAllNotificationsAsync().catch(() => undefined);
  }, [preferences.alerts]);

  useEffect(() => {
    let active = true;
    void SecureStore.getItemAsync(key).then((value) => {
      if (!active || !value) return;
      const saved = JSON.parse(value) as Partial<Registration>;
      if (idSchema.safeParse(saved.id).success && idSchema.safeParse(saved.sessionId).success) setStored(saved as Registration);
    }).catch(() => undefined);
    const subscription = Notifications.addNotificationResponseReceivedListener(setPending);
    void Notifications.getLastNotificationResponseAsync().then((value) => { if (active && value) setPending(value); }).catch(() => undefined);
    void Notifications.setNotificationCategoryAsync('temply.message', [
      { identifier: copyAction, buttonTitle: 'Copy code', options: { opensAppToForeground: true } },
      { identifier: 'OPEN_INBOX', buttonTitle: 'Open inbox', options: { opensAppToForeground: true } },
      { identifier: 'DISMISS', buttonTitle: 'Dismiss', options: { opensAppToForeground: false } },
    ]).catch(() => undefined);
    return () => { active = false; subscription.remove(); };
  }, []);

  const registerAfterArrival = useCallback(async (mode: 'arrival' | 'rotate') => {
    if (!client || !session || !projectId || running.current || !preferences.alerts) return;
    running.current = true;
    setBusy(true);
    try {
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('inbox', { name: 'Inbox', importance: Notifications.AndroidImportance.DEFAULT });
      }
      let permission = await Notifications.getPermissionsAsync();
      if (!permission.granted && mode === 'arrival') permission = await Notifications.requestPermissionsAsync();
      if (!permission.granted) {
        setFeedback('Notifications are off in system settings. You can still use Temply normally.');
        return;
      }
      const token = await Notifications.getExpoPushTokenAsync({ projectId });
      const updated = await client.registerDevice(token.data, Platform.OS as 'android' | 'ios');
      if (registration && registration.id !== updated.id) await client.revokeDevice(registration.id);
      const next = { id: updated.id, sessionId: session.id };
      await persist(next);
      setStored(next);
      setFeedback('Notifications are ready. Previews stay generic.');
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        await persist(null).catch(() => undefined);
        setStored(null);
      }
      setFeedback('Temply could not set up notifications. Try again after the next new message.');
    } finally { running.current = false; setBusy(false); }
  }, [client, session, preferences.alerts, registration]);

  const disable = useCallback(async () => {
    update({ alerts: false });
    setFeedback('Notifications are off.');
    if (client && registration) {
      try { await client.revokeDevice(registration.id); await persist(null); setStored(null); }
      catch { setFeedback('Alerts are off here. Temply could not revoke the saved device yet.'); }
    }
  }, [client, registration, update]);

  useEffect(() => {
    if (!preferences.alerts && registration) void disable();
  }, [preferences.alerts, registration, disable]);

  const toggle = useCallback(() => {
    if (preferences.alerts) void disable();
    else { update({ alerts: true }); setFeedback('Alerts are on. The phone prompt waits until a new message arrives.'); }
  }, [preferences.alerts, disable, update]);

  useEffect(() => {
    if (phase === 'connecting') return;
    const current = new Set(messages.map(({ id }) => id));
    if (!knownMessages.current) { knownMessages.current = current; return; }
    const hasNewMessage = messages.some(({ id }) => !knownMessages.current?.has(id));
    knownMessages.current = current;
    if (hasNewMessage && preferences.alerts && !preferences.onboardingComplete) pendingArrival.current = true;
    if (!preferences.onboardingComplete && !hasNewMessage) return;
    const arrivalReady = hasNewMessage || pendingArrival.current;
    if (!arrivalReady || firstArrivalHandled.current || !preferences.alerts || !available || !preferences.onboardingComplete) return;
    firstArrivalHandled.current = true;
    pendingArrival.current = false;
    void registerAfterArrival('arrival');
  }, [messages, phase, preferences.alerts, preferences.onboardingComplete, available, registerAfterArrival]);

  useEffect(() => {
    if (!registration) return;
    const token = Notifications.addPushTokenListener(() => { void registerAfterArrival('rotate'); });
    const resume = AppState.addEventListener('change', (state) => {
      if (state === 'active') void Notifications.getPermissionsAsync().then((permission) => {
        if (!permission.granted) void disable();
      }).catch(() => undefined);
    });
    return () => { token.remove(); resume.remove(); };
  }, [registration, registerAfterArrival, disable]);

  const inboxId = inbox?.id;
  useEffect(() => () => { tapCheck.current?.abort(); }, [inboxId]);

  useEffect(() => {
    if (!pending || !navigationReady || phase === 'connecting') return;
    const request = pending.notification.request;
    if (lastHandled.current === request.identifier) { setPending(null); return; }
    lastHandled.current = request.identifier;
    setPending(null);
    void Notifications.clearLastNotificationResponseAsync().catch(() => undefined);
    const data = request.content.data ?? {};
    const targetInbox = idSchema.safeParse(data.inboxId);
    const message = idSchema.safeParse(data.messageId);
    if (!client || !inbox || data.type !== 'temply.message' || !targetInbox.success || targetInbox.data !== inbox.id || !message.success) {
      if (data.type === 'temply.message') notify('This notification no longer belongs to an active inbox.', true);
      return;
    }
    if (pending.actionIdentifier === 'DISMISS') return;
    tapCheck.current?.abort();
    const controller = new AbortController();
    tapCheck.current = controller;
    const action = pending.actionIdentifier;
    void client.getMessage(inbox.id, message.data, controller.signal).then(async (detail) => {
      if (controller.signal.aborted) return;
      if (action === copyAction) {
        const code = findCodeCandidates(detail.bodyText, detail.otp)[0]?.value;
        if (code) {
          await Clipboard.setStringAsync(code);
          notify('Verification code copied.');
          router.push({ pathname: '/message/[id]', params: { id: detail.id } });
        } else {
          notify('There is no detected code in this message.', true);
          router.push({ pathname: '/message/[id]', params: { id: detail.id } });
        }
      } else {
        router.push({ pathname: '/message/[id]', params: { id: detail.id } });
      }
    }).catch(() => { if (!controller.signal.aborted) notify('This message is no longer available.', true); });
  }, [pending, navigationReady, phase, inbox, client, router, notify]);

  return <SettingsContext.Provider value={{
    enabled: preferences.alerts, registered: Boolean(registration), busy, available, feedback, toggle,
  }}>{children}</SettingsContext.Provider>;
}

export function usePushSettings() {
  const settings = useContext(SettingsContext);
  if (!settings) throw new Error('PushSettingsProvider is required');
  return settings;
}
