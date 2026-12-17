import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { ActionButton, Panel, StatusText } from '@temply/ui';
import { Screen } from '../src/Screen';
import { useTheme } from '../src/theme';
import { useNativeMailbox } from '../src/mailbox';

export default function Waiting() {
  const { palette } = useTheme();
  const mailbox = useNativeMailbox();
  const router = useRouter();
  const [reduceMotion, setReduceMotion] = useState(false);
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => { if (active) setReduceMotion(reduced); });
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { active = false; listener.remove(); };
  }, []);
  useEffect(() => {
    pulse.stopAnimation();
    pulse.setValue(1);
    if (reduceMotion) return;
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 0.65, duration: 650, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 1, duration: 650, useNativeDriver: true }),
    ]));
    animation.start();
    return () => animation.stop();
  }, [pulse, reduceMotion]);
  return <Screen title="Waiting for mail">
    <Panel palette={palette}>
      <Animated.Text accessibilityElementsHidden style={{ color: palette.link, fontSize: 46, textAlign: 'center', opacity: pulse }}>✉</Animated.Text>
      <StatusText palette={palette} text="Your inbox is listening. New mail appears here when the server receives it." />
      <StatusText palette={palette} text={'Last checked: ' + (mailbox.observedAt ? new Date(mailbox.observedAt).toLocaleTimeString() : 'not yet')} />
      <ActionButton palette={palette} label="Refresh inbox" onPress={() => { void mailbox.refresh(); }} disabled={mailbox.busy} />
      <ActionButton palette={palette} label="Open inbox" onPress={() => router.replace('/(tabs)/inbox')} />
    </Panel>
  </Screen>;
}
