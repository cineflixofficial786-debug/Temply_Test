import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { ActionButton, Panel, StatusText } from '@temply/ui';
import { useTheme } from '../../src/theme';
import { useNativeMailbox } from '../../src/mailbox';
import { nativeApiClient } from '../../src/mailbox';
import { usePreferences } from '../../src/preferences';

type RowItem = { id: string; subject: string; senderName: string | null; senderAddress: string | null; readAt: string | null; receivedAt: string; attachmentCount: number };
function MailRow({ item, inboxId, emphasized, palette, open, copy }: { item: RowItem; inboxId: string; emphasized: boolean; palette: ReturnType<typeof useTheme>['palette']; open(): void; copy(value: string): void }) {
  const [code, setCode] = useState<string | null>(null);
  const [snippet, setSnippet] = useState('');
  const entry = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (!active) return;
      if (reduced) entry.setValue(1);
      else Animated.spring(entry, { toValue: 1, stiffness: 240, damping: 24, useNativeDriver: true }).start();
    });
    return () => { active = false; };
  }, [entry]);
  useEffect(() => {
    let active = true;
    if (nativeApiClient) void nativeApiClient.getMessage(inboxId, item.id)
      .then((detail) => { if (active) { setCode(emphasized ? detail.otp : null); setSnippet(detail.bodyText.replace(/\s+/g, ' ').trim().slice(0, 100)); } })
      .catch(() => undefined);
    return () => { active = false; };
  }, [emphasized, inboxId, item.id]);
  return <Animated.View style={{ opacity: entry, transform: [{ translateY: entry.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }] }}>
    <Pressable accessibilityRole="button" accessibilityLabel={'Open ' + (item.subject || 'message')} onPress={open}
      style={({ pressed }) => ({ padding: 14, gap: 5, minHeight: 64, backgroundColor: palette.surface, borderColor: palette.line,
        borderWidth: 1, borderRadius: 16, opacity: pressed ? 0.82 : 1 })}>
    <Text style={{ color: palette.ink, fontSize: 16, fontWeight: item.readAt ? '500' : '700' }}>{item.subject || 'No subject'}</Text>
    <Text style={{ color: palette.muted, fontSize: 14 }}>{item.senderName || item.senderAddress || 'Unknown sender'}</Text>
    {!!snippet && <Text numberOfLines={2} style={{ color: palette.muted, fontSize: 14, lineHeight: 20 }}>{snippet}</Text>}
    <Text style={{ color: palette.muted, fontSize: 12 }}>{new Date(item.receivedAt).toLocaleTimeString()}</Text>
    {!!code && <Pressable accessibilityRole="button" accessibilityLabel={'Copy code ' + code.split('').join(' ')} onPress={(event) => { event.stopPropagation(); copy(code); }} style={{ minHeight: 44, justifyContent: 'center' }}>
      <Text style={{ color: palette.link, fontSize: 14, fontWeight: '800' }}>CODE · {code}</Text></Pressable>}
    {item.attachmentCount > 0 && <Text style={{ color: palette.link, fontSize: 14 }}>{item.attachmentCount} {item.attachmentCount === 1 ? 'attachment' : 'attachments'}</Text>}
    </Pressable>
  </Animated.View>;
}

export default function Inbox() {
  const { palette } = useTheme();
  const mailbox = useNativeMailbox();
  const { value: preferences } = usePreferences();
  const { refresh } = mailbox;
  const router = useRouter();
  useFocusEffect(useCallback(() => { void refresh(true); }, [refresh]));

  return <SafeAreaView edges={['left', 'right']} style={{ flex: 1, backgroundColor: palette.background }}>
    <FlatList data={mailbox.messages} keyExtractor={({ id }) => id} contentContainerStyle={{ padding: 18, gap: 12 }}
      refreshControl={<RefreshControl refreshing={mailbox.busy} onRefresh={() => { void refresh(); }} tintColor={palette.link} />}
      ListHeaderComponent={<View style={{ gap: 8, marginBottom: 8 }}>
        <Text accessibilityRole="header" style={{ color: palette.ink, fontSize: 28, fontWeight: '700' }}>Incoming mail</Text>
        {mailbox.error && <StatusText palette={palette} text={mailbox.error} issue />}
        {mailbox.inbox && <StatusText palette={palette} text={mailbox.inbox.address} />}
      </View>}
      ListEmptyComponent={<Panel palette={palette}><StatusText palette={palette} text={
        mailbox.phase === 'connecting' ? 'Connecting to Temply'
          : mailbox.inbox ? 'Waiting for incoming messages' : 'No active inbox'
      } />{mailbox.inbox && <ActionButton label="Waiting state" palette={palette} onPress={() => router.push('/waiting')} />}
        {mailbox.phase === 'unavailable' && <ActionButton label="Offline and retry" palette={palette} onPress={() => router.push('/offline')} />}</Panel>}
      renderItem={({ item }) => <MailRow item={item} inboxId={mailbox.inbox?.id ?? ''} emphasized={preferences.emphasizeCodes} palette={palette}
        open={() => router.push({ pathname: '/message/[id]', params: { id: item.id } })} copy={(code) => { void mailbox.copy(code); }} />}
      ListFooterComponent={mailbox.nextCursor ? <ActionButton label="Load more" palette={palette} disabled={mailbox.busy}
        onPress={() => { void mailbox.nextPage(); }} /> : undefined} />
  </SafeAreaView>;
}
