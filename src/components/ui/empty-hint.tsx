import { type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Colors, Type } from '@/constants/theme';

type Props = {
  title: string;
  body: string;
  action?: ReactNode;
};

export function EmptyHint({ title, body, action }: Props) {
  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.body}>{body}</Text>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 24, paddingVertical: 32, alignItems: 'center', gap: 8 },
  title: { ...Type.title, color: Colors.dark.text, textAlign: 'center' },
  body: { ...Type.body, color: Colors.dark.textMute, textAlign: 'center' },
});
