import { useEffect } from 'react';
import { Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActionButton, Panel, StatusText } from '@temply/ui';
import { idSchema } from '@temply/contracts';
import { Screen } from '../../../src/Screen';
import { useTheme } from '../../../src/theme';
import { useNativeMailbox } from '../../../src/mailbox';
import { findCodeCandidates } from '../../../src/code-extraction';

export default function MultipleCodes() {
  const { palette } = useTheme();
  const mailbox = useNativeMailbox();
  const router = useRouter();
  const param = useLocalSearchParams();
  const parsed = idSchema.safeParse(param.id);
  const id = parsed.success ? parsed.data : undefined;
  useEffect(() => { if (id && mailbox.inbox && mailbox.message?.id !== id) void mailbox.open(id); }, [id, mailbox.inbox?.id, mailbox.message?.id]);
  const message = mailbox.message?.id === id ? mailbox.message : null;
  const candidates = message ? findCodeCandidates(message.bodyText, message.otp) : [];
  return <Screen title="Choose a code">
    <StatusText palette={palette} text="Only the code you choose will be copied." />
    {message ? <>
      {candidates.length ? candidates.map(({ value, reason }) => <Panel key={value} palette={palette}>
        <Text accessibilityLabel={'Code ' + value.split('').join(' ')} style={{ color: palette.ink, fontSize: 26, lineHeight: 34, fontWeight: '800', letterSpacing: 3 }}>{value.split('').join(' ')}</Text>
        <StatusText palette={palette} text={reason} />
        <ActionButton palette={palette} label="Copy this code" variant="primary" onPress={() => {
          void mailbox.copy(value); router.back();
        }} />
      </Panel>) : <StatusText palette={palette} text="No verification codes were found." />}
      <ActionButton palette={palette} label="Copy full message" onPress={() => {
        void mailbox.copy(message.bodyText); router.back();
      }} />
    </> : <StatusText palette={palette} text={mailbox.error ?? 'Loading message…'} />}
    <View><ActionButton palette={palette} label="Back to message" onPress={() => router.back()} /></View>
  </Screen>;
}
