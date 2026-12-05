import { StyleSheet, Text, View } from 'react-native';

import { TextSkimmer } from '@/components/chat/text-skimmer';
import { ThinkingOrb, type OrbState } from '@/components/thinking-orb';
import { Colors, Type } from '@/constants/theme';

const COPY: Record<OrbState, string> = {
  working: 'Agent is thinking',
  solving: 'Agent is reasoning',
  searching: 'Using a tool',
  composing: 'Agent is writing',
  listening: 'Agent listening',
  shaping: 'Agent shaping',
  connecting: 'Loading model',
  weaving: 'Agent is writing',
  breathing: 'On-device',
};

export function AgentStatus({
  state,
  using,
}: {
  state: OrbState;
  using?: { name: string; reason: string };
}) {
  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <ThinkingOrb state={state} size={20} />
        <TextSkimmer text={COPY[state] ?? 'Agent is thinking'} />
      </View>
      {using ? (
        <Text style={styles.using} numberOfLines={2}>
          {using.name} · {using.reason}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 2, paddingVertical: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  using: { ...Type.meta, color: Colors.dark.textMute, paddingLeft: 28 },
});
