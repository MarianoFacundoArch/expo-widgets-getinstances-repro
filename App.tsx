import { useEffect, useState } from 'react';
import { Button, ScrollView, StyleSheet, Text, View } from 'react-native';
import { createLiveActivity, type LiveActivityComponent } from 'expo-widgets';
import { Text as UIText, VStack } from '@expo/ui/swift-ui';
import { padding } from '@expo/ui/swift-ui/modifiers';

// ── Two Live Activities with DIFFERENT names ─────────────────────────

type Props = { label: string };

const LayoutA: LiveActivityComponent<Props> = (props) => {
  'widget';
  return {
    banner: (
      <VStack modifiers={[padding({ all: 12 })]}>
        <UIText>A: {props?.label}</UIText>
      </VStack>
    ),
    compactLeading: <UIText>A</UIText>,
    compactTrailing: <UIText>{props?.label}</UIText>,
    minimal: <UIText>A</UIText>,
  };
};

const LayoutB: LiveActivityComponent<Props> = (props) => {
  'widget';
  return {
    banner: (
      <VStack modifiers={[padding({ all: 12 })]}>
        <UIText>B: {props?.label}</UIText>
      </VStack>
    ),
    compactLeading: <UIText>B</UIText>,
    compactTrailing: <UIText>{props?.label}</UIText>,
    minimal: <UIText>B</UIText>,
  };
};

const factoryA = createLiveActivity<Props>('ActivityA', LayoutA);
const factoryB = createLiveActivity<Props>('ActivityB', LayoutB);

// ── Repro ────────────────────────────────────────────────────────────

export default function App() {
  const [log, setLog] = useState<string[]>([]);
  const add = (line: string) => setLog((l) => [...l, line]);

  const startA = () => {
    try {
      factoryA.start({ label: 'from A' }, 'expowidgetsrepro://opened-from-live-activity');
      add('factoryA.start() -> ok (url passed)');
    } catch (e) {
      add('factoryA.start() threw: ' + String(e));
    }
  };

  const countBoth = () => {
    try {
      const a = factoryA.getInstances().length;
      const b = factoryB.getInstances().length;
      add(`factoryA.getInstances().length = ${a}   (expected 1)`);
      add(`factoryB.getInstances().length = ${b}   (expected 0)`);
      if (b > 0) {
        add('>>> BUG: factoryB sees an activity it never started.');
      }
    } catch (e) {
      add('getInstances() threw: ' + String(e));
    }
  };

  const hijack = () => {
    try {
      const [first] = factoryB.getInstances();
      if (!first) {
        add('factoryB.getInstances() is empty — nothing to hijack.');
        return;
      }
      first.update({ label: 'written by B' });
      add(">>> factoryB.update() applied. Look at the Live Activity:");
      add('    it still renders layout A, now showing B’s props.');
    } catch (e) {
      add('update() threw: ' + String(e));
    }
  };

  const endAll = () => {
    factoryA.getInstances().forEach((i) => i.end('immediate').catch(() => {}));
    add('ended all instances');
  };

  // Runs the whole sequence once on mount so the result is visible in the
  // console as well as on screen. The buttons below do the same thing manually.
  useEffect(() => {
    const T = '[REPRO]';
    setTimeout(() => {
      try {
        factoryA.getInstances().forEach((i) => i.end('immediate').catch(() => {}));
        factoryA.start({ label: 'from A' }, 'expowidgetsrepro://opened-from-live-activity');
        console.log(`${T} started one activity on factoryA`);
      } catch (e) {
        console.log(`${T} start threw: ${String(e)}`);
        return;
      }
      setTimeout(() => {
        try {
          const a = factoryA.getInstances().length;
          const b = factoryB.getInstances().length;
          console.log(`${T} factoryA.getInstances().length=${a} expected=1`);
          console.log(`${T} factoryB.getInstances().length=${b} expected=0`);
          console.log(`${T} RESULT=${b === 0 ? 'PASS' : 'BUG_CONFIRMED'}`);
          add(`auto: A=${a} (exp 1), B=${b} (exp 0)`);
        } catch (e) {
          console.log(`${T} getInstances threw: ${String(e)}`);
        }
      }, 1500);
    }, 1500);
  }, []);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>expo-widgets getInstances() repro</Text>
      <Text style={styles.help}>
        1. Start A{'\n'}
        2. Count both{'\n'}
        3. Hijack from B
      </Text>
      <Button title="1. factoryA.start()" onPress={startA} />
      <Button title="2. count getInstances() on A and B" onPress={countBoth} />
      <Button title="3. factoryB.getInstances()[0].update()" onPress={hijack} />
      <Button title="end all" onPress={endAll} />
      <ScrollView style={styles.log}>
        {log.map((l, i) => (
          <Text key={i} style={styles.line}>
            {l}
          </Text>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingTop: 80, paddingHorizontal: 16, gap: 8 },
  title: { fontSize: 18, fontWeight: '600' },
  help: { fontSize: 13, color: '#555', marginBottom: 8 },
  log: { marginTop: 16, flex: 1 },
  line: { fontFamily: 'Menlo', fontSize: 12, marginBottom: 4 },
});
