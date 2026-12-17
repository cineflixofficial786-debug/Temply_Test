import { Text } from 'react-native';
import { useRouter } from 'expo-router';
import { ActionButton, Panel, StatusText } from '@temply/ui';
import { Screen } from '../src/Screen';
import { useTheme } from '../src/theme';
import { useNativeMailbox } from '../src/mailbox';

export default function NotificationPreview() {
  const { palette } = useTheme();
  const mailbox = useNativeMailbox();
  const router = useRouter();
  return <Screen title="Code notification">
    <StatusText palette={palette} text="Preview only. Real notifications contain no message body or code; actions fetch authorized content after you open the app." />
    <Panel palette={palette}>
      <Text style={{ color: palette.muted, fontSize: 12, fontWeight: '800', letterSpacing: 1 }}>TEMPLY · NOW</Text>
      <Text style={{ color: palette.ink, fontSize: 18, fontWeight: '800' }}>New mail is ready</Text>
      <StatusText palette={palette} text="Your inbox has a new message." />
      <StatusText palette={palette} text="The actual notification contains no code. Copy code fetches it after you open Temply." />
      <ActionButton palette={palette} label="Copy code" variant="primary" disabled={!mailbox.message?.otp}
        onPress={() => { if (mailbox.message?.otp) void mailbox.copy(mailbox.message.otp); }} />
      <ActionButton palette={palette} label="Open inbox" onPress={() => router.replace('/(tabs)/inbox')} />
      <ActionButton palette={palette} label="Dismiss" onPress={() => router.back()} />
    </Panel>
  </Screen>;
}
