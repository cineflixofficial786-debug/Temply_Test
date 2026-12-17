import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { light } from '@temply/design-tokens';

const ink = light.ink;

function Clause({ title, children }: { title: string; children: React.ReactNode }) {
  return <Text style={styles.clause}>{title} {children}</Text>;
}

export default function TermsOfService() {
  return <ScrollView style={styles.page} contentContainerStyle={styles.content}>
    <Text style={styles.title}>Temply — Terms of Service</Text>
    <Text style={styles.intro}>By using Temply you agree to these terms.</Text>
    <View style={styles.clauses}>
      <Clause title="1. Service.">Temply provides disposable, receive-only email inboxes that expire automatically. The service is provided "as is", without warranties of delivery, availability, or fitness for any particular purpose.</Clause>
      <Clause title="2. No reliance.">Do not use Temply as your only recovery method for important accounts. Mail may be delayed, rejected, or lost, and expired inboxes cannot be recovered.</Clause>
      <Clause title="3. Acceptable use.">You must not use Temply to: send or solicit spam; distribute malware; harass or defraud others; evade bans or abuse controls of other services in violation of their terms; or break any applicable law. We may terminate inboxes or block traffic that violates these terms.</Clause>
      <Clause title="4. Your content.">Mail delivered to your inbox comes from third parties. We are not responsible for its content. You are responsible for what you download and how you use verification codes sent to you.</Clause>
      <Clause title="5. Limits.">We may enforce size, rate, and lifetime limits, and change them at any time to protect the service.</Clause>
      <Clause title="6. Liability.">To the maximum extent permitted by law, Temply's operator is not liable for indirect or consequential losses arising from use of the service.</Clause>
      <Clause title="7. Changes.">We may update these terms; the current version is published at temply.top. Continued use means acceptance.</Clause>
      <Clause title="8. Governing law.">These terms are intended for a global audience. Any dispute will first be addressed through good-faith contact with the operator; failing that, disputes are governed by the laws applicable to the operator, without regard to conflict-of-law rules.</Clause>
    </View>
  </ScrollView>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: light.background },
  content: { width: '100%', maxWidth: 900, alignSelf: 'center', padding: 24, paddingBottom: 64 },
  title: { color: ink, fontSize: 36, lineHeight: 44, fontWeight: '700', marginBottom: 14 },
  intro: { color: ink, fontSize: 16, lineHeight: 25 },
  clauses: { marginTop: 24, gap: 18 },
  clause: { color: ink, fontSize: 16, lineHeight: 26 },
});
