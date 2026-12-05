import { StyleSheet, Text, View } from 'react-native';

import { PressScale } from '@/components/ui/press-scale';
import { WidgetChrome } from '@/components/tool-ui/chrome';
import { Colors, Radius, Type } from '@/constants/theme';
import { impact } from '@/lib/haptics';
import { openMessageDraft } from '@/lib/widgets/actions';
import type { MessageDraftData, WidgetAction } from '@/lib/widgets/kinds';

export function MessageDraftWidget({
  data,
  id,
  onAction,
}: {
  data: MessageDraftData;
  id: string;
  onAction?: (a: WidgetAction) => void;
}) {
  if (data.outcome === 'sent') {
    return (
      <WidgetChrome kicker="Mail app">
        <Text style={styles.meta}>Opened in your mail app — finish editing and send from there.</Text>
      </WidgetChrome>
    );
  }
  if (data.outcome === 'cancelled') {
    return (
      <WidgetChrome kicker="Cancelled">
        <Text style={styles.meta}>Draft discarded.</Text>
      </WidgetChrome>
    );
  }

  async function send() {
    impact('medium');
    const result = await openMessageDraft(data);
    if (result.cancelled || !result.opened) return;
    onAction?.({ kind: 'messageDraft', id, action: 'send' });
  }

  return (
    <WidgetChrome kicker="Email draft" title={data.subject}>
      <Text style={styles.meta}>To: {data.to.length ? data.to.join(', ') : 'add a recipient'}</Text>
      <View style={styles.body}>
        <Text style={styles.text}>{data.body}</Text>
      </View>
      <View style={styles.actions}>
        <PressScale onPress={() => void send()}>
          <View style={styles.primary}>
            <Text style={styles.primaryT}>Send</Text>
          </View>
        </PressScale>
        <PressScale onPress={() => onAction?.({ kind: 'messageDraft', id, action: 'cancel' })}>
          <View style={styles.ghost}>
            <Text style={styles.ghostT}>Cancel</Text>
          </View>
        </PressScale>
      </View>
    </WidgetChrome>
  );
}

const styles = StyleSheet.create({
  meta: { ...Type.meta, color: Colors.dark.textMute },
  body: {
    backgroundColor: Colors.dark.bgRaised,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  text: { ...Type.body, color: Colors.dark.text },
  actions: { flexDirection: 'row', gap: 8 },
  primary: {
    backgroundColor: Colors.dark.info,
    borderRadius: Radius.pill,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  primaryT: { ...Type.meta, color: '#fff', fontWeight: '700' },
  ghost: {
    borderRadius: Radius.pill,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: Colors.dark.surfaceHover,
  },
  ghostT: { ...Type.meta, color: Colors.dark.text, fontWeight: '600' },
});
