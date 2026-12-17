import { useEffect, useRef } from 'react';
import { Alert, Linking, Text } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActionButton, Panel, StatusText } from '@temply/ui';
import { idSchema } from '@temply/contracts';
import { Screen } from '../../src/Screen';
import { useTheme } from '../../src/theme';
import { useNativeMailbox } from '../../src/mailbox';
import { usePreferences } from '../../src/preferences';
import { findCodeCandidates } from '../../src/code-extraction';

export default function Message() {
  const { palette } = useTheme();
  const mailbox = useNativeMailbox();
  const { value: preferences } = usePreferences();
  const router = useRouter();
  const params = useLocalSearchParams();
  const parsed = idSchema.safeParse(params.id);
  const id = parsed.success ? parsed.data : undefined;
  const { inbox, open, closeMessage, busy } = mailbox;
  const tried = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!id || !inbox || busy) return;
    const key = inbox.id + ':' + id;
    if (tried.current === key) return;
    tried.current = key;
    void open(id);
  }, [id, inbox, busy, open]);
  useEffect(() => closeMessage, [closeMessage]);

  const message = mailbox.message?.id === id ? mailbox.message : null;
  const codes = message ? findCodeCandidates(message.bodyText, message.otp) : [];
  const links = message ? [...message.bodyText.matchAll(/https:\/\/[^\s<>"']+/g)].map((match) => match[0].replace(/[),.]+$/, '')).slice(0, 5) : [];
  const host = (link: string) => { try { return new URL(link).hostname; } catch { return 'Confirmation link'; } };
  function confirm() {
    Alert.alert('Delete this message?', 'Its contents and attachments will be removed.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => {
        void mailbox.removeMessage().then((done) => {
          if (done) {
            if (router.canGoBack()) router.back();
            else router.replace('/(tabs)/inbox');
          }
        });
      } },
    ]);
  }

  return <Screen title={message?.subject || 'Message'}>
    <Panel palette={palette}>
      {message ? <>
        <StatusText palette={palette} text={message.senderName || message.senderAddress || 'Unknown sender'} />
        {message.otp && <>
          <Text accessibilityLabel={'Verification code ' + message.otp.split('').join(' ')} selectable
            style={{ color: palette.ink, fontSize: 22, fontWeight: '800', letterSpacing: 2 }}>{message.otp.split('').join(' ')}</Text>
          <ActionButton label="Copy code" palette={palette} variant="primary"
            onPress={() => { if (message.otp) void mailbox.copy(message.otp); }} />
        </>}
        {codes.length > 1 && <ActionButton label={'Choose between ' + codes.length + ' codes'} palette={palette}
          onPress={() => router.push({ pathname: '/message/codes/[id]', params: { id: message.id } })} />}
        {preferences.useCase === 'signups' && links.length > 0 && <>
          <Text style={{ color: palette.ink, fontSize: 17, fontWeight: '700' }}>Confirmation links</Text>
          {links.map((link) => <ActionButton key={link} label={host(link) + ' · Open link'} palette={palette}
            onPress={() => Alert.alert('Open confirmation link?', host(link), [
              { text: 'Cancel', style: 'cancel' }, { text: 'Open', onPress: () => { void Linking.openURL(link).catch(() => undefined); } },
            ])} />)}
          {links.length === 1 && <ActionButton label="Copy confirmation link" palette={palette} onPress={() => { void mailbox.copy(links[0]); }} />}
        </>}
        <Text selectable style={{ color: palette.ink, fontSize: 16, lineHeight: 24 }}>
          {message.bodyText || 'This message has no plain text.'}
        </Text>
        {message.attachments.map((item) => <ActionButton key={item.id} label={'Share ' + item.filename}
          palette={palette} onPress={() => { void mailbox.share(item); }} />)}
        <ActionButton label="Delete message" palette={palette} variant="danger" onPress={confirm} disabled={busy} />
      </> : <>
        <StatusText palette={palette} text={mailbox.error ?? (busy || mailbox.phase === 'connecting' ? 'Opening message' : 'This message is unavailable.')} />
        {id && inbox && !busy && <ActionButton label="Try again" palette={palette} onPress={() => { void open(id); }} />}
      </>}
      {mailbox.notice && <StatusText palette={palette} text={mailbox.notice} />}
      {message && mailbox.error && <StatusText palette={palette} text={mailbox.error} issue />}
    </Panel>
  </Screen>;
}
