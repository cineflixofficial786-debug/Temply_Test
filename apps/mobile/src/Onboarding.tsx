import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActionButton, Panel, StatusText } from '@temply/ui';
import { useNativeMailbox } from './mailbox';
import { usePreferences } from './preferences';
import type { Appearance, InboxLifetime, UseCase } from './preferences';
import { useTheme } from './theme';

type Step = 'welcome' | 'usecase' | 'affirm' | 'timer' | 'notify' | 'theme' | 'ready';
const steps: Step[] = ['welcome', 'usecase', 'affirm', 'timer', 'notify', 'theme', 'ready'];
const useCases: { id: UseCase; title: string; detail: string; echo: string }[] = [
  { id: 'codes', title: 'Verification codes', detail: 'Codes are detected and highlighted, with one-tap copy.', echo: 'Verification codes it is — we’ll put codes one tap away.' },
  { id: 'signups', title: 'Sign-ups & confirmations', detail: 'Confirmation links surface near the top of each message.', echo: 'Sign-ups and confirmations — we’ll keep links easy to find.' },
  { id: 'shopping', title: 'Shopping & receipts', detail: 'Order mail stays readable until expiry; extend up to 24 hours total.', echo: 'Shopping and receipts — your mail stays until its timer ends.' },
  { id: 'browsing', title: 'Just browsing', detail: 'A quiet inbox with nothing emphasized.', echo: 'Just browsing — a quiet inbox, ready when you are.' },
];
const lifetimes: { value: InboxLifetime; title: string; detail: string }[] = [
  { value: 600, title: '10 minutes', detail: 'Quick' }, { value: 1800, title: '30 minutes', detail: 'Short' },
  { value: 3600, title: '60 minutes', detail: 'Classic' }, { value: 7200, title: '2 hours', detail: 'Relaxed' },
];
const appearances: { value: Appearance; title: string; detail: string }[] = [
  { value: 'light', title: 'Light', detail: 'Calm paper surfaces' },
  { value: 'dark', title: 'Dark', detail: 'The Indigo Vault look' },
  { value: 'system', title: 'System', detail: 'Follow your phone' },
];

