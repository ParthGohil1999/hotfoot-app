import { StyleSheet, View } from 'react-native';

import { renderWidget } from '@/components/tool-ui/registry';
import { isWidgetPayload } from '@/lib/widgets/schema';
import type { WidgetAction, WidgetPayload } from '@/lib/widgets/kinds';

export function WidgetStack({
  widgets,
  onAction,
}: {
  widgets?: WidgetPayload[];
  onAction?: (a: WidgetAction) => void;
}) {
  const list = (widgets ?? []).filter(isWidgetPayload);
  if (!list.length) return null;
  return (
    <View style={styles.stack}>
      {list.map((w) => (
        <View key={`${w.kind}-${w.id}`}>{renderWidget(w, onAction)}</View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 10, alignSelf: 'stretch' },
});
