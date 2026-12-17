import { Text } from 'react-native';
import { useRouter } from 'expo-router';
import { ActionButton, Panel, StatusText } from '@temply/ui';
import { Screen } from '../src/Screen';
import { useTheme } from '../src/theme';
import { useNativeMailbox } from '../src/mailbox';

export default function ExtendInbox() {
  const { palette } = useTheme();
  const mailbox = useNativeMailbox();
  const router = useRouter();
  return <Screen title="Extend inbox">
    <Panel palette={palette}>
      <Text style={{ color: palette.ink, fontSize: 18, fontWeight: '800' }}>Add 10 minutes</Text>
      <StatusText palette={palette} text="Each extension adds exactly 600 seconds from the current server expiry. Total lifetime stops at 24 hours." />
      <StatusText palette={palette} text={mailbox.secondsLeft === null ? 'No active inbox.' : `Current time remaining: ${Math.floor(mailbox.secondsLeft / 60)}:${String(mailbox.secondsLeft % 60).padStart(2, '0')}`} />
      {mailbox.error && <StatusText palette={palette} text={mailbox.error} issue />}
      <ActionButton palette={palette} label="Extend by 10 minutes" variant="primary" disabled={!mailbox.inbox || mailbox.busy}
        onPress={() => { void mailbox.extend().then((done) => { if (done) router.back(); }); }} />
      <ActionButton palette={palette} label="Cancel" onPress={() => router.back()} />
    </Panel>
  </Screen>;
}