export function Onboarding() {
  const { value: preferences, update } = usePreferences();
  const { palette, choose } = useTheme();
  const mailbox = useNativeMailbox();
  const [step, setStep] = useState<Step>('welcome');
  const [selectedUseCase, setSelectedUseCase] = useState<UseCase | null>(
    preferences.onboardingStarted ? preferences.useCase : null,
  );
  const [reduceMotion, setReduceMotion] = useState(false);
  const motion = useRef(new Animated.Value(1)).current;
  const generating = useRef(false);
  const mailboxRef = useRef(mailbox);
  mailboxRef.current = mailbox;
  const selected = useCases.find(({ id }) => id === selectedUseCase) ?? useCases[0];

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => { if (active) setReduceMotion(enabled); });
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { active = false; listener.remove(); };
  }, []);

  useEffect(() => {
    if (step !== 'ready' || mailbox.phase !== 'ready' || mailbox.inbox || !mailbox.domains.length || generating.current) return;
    generating.current = true;
    void mailboxRef.current.generate({ lifetimeSeconds: preferences.lifetimeSeconds }).finally(() => { generating.current = false; });
  }, [step, mailbox.phase, mailbox.inbox?.id, mailbox.domains.length, preferences.lifetimeSeconds]);

  function move(next: Step) {
    setStep(next);
    motion.setValue(0);
    if (reduceMotion) motion.setValue(1);
    else Animated.spring(motion, { toValue: 1, stiffness: 250, damping: 26, mass: 0.8, useNativeDriver: true }).start();
  }
  function skip() {
    setSelectedUseCase('codes');
    update({ useCase: 'codes', lifetimeSeconds: 3600, alerts: true, appearance: 'dark', emphasizeCodes: true, onboardingStarted: true });
    move('ready');
  }
  function next() {
    const index = steps.indexOf(step);
    if (step === 'usecase' && !selectedUseCase) return;
    if (index >= 0 && index < steps.length - 1) move(steps[index + 1]);
  }
  function back() {
    const index = steps.indexOf(step);
    if (index > 0) move(steps[index - 1]);
  }
  function selectUseCase(value: UseCase) {
    setSelectedUseCase(value);
    update({ useCase: value, emphasizeCodes: value !== 'browsing', onboardingStarted: true });
  }

  const title = (text: string) => <Text accessibilityRole="header" style={{ color: palette.ink, fontSize: 32, lineHeight: 39, fontWeight: '800' }}>{text}</Text>;
  const body = (text: string) => <Text style={{ color: palette.muted, fontSize: 16, lineHeight: 24 }}>{text}</Text>;
  const option = (label: string, detail: string, isSelected: boolean, onPress: () => void, role: 'radio' | 'button' = 'radio') => (
    <Pressable key={label} accessibilityRole={role} accessibilityState={{ selected: isSelected }} onPress={onPress}
      style={{ minHeight: 60, borderRadius: 18, borderWidth: 1, borderColor: isSelected ? '#4F46E5' : palette.line,
        backgroundColor: isSelected ? '#4F46E5' : palette.surface, padding: 14, gap: 5, justifyContent: 'center' }}>
      <Text style={{ color: isSelected ? '#FFFFFF' : palette.ink, fontSize: 16, lineHeight: 23, fontWeight: '700' }}>{label}</Text>
      <Text style={{ color: isSelected ? '#F0EEFF' : palette.muted, fontSize: 14, lineHeight: 20 }}>{detail}</Text>
    </Pressable>
  );
  const top = (canBack = true) => <View style={{ flexDirection: 'row', justifyContent: 'space-between', minHeight: 44, alignItems: 'center' }}>
    {canBack ? <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={back} style={{ minWidth: 48, minHeight: 44, justifyContent: 'center' }}>
      <Text style={{ color: palette.ink, fontSize: 24 }}>‹</Text></Pressable> : <View style={{ width: 48 }} />}
    <Text style={{ color: palette.muted, fontSize: 13, fontWeight: '700', letterSpacing: 1 }}>TEMPLY</Text>
    {step !== 'ready' ? <Pressable accessibilityRole="button" onPress={skip} style={{ minWidth: 48, minHeight: 44, justifyContent: 'center', alignItems: 'flex-end' }}>
      <Text style={{ color: palette.link, fontSize: 15, fontWeight: '700' }}>Skip</Text></Pressable> : <View style={{ width: 48 }} />}
  </View>;
  const primary = (label: string, onPress: () => void, disabled = false) => <ActionButton palette={palette} label={label} variant="primary" onPress={onPress} disabled={disabled} style={{ minHeight: 54, borderRadius: 28 }} />;

  return <SafeAreaView style={{ flex: 1, backgroundColor: palette.background }}>
    <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 22, paddingTop: 8, paddingBottom: 28, gap: 18 }} keyboardShouldPersistTaps="handled">
      {top(step !== 'welcome' && step !== 'ready')}
      <Animated.View style={{ flex: 1, gap: 18, opacity: motion, transform: [{ translateY: motion.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }}>
        {step === 'welcome' && <>
          <View className="flex-1" style={{ flex: 1, justifyContent: 'center', gap: 18, paddingVertical: 26 }}>
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ alignItems: 'center', padding: 16 }}>
              <View style={{ width: 120, height: 120, borderRadius: 38, backgroundColor: '#4F46E5', alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: '#FFFFFF', fontSize: 54 }}>✉</Text>
              </View>
            </View>
            {title('A private inbox, ready in seconds.')}
            {body('A disposable address that expires with its timer. No sign-up, nothing to install.')}
            <Panel palette={palette}><StatusText palette={palette} text="Four quick choices — or skip straight to your inbox." /></Panel>
          </View>
          {primary('Begin', next)}
        </>}
        {step === 'usecase' && <>
          {title('What will you use it for?')}{body('Pick one — it tunes your inbox. You can change this anytime in Settings.')}
          <View accessibilityRole="radiogroup" accessibilityLabel="Use case" style={{ gap: 10 }}>
            {useCases.map((item) => option(item.title, item.id === selectedUseCase ? item.detail : 'Choose to see how Temply adapts.',
              item.id === selectedUseCase, () => selectUseCase(item.id)))}
          </View>
          {body("Your choice won't limit any features.")}
          {primary('Continue', next, !selectedUseCase)}
        </>}
        {step === 'affirm' && <>
          {title('Good choice.')}{body(selected.echo)}
          <Panel palette={palette}>
            <Text accessibilityLabel="Verification code, four eight two, nine one three" style={{ color: palette.link, fontSize: 24, fontWeight: '800', letterSpacing: 2 }}>482 913</Text>
            <Text style={{ color: palette.ink, fontSize: 18, fontWeight: '700' }}>60:00 · Deletes itself at zero</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {['Private', 'No sign-up', 'Receive-only'].map((chip) => <Text key={chip} style={{ color: palette.ink, backgroundColor: palette.neutral, borderRadius: 18, overflow: 'hidden', paddingHorizontal: 12, paddingVertical: 8 }}>{chip}</Text>)}
            </View>
          </Panel>
          {primary('Continue', next)}
        </>}
        {step === 'timer' && <>
          {title('How long should your inbox live?')}{body('It deletes itself at zero. You can extend in 10-minute steps up to 24 hours total.')}
          <View accessibilityRole="radiogroup" accessibilityLabel="Inbox lifetime" style={{ gap: 10 }}>
            {lifetimes.map(({ value, title: label, detail }) => option(label, detail, preferences.lifetimeSeconds === value,
              () => update({ lifetimeSeconds: value })))}
          </View>
          {primary('Continue', next)}
        </>}
        {step === 'notify' && <>
          {title('Never miss a code.')}{body('A few things to know before you choose:')}
          <Panel palette={palette}>
            {['Mail deletes when the timer ends', 'No sign-up or account', 'Codes stay in the inbox until you copy them'].map((item) => <StatusText key={item} palette={palette} text={'✓  ' + item} />)}
          </Panel>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
            <Text style={{ flex: 1, color: palette.ink, fontSize: 16, lineHeight: 23, fontWeight: '700' }}>Notify me when mail arrives</Text>
            <Switch value={preferences.alerts} onValueChange={(alerts) => update({ alerts })} accessibilityLabel="Mail alerts" />
          </View>
          <Panel palette={palette}><Text style={{ color: palette.ink, fontWeight: '700' }}>Temply · New mail</Text>
            <StatusText palette={palette} text="Your inbox has a new message." />
            <View style={{ flexDirection: 'row', gap: 10 }}><Text style={{ color: palette.link }}>Copy code</Text><Text style={{ color: palette.link }}>Open inbox</Text></View>
          </Panel>
          {body('Your phone will ask about notifications only after the first message arrives.')}
          {primary('Continue', next)}
        </>}
        {step === 'theme' && <>
          {title('Light or dark?')}{body('Your choice applies across Temply and can be changed later.')}
          <View accessibilityRole="radiogroup" accessibilityLabel="Theme" style={{ gap: 10 }}>
            {appearances.map(({ value, title: label, detail }) => option(label, detail, preferences.appearance === value, () => choose(value)))}
          </View>
          {primary('Continue', next)}
        </>}
        {step === 'ready' && <>
          {title('Your inbox is ready.')}{body('Set up just the way you asked:')}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {[selected.title, lifetimes.find(({ value }) => value === preferences.lifetimeSeconds)?.title ?? '60 minutes',
              preferences.alerts ? 'Code alerts on' : 'Code alerts off', `${preferences.appearance[0].toUpperCase()}${preferences.appearance.slice(1)} theme`].map((item) =>
              <Text key={item} style={{ color: palette.ink, backgroundColor: palette.neutral, borderRadius: 18, overflow: 'hidden', paddingHorizontal: 12, paddingVertical: 8 }}>{item}</Text>)}
          </View>
          <Panel palette={palette}>
            <Text style={{ color: palette.muted, fontWeight: '700', letterSpacing: 1 }}>YOUR ADDRESS · READY</Text>
            {mailbox.inbox ? <Text selectable accessibilityLabel={'Your generated address ' + mailbox.inbox.address}
              style={{ color: palette.ink, fontSize: 21, lineHeight: 30, fontWeight: '800' }}>{mailbox.inbox.address}</Text>
              : <StatusText palette={palette} text={mailbox.busy ? 'Preparing your private address…' : mailbox.error ?? 'Connect to create your address.'} issue={!mailbox.busy} />}
            {mailbox.inbox && <StatusText palette={palette} text={'Server expiry: ' + new Date(mailbox.inbox.expiresAt).toLocaleTimeString()} />}
            <StatusText palette={palette} text="The timer starts when this address is created. Opening the inbox does not reset it." />
          </Panel>
          {mailbox.notice && <StatusText palette={palette} text={mailbox.notice} />}
          {primary(mailbox.inbox ? 'Open my inbox' : 'Retry address setup', () => {
            if (!mailbox.inbox) {
              generating.current = true;
              void mailboxRef.current.generate({ lifetimeSeconds: preferences.lifetimeSeconds }).finally(() => { generating.current = false; });
              return;
            }
            update({ onboardingComplete: true, onboardingStarted: true });
          }, mailbox.busy)}
          <Pressable accessibilityRole="button" onPress={() => move('welcome')} style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: palette.link, fontSize: 15, fontWeight: '700' }}>Change choices</Text>
          </Pressable>
          {mailbox.error && <StatusText palette={palette} issue text={mailbox.error} />}
        </>}
      </Animated.View>
    </ScrollView>
  </SafeAreaView>;
}
