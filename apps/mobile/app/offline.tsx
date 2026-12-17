import { useRouter } from 'expo-router';
import { ActionButton, Panel, StatusText } from '@temply/ui';
import { Screen } from '../src/Screen';
import { useTheme } from '../src/theme';
import { useNativeMailbox } from '../src/mailbox';

export default function Offline() {
  const { palette } = useTheme();
  const mailbox = useNativeMailbox();
  const router = useRouter();
  const time = mailbox.secondsLeft === null ? '—' : `${Math.floor(mailbox.secondsLeft / 60)}:${String(mailbox.secondsLeft % 60).padStart(2, '0')}`;
  return <Screen title="You’re offline">
    <Panel palette={palette}>
      <StatusText palette={palette} text={mailbox.messages.length ? `${mailbox.messages.length} cached message(s) · may be out of date` : 'No cached messages are available.'} />
      <StatusText palette={palette} text={'Server-truth timer from last sync: ' + time} />
      {mailbox.error && <StatusText palette={palette} text={mailbox.error} issue />}
      <ActionButton palette={palette} label="Retry connection" variant="primary" disabled={mailbox.busy}
        onPress={() => { void mailbox.refresh(); router.replace('/(tabs)/inbox'); }} />
    </Panel>
  </Screen>;
}
