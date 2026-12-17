import { Alert, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { ActionButton, Panel, StatusText } from '@temply/ui';
import { Screen } from '../src/Screen';
import { useTheme } from '../src/theme';
import { useNativeMailbox } from '../src/mailbox';
import { usePreferences } from '../src/preferences';

export default function Expired() {
  const { palette } = useTheme();
  const mailbox = useNativeMailbox();
  const { value: preferences } = usePreferences();
  const router = useRouter();
  return <Screen title="Inbox expired">
    <Panel palette={palette}>
      <Text accessibilityElementsHidden style={{ color: palette.link, fontSize: 46, textAlign: 'center' }}>⌛</Text>
      <StatusText palette={palette} text="This address has expired. Its server-side access has ended. Create a fresh address when you’re ready." />
      <StatusText palette={palette} text={'Expired address: ' + (mailbox.expiredAddress ?? 'no active address')} />
      <ActionButton palette={palette} label="Get a new address" onPress={() => Alert.alert('Create a new address?', 'This starts a fresh inbox using your saved lifetime.', [
        { text: 'Cancel', style: 'cancel' }, { text: 'Create', onPress: () => { void mailbox.generate({ lifetimeSeconds: preferences.lifetimeSeconds }); } },
      ])} disabled={mailbox.busy} />
      <ActionButton palette={palette} label="Settings" onPress={() => router.replace('/(tabs)/settings')} />
    </Panel>
  </Screen>;
}
