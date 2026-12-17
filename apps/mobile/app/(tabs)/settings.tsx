import { Alert, Switch, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ActionButton, Panel, StatusText } from '@temply/ui';
import { Screen } from '../../src/Screen';
import { useTheme } from '../../src/theme';
import { usePreferences } from '../../src/preferences';
import type { UseCase } from '../../src/preferences';
import { usePushSettings } from '../../src/notifications';
import { useNativeMailbox } from '../../src/mailbox';

const cases: { id: UseCase; label: string }[] = [
  { id: 'codes', label: 'Verification codes' }, { id: 'signups', label: 'Sign-ups & confirmations' },
  { id: 'shopping', label: 'Shopping & receipts' }, { id: 'browsing', label: 'Just browsing' },
];
const times = [{ value: 600, label: '10 min' }, { value: 1800, label: '30 min' }, { value: 3600, label: '60 min' }, { value: 7200, label: '2 hours' }] as const;

function SettingSwitch({ label, value, onChange, palette }: { label: string; value: boolean; onChange(value: boolean): void; palette: ReturnType<typeof useTheme>['palette'] }) {
  return <View style={{ minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
    <Text style={{ color: palette.ink, flex: 1, fontSize: 15, lineHeight: 22 }}>{label}</Text>
    <Switch value={value} onValueChange={onChange} accessibilityLabel={label} />
  </View>;
}

export default function Settings() {
  const { palette, appearance, choose } = useTheme();
  const { value, update } = usePreferences();
  const push = usePushSettings();
  const mailbox = useNativeMailbox();
  const router = useRouter();
  return <Screen title="Settings">
    <Panel palette={palette}>
      <Text style={{ color: palette.ink, fontSize: 18, fontWeight: '800' }}>Your default setup</Text>
      <StatusText palette={palette} text="These choices tune the next inbox. Your current inbox keeps its server expiry." />
      <Text style={{ color: palette.ink, fontWeight: '700' }}>Use case</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {cases.map(({ id, label }) => <ActionButton key={id} palette={palette} label={label} variant={value.useCase === id ? 'primary' : 'secondary'}
          onPress={() => update({ useCase: id, emphasizeCodes: id !== 'browsing', onboardingStarted: true })} style={{ flexGrow: 1 }} />)}
      </View>
      <Text style={{ color: palette.ink, fontWeight: '700' }}>New inbox lifetime</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {times.map(({ value: seconds, label }) => <ActionButton key={seconds} palette={palette} label={label}
          variant={value.lifetimeSeconds === seconds ? 'primary' : 'secondary'} onPress={() => update({ lifetimeSeconds: seconds })} style={{ flexGrow: 1 }} />)}
      </View>
      <Text style={{ color: palette.ink, fontWeight: '700' }}>Appearance</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(['system', 'light', 'dark'] as const).map((mode) => <ActionButton key={mode} palette={palette}
          label={mode[0].toUpperCase() + mode.slice(1)} variant={appearance === mode ? 'primary' : 'secondary'}
          onPress={() => choose(mode)} style={{ flexGrow: 1 }} />)}
      </View>
      <ActionButton palette={palette} label="Change first-open choices" onPress={() => update({ onboardingComplete: false })} />
    </Panel>
    <Panel palette={palette}>
      <Text style={{ color: palette.ink, fontSize: 18, fontWeight: '800' }}>Notifications</Text>
      <StatusText palette={palette} text="The phone permission prompt waits until a new message arrives. Notification previews stay generic." />
      <SettingSwitch palette={palette} label="Notify me when mail arrives" value={value.alerts} onChange={push.toggle} />
      <SettingSwitch palette={palette} label="Expiring-soon reminder" value={value.expiringAlerts} onChange={(expiringAlerts) => update({ expiringAlerts })} />
      <StatusText palette={palette} text={push.registered ? 'This device is registered for alerts.' : push.available ? 'This device registers after the first new message.' : 'Push delivery is not configured for this build.'} />
      {push.feedback && <StatusText palette={palette} text={push.feedback} />}
      <ActionButton palette={palette} label="Preview code notification" onPress={() => router.push('/notification-preview')} />
    </Panel>
    <Panel palette={palette}>
      <Text style={{ color: palette.ink, fontSize: 18, fontWeight: '800' }}>Inbox behavior</Text>
      <SettingSwitch palette={palette} label="Emphasize verification codes" value={value.emphasizeCodes} onChange={(emphasizeCodes) => update({ emphasizeCodes })} />
      <SettingSwitch palette={palette} label="Auto-clear copied codes after 60 seconds" value={value.clipboardAutoClear} onChange={(clipboardAutoClear) => update({ clipboardAutoClear })} />
      <StatusText palette={palette} text="Inbox lifetime can extend in 10-minute steps, up to 24 hours total." />
    </Panel>
    <Panel palette={palette}>
      <Text accessibilityRole="header" style={{ color: palette.ink, fontSize: 18, fontWeight: '800' }}>Mail and privacy</Text>
      <StatusText palette={palette} text="Temply receives mail only. Messages are processed on the server and removed under the configured retention rules. Copying content moves it outside Temply." />
      <ActionButton palette={palette} label="Offline state" onPress={() => router.push('/offline')} />
    </Panel>
    <ActionButton palette={palette} label="End this guest session" variant="danger" disabled={mailbox.busy} onPress={() => Alert.alert(
      'End this session?', 'This revokes the guest credential and closes access to its inbox.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'End session', style: 'destructive', onPress: () => {
          void mailbox.revokeSession().then((done) => {
            if (done) { update({ onboardingComplete: false, onboardingStarted: false }); void mailbox.refresh(); }
          });
        } },
      ])} />
  </Screen>;
}
