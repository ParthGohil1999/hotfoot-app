import { StyleSheet, Text, View } from 'react-native';

import { PressScale } from '@/components/ui/press-scale';
import { Colors, Radius, Type } from '@/constants/theme';

type Props = {
  text: string;
  actionLabel?: string;
  onAction?: () => void;
};

export function HubHintRow({ text, actionLabel, onAction }: Props) {
  return (
    <View style={styles.wrap}>
      <Text style={styles.text}>{text}</Text>
      {actionLabel && onAction ? (
        <PressScale onPress={onAction} containerStyle={styles.btn}>
          <Text style={styles.btnText}>{actionLabel}</Text>
        </PressScale>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8,
    padding: 12,
    borderRadius: Radius.card,
    backgroundColor: Colors.dark.surface,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  text: { ...Type.meta, color: Colors.dark.textMute, lineHeight: 18 },
  btn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: Colors.dark.surfaceHover,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  btnText: { ...Type.meta, color: Colors.dark.text, fontWeight: '700' },
});
