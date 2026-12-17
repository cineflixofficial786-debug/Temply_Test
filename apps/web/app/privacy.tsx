import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Link } from 'expo-router';
import { light } from '@temply/design-tokens';

const ink = light.ink;
const muted = light.muted;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <View style={styles.section}><Text style={styles.heading}>{title}</Text>{children}</View>;
}

function Paragraph({ children }: { children: React.ReactNode }) {
  return <Text style={styles.paragraph}>{children}</Text>;
}

function Bullet({ children }: { children: React.ReactNode }) {
  return <Text style={styles.bullet}>• {children}</Text>;
}

export default function PrivacyPolicy() {
  return <ScrollView style={styles.page} contentContainerStyle={styles.content}>
    <Text style={styles.title}>Temply — Privacy Policy</Text>
    <Text style={styles.updated}>Last updated: December 3, 2026</Text>
    <Paragraph>Temply (temply.top) is a disposable temporary email service. It lets you create a short-lived inbox to receive mail without using your real address. This policy explains, in plain language, what happens to your data.</Paragraph>
    <Section title="What Temply does">
      <Bullet>Temply is receive-only. It never sends email, and no email claiming to come from temply.top is genuine.</Bullet>
      <Bullet>When you open Temply, we create a temporary guest session and, when you ask, a disposable inbox address on temply.top.</Bullet>
      <Bullet>Mail sent to that address is delivered to your inbox so you can read it, copy verification codes, and download attachments.</Bullet>
    </Section>
    <Section title="What we store, and for how long">
      <Bullet>Inbox lifetime: a new inbox lasts 60 minutes. You can extend it, up to a maximum of 24 hours from creation.</Bullet>
      <Bullet>Automatic deletion: when an inbox expires or you delete it, its messages and attachments are permanently deleted from our live systems. Deleted addresses are held briefly (1 hour) so they cannot be immediately re-issued to someone else.</Bullet>
      <Bullet>Sessions: your guest session is a random identifier stored in a cookie (web) or secure storage (app). It is not linked to your name, real email address, or any account. Sessions expire within 24 hours.</Bullet>
      <Bullet>Backups: we keep encrypted daily backups of the service database for disaster recovery. Backups are scheduled for deletion after 14 days; because deletion is processed once a day, a backup may remain for up to about one extra day, so backups are gone within 15 days. Mail deleted from the live service may therefore remain in a backup for up to 15 days before it is fully gone. Backups are never used for any other purpose.</Bullet>
      <Bullet>Logs: our servers keep short-lived operational logs (for example, delivery success/failure counts) to keep the service running and prevent abuse. We do not log message contents for advertising or profiling, and we do not sell data. Ever.</Bullet>
    </Section>
    <Section title="What we do not do">
      <Bullet>No accounts, no passwords, no tracking across other websites.</Bullet>
      <Bullet>No advertising profiles, no sale or rental of personal data.</Bullet>
      <Bullet>No reading of your mail by humans, except where required to investigate abuse or comply with law.</Bullet>
    </Section>
    <Section title="Attachments and safety">
      <Paragraph>Messages are size-limited; attachments are scanned only to enforce size/type limits and to display them safely. Download attachments only from senders you trust — temporary inboxes can receive mail from anyone who knows the address.</Paragraph>
      <Paragraph>Anyone who knows your temporary address can send mail to it. Do not use Temply for banking, government, or other sensitive accounts, or for password recovery you cannot afford to lose.</Paragraph>
    </Section>
    <Section title="Your rights">
      <Paragraph>Because Temply holds no accounts and deletes mail automatically, most personal-data rights (access, correction, erasure) are satisfied by the service's design: your data is gone within 24 hours at most, and you can delete an inbox instantly at any time. If you are in a region with data-protection laws such as the EU/UK GDPR or California's CCPA/CPRA, you may contact us about any data concern using the address below; we will respond within 30 days. We do not sell personal information, and we do not use it for cross-context behavioral advertising.</Paragraph>
    </Section>
    <Section title="Abuse and law enforcement">
      <Paragraph>We may block addresses, senders, or traffic that abuse the service (spam, malware, harassment, or unlawful content). We respond to valid legal requests as required by applicable law. Because inboxes auto-delete, data that no longer exists cannot be produced.</Paragraph>
    </Section>
    <Section title="Contact">
      <Paragraph>Questions or abuse reports: <Link href="mailto:abuse@temply.top" asChild><Text style={styles.link}>abuse@temply.top</Text></Link>. This is a reserved operator mailbox, monitored by the Temply operator; abuse reports are read and acted upon. postmaster@temply.top reaches the operator as well.</Paragraph>
    </Section>
    <Section title="Changes">
      <Paragraph>If this policy changes, the new version will be published here with a new date. Continued use after a change means you accept it.</Paragraph>
    </Section>
  </ScrollView>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: light.background },
  content: { width: '100%', maxWidth: 900, alignSelf: 'center', padding: 24, paddingBottom: 64 },
  title: { color: ink, fontSize: 36, lineHeight: 44, fontWeight: '700', marginBottom: 8 },
  updated: { color: muted, fontSize: 14, marginBottom: 28 },
  section: { marginTop: 22, gap: 10 },
  heading: { color: ink, fontSize: 22, lineHeight: 28, fontWeight: '700' },
  paragraph: { color: ink, fontSize: 16, lineHeight: 25, marginTop: 5 },
  bullet: { color: ink, fontSize: 16, lineHeight: 25, paddingLeft: 8 },
  link: { color: light.link, textDecorationLine: 'underline' },
});
