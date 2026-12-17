import { Text } from 'react-native';
import { useRouter } from 'expo-router';
import { ActionButton, Panel, StatusText } from '@temply/ui';
import { Screen } from '../src/Screen';
import { useTheme } from '../src/theme';
import { useNativeMailbox } from '../src/mailbox';

export default function Expiring() {
  const { palette } = useTheme();
  const mailbox = useNativeMailbox();
  const router = useRouter();
  return <Screen title="Expiring soon">
    <Panel palette={palette}>
      <Text accessibilityElementsHidden style={{ color: palette.link, fontSize: 46, textAlign: 'center' }}>◷</Text>
      <StatusText palette={palette} text="Less than a minute remains. Extend by a server-approved 10 minutes, up to 24 hours total." />
      <StatusText palette={palette} text={'Last checked: ' + (mailbox.observedAt ? new Date(mailbox.observedAt).toLocaleTimeString() : 'not yet')} />
      <ActionButton palette={palette} label="Extend +10 minutes" onPress={() => router.push('/extend')} disabled={mailbox.busy} />
      <ActionButton palette={palette} label="Open inbox" onPress={() => router.replace('/(tabs)/inbox')} />
    </Panel>
  </Screen>;
}
