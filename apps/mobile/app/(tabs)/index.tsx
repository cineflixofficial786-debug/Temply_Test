import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ActionButton, Panel, StatusText } from '@temply/ui';
import { Screen } from '../../src/Screen';
import { useTheme } from '../../src/theme';
import { useNativeMailbox } from '../../src/mailbox';
import { usePreferences } from '../../src/preferences';

export default function Home() {
  const { palette } = useTheme();
  const mailbox = useNativeMailbox();
  const { value: preferences } = usePreferences();
  const router = useRouter();
  const [changeOpen, setChangeOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [domain, setDomain] = useState<string>();
  const { inbox, secondsLeft, busy } = mailbox;

  function changeAddress() {
    setDraft('');
    setDomain(inbox?.domainId);
    setChangeOpen(true);
  }

  function confirmDelete() {
    Alert.alert('Delete this inbox?', 'The address will stop receiving mail and its messages will be removed.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { void mailbox.removeInbox(); } },
    ]);
  }
  function createNewAddress() {
    Alert.alert('Create a new address?', 'This replaces the current address. Its existing messages will no longer be available.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Create new', style: 'destructive', onPress: () => { void mailbox.generate({ lifetimeSeconds: preferences.lifetimeSeconds }); } },
    ]);
  }

  const ready = mailbox.phase === 'ready';
  const expiry = secondsLeft === null ? null : Math.floor(secondsLeft / 60) + ':' + String(secondsLeft % 60).padStart(2, '0');

  return <Screen title="Temporary email">
    <Panel palette={palette}>
      <Text style={{ color: palette.ink, fontSize: 17, fontWeight: '700' }}>Your address</Text>
      {inbox
        ? <Pressable accessibilityRole="button" accessibilityLabel="Copy your inbox address" onPress={() => { void mailbox.copy(inbox.address); }} style={{ minHeight: 48, justifyContent: 'center' }}>
            <Text selectable style={{ color: palette.ink, fontSize: 17, lineHeight: 25, fontWeight: '700' }}>{inbox.address}</Text>
          </Pressable>
        : <StatusText palette={palette} text={mailbox.phase === 'connecting' ? 'Connecting to Temply' : 'No active address'} />}
      {inbox && expiry && <View style={{ alignItems: 'center', paddingVertical: 10 }}>
        <View accessibilityRole="progressbar" accessibilityLabel={'Inbox expires in ' + expiry}
          style={{ width: 148, height: 148, borderRadius: 80, borderWidth: 6,
            borderColor: (secondsLeft ?? 0) < 60 ? '#D97706' : '#4F46E5', borderTopColor: 'transparent',
            alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: palette.ink, fontSize: 28, lineHeight: 36, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{expiry}</Text>
          <Text style={{ color: palette.muted, fontSize: 13 }}>remaining</Text>
        </View>
      </View>}
      {inbox && <Text style={{ color: palette.success, fontSize: 12, fontWeight: '800', letterSpacing: 1, textAlign: 'center' }}>ACTIVE</Text>}
      {inbox && secondsLeft !== null && secondsLeft < 60 && secondsLeft > 0 && <Text style={{ color: '#A15C00', fontSize: 15, lineHeight: 22, fontWeight: '700' }}>Expiring soon · extend by 10 minutes</Text>}
      {inbox && preferences.expiringAlerts && secondsLeft !== null && secondsLeft < 60 && secondsLeft > 0 && <Text accessibilityRole="alert" style={{ color: palette.ink, fontSize: 14, lineHeight: 21 }}>Reminder on · this inbox will expire shortly.</Text>}
      {inbox && secondsLeft !== null && secondsLeft < 60 && secondsLeft > 0 && <ActionButton label="Expiring-soon details" palette={palette} onPress={() => router.push('/expiring')} />}
      {!inbox && mailbox.error?.includes('expired') && <ActionButton label="View expired inbox" palette={palette} onPress={() => router.push('/expired')} />}
      {inbox && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <ActionButton label="Copy" onPress={() => { void mailbox.copy(inbox.address); }} palette={palette} variant="primary" disabled={busy} style={{ flexGrow: 1 }} />
        <ActionButton label="Refresh" onPress={() => { void mailbox.refresh(); }} palette={palette} disabled={busy} style={{ flexGrow: 1 }} />
        <ActionButton label="Change" onPress={changeAddress} palette={palette} disabled={busy} style={{ flexGrow: 1 }} />
        <ActionButton label="Delete" onPress={confirmDelete} palette={palette} variant="danger" disabled={busy} style={{ flexGrow: 1 }} />
      </View>}
      {inbox ? <ActionButton label={preferences.useCase === 'shopping' ? 'Keep receipt mail · +10 min' : 'Extend time · +10 min'} onPress={() => router.push('/extend')} palette={palette} disabled={busy} />
        : ready ? <ActionButton label="Generate address" onPress={createNewAddress} palette={palette} variant="primary" disabled={busy} />
          : <ActionButton label="Retry connection" onPress={() => { void mailbox.refresh(); }} palette={palette} disabled={busy || !mailbox.configured} />}
      {!mailbox.configured && <StatusText palette={palette} issue text="The inbox service is unavailable." />}
      {mailbox.error && <StatusText palette={palette} issue text={mailbox.error} />}
      {mailbox.notice && <StatusText palette={palette} text={mailbox.notice} />}
    </Panel>

    <ActionButton label="Open inbox" onPress={() => router.push('/(tabs)/inbox')} palette={palette} disabled={!inbox} />
      <StatusText palette={palette} text={preferences.useCase === 'codes' ? 'Verification codes are highlighted and easy to copy.'
        : preferences.useCase === 'signups' ? 'Confirmation links are surfaced in message details.'
          : preferences.useCase === 'shopping' ? 'Receipt mail stays until the timer ends; extend up to 24 hours total.'
            : 'Quiet mode: messages arrive without extra emphasis.'} />

    <Modal visible={changeOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setChangeOpen(false)}>
      <SafeAreaView style={{ flex: 1, backgroundColor: palette.background }}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 14 }}>
            <Text accessibilityRole="header" style={{ color: palette.ink, fontSize: 26, fontWeight: '700' }}>Change address</Text>
            <StatusText palette={palette} text="Changing the address closes the current inbox." />
            <Text style={{ color: palette.ink, fontWeight: '700' }}>Domain</Text>
            {mailbox.domains.map((item) => <ActionButton key={item.id} label={item.hostname} palette={palette}
              variant={domain === item.id ? 'primary' : 'secondary'} onPress={() => setDomain(item.id)} />)}
            <Text style={{ color: palette.ink, fontWeight: '700' }}>Custom name</Text>
            <TextInput accessibilityLabel="Custom address name" value={draft} onChangeText={setDraft}
              autoCapitalize="none" autoCorrect={false} maxLength={64} placeholder="Leave blank for a random name"
              placeholderTextColor={palette.muted} style={{ minHeight: 44, borderWidth: 1, borderColor: palette.control,
                color: palette.ink, backgroundColor: palette.surface, borderRadius: 12, paddingHorizontal: 12 }} />
            {mailbox.error && <StatusText palette={palette} issue text={mailbox.error} />}
            <ActionButton label="Change address" palette={palette} variant="primary" disabled={busy} onPress={() => {
              void mailbox.change({ domainId: domain, localPart: draft.trim() || undefined, lifetimeSeconds: preferences.lifetimeSeconds }).then((done) => {
                if (done) setChangeOpen(false);
              });
            }} />
            <ActionButton label="Cancel" palette={palette} onPress={() => setChangeOpen(false)} />
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  </Screen>;
}
