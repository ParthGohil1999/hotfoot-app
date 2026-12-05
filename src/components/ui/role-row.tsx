import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';

import { Colors, Type } from '@/constants/theme';

type Props = {
  name: string;
  time: string;
  align?: 'left' | 'right';
};

export function RoleRow({ name, time, align = 'left' }: Props) {
  const you = name === 'You';
  return (
    <View style={[styles.row, align === 'right' && styles.right]}>
      <View style={[styles.avatar, you ? styles.you : styles.wm]}>
        <Ionicons name={you ? 'person' : 'sparkles-outline'} size={12} color={Colors.dark.text} />
      </View>
      <Text style={styles.name}>{name}</Text>
      <Text style={styles.time}>{time}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  right: { justifyContent: 'flex-end' },
  avatar: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.dark.surfaceHover,
  },
  you: { backgroundColor: Colors.dark.surfaceHover },
  wm: { backgroundColor: Colors.dark.infoDim },
  name: { ...Type.meta, color: Colors.dark.text, fontWeight: '600' },
  time: { ...Type.meta, color: Colors.dark.textMute },
});
