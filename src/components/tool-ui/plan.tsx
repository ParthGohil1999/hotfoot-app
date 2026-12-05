import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';

import { PressScale } from '@/components/ui/press-scale';
import { WidgetChrome } from '@/components/tool-ui/chrome';
import { Colors, Radius, Type } from '@/constants/theme';
import { impact } from '@/lib/haptics';
import type { PlanData, PlanTodo, WidgetAction } from '@/lib/widgets/kinds';

function statusIcon(s: PlanTodo['status']): keyof typeof Ionicons.glyphMap {
  if (s === 'completed') return 'checkmark-circle';
  if (s === 'in_progress') return 'ellipse';
  if (s === 'cancelled') return 'close-circle-outline';
  return 'ellipse-outline';
}

export function PlanWidget({
  data,
  id,
  onAction,
}: {
  data: PlanData;
  id: string;
  onAction?: (a: WidgetAction) => void;
}) {
  if (data.outcome === 'approved') {
    return (
      <WidgetChrome kicker="Approved" title={data.title}>
        <Text style={styles.meta}>Continuing with this plan.</Text>
      </WidgetChrome>
    );
  }
  const done = data.todos.filter((t) => t.status === 'completed').length;
  const pct = data.todos.length ? done / data.todos.length : 0;
  return (
    <WidgetChrome kicker="Plan" title={data.title}>
      {data.description ? <Text style={styles.desc}>{data.description}</Text> : null}
      <View style={styles.bar}>
        <View style={[styles.fill, { width: `${Math.round(pct * 100)}%` }]} />
      </View>
      <Text style={styles.meta}>
        {done} of {data.todos.length} complete
      </Text>
      {data.todos.map((t) => (
        <View key={t.id} style={styles.row}>
          <Ionicons
            name={statusIcon(t.status)}
            size={16}
            color={t.status === 'completed' ? Colors.dark.ok : Colors.dark.textMute}
          />
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>{t.label}</Text>
            {t.description ? <Text style={styles.desc}>{t.description}</Text> : null}
          </View>
        </View>
      ))}
      <PressScale
        onPress={() => {
          impact('medium');
          onAction?.({ kind: 'plan', id, action: 'approve' });
        }}>
        <View style={styles.approve}>
          <Text style={styles.approveT}>Approve</Text>
        </View>
      </PressScale>
    </WidgetChrome>
  );
}

const styles = StyleSheet.create({
  desc: { ...Type.meta, color: Colors.dark.textMute },
  bar: { height: 4, borderRadius: 2, backgroundColor: Colors.dark.surfaceHover, overflow: 'hidden' },
  fill: { height: 4, backgroundColor: Colors.dark.ok },
  meta: { ...Type.meta, color: Colors.dark.textMute },
  row: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  label: { ...Type.body, color: Colors.dark.text },
  approve: {
    alignSelf: 'flex-start',
    backgroundColor: Colors.dark.info,
    borderRadius: Radius.pill,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  approveT: { ...Type.meta, color: '#fff', fontWeight: '700' },
});
