import { createContext, useContext, useEffect, useRef } from 'react';
import type { PropsWithChildren } from 'react';
import { AppState } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { Directory, File, Paths } from 'expo-file-system';
import { createApiClient } from '@temply/api-client';
import type { Attachment } from '@temply/contracts';
import { mailboxError, useMailbox } from '@temply/hooks';
import { usePreferences } from './preferences';

const credentialKey = 'temply.native.session.v1';
const secureOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
const origin = process.env.EXPO_PUBLIC_TEMPLY_API_URL;

function configuredClient() {
  if (!origin) return null;
  try {
    return createApiClient({
      mode: 'native', origin, allowInsecureHttp: __DEV__,
      storage: {
        read: () => SecureStore.getItemAsync(credentialKey, secureOptions),
        write: (value) => SecureStore.setItemAsync(credentialKey, value, secureOptions),
        clear: () => SecureStore.deleteItemAsync(credentialKey, secureOptions),
      },
    });
  } catch {
    return null;
  }
}
const client = configuredClient();
export const nativeApiClient = client;
const shareDirectory = () => new Directory(Paths.cache, 'temply-shares');

async function cleanShares() {
  const directory = shareDirectory();
  if (!directory.exists) return;
  const expired = Date.now() - 15 * 60_000;
  const files = await directory.list();
  for (const file of files) {
    if (!(file instanceof File) || !/^temply-[a-f0-9-]{36}-/.test(file.name)) continue;
    const modified = file.lastModified;
    if (modified !== null && modified < expired) await file.delete();
  }
}

type Mailbox = ReturnType<typeof useMailbox> & {
  configured: boolean;
  copy(value: string): Promise<void>;
  share(attachment: Attachment): Promise<void>;
};
const MailboxContext = createContext<Mailbox | undefined>(undefined);

export function MailboxProvider({ children }: PropsWithChildren) {
  const mailbox = useMailbox(client);
  const { value: preferences } = usePreferences();
  const { refresh } = mailbox;
  const inboxId = mailbox.inbox?.id;
  const sharing = useRef(false);
  const clipboardClear = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        if (client) void refresh(true);
        void cleanShares().catch(() => undefined);
      }
    });
    void cleanShares().catch(() => undefined);
    const poll = inboxId && setInterval(() => {
      if (AppState.currentState === 'active') void refresh(true);
    }, 8000);
    return () => {
      subscription.remove();
      if (poll) clearInterval(poll);
    };
  }, [inboxId, refresh]);

  const value = {
    ...mailbox, configured: Boolean(client),
    async copy(text: string) {
      try {
        if (clipboardClear.current) clearTimeout(clipboardClear.current);
        await Clipboard.setStringAsync(text);
        const isAddress = /^[^\s@]+@[^\s@]+$/.test(text);
        const isCode = /^\d{4,8}$/.test(text);
        mailbox.notify(isAddress ? 'Address copied.' : /^https:\/\//.test(text) ? 'Confirmation link copied.'
          : isCode ? `Verification code copied · ${mailbox.secondsLeft ?? 0}s remain.` : 'Message text copied.');
        if (preferences.clipboardAutoClear && isCode) {
          clipboardClear.current = setTimeout(() => {
            void Clipboard.getStringAsync().then((current) => {
              if (current === text) return Clipboard.setStringAsync('');
              return undefined;
            }).catch(() => undefined);
          }, 60_000);
        }
      } catch {
        mailbox.notify('Copy was unavailable. You can select the text manually.', true);
      }
    },
    async share(attachment: Attachment) {
      if (!client || sharing.current) return;
      sharing.current = true;
      try {
        if (!await Sharing.isAvailableAsync()) {
          mailbox.notify('Sharing is unavailable on this device.', true);
          return;
        }
        const bytes = await client.download(attachment);
        const directory = shareDirectory();
        await directory.create({ idempotent: true });
        const filename = attachment.filename.replace(/[^a-zA-Z0-9 ._-]/g, '_').replace(/^\.+/, '') || 'attachment';
        const file = new File(directory, 'temply-' + attachment.id + '-' + filename);
        await file.create({ overwrite: true });
        try {
          await file.write(bytes);
          await Sharing.shareAsync(file.uri, { mimeType: 'application/octet-stream', dialogTitle: 'Share attachment' });
        } catch (error) {
          if (file.exists) await file.delete();
          throw error;
        }
      } catch (error) {
        mailbox.notify(mailboxError(error), true);
      } finally {
        sharing.current = false;
      }
    },
  };
  return <MailboxContext.Provider value={value}>{children}</MailboxContext.Provider>;
}

export function useNativeMailbox() {
  const value = useContext(MailboxContext);
  if (!value) throw new Error('MailboxProvider is required');
  return value;
}
