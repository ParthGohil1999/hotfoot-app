import { type ComponentProps } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';

import { Colors, Type } from '@/constants/theme';
import { selection } from '@/lib/haptics';

const PILLS: { title: string; prompt: string; icon: ComponentProps<typeof Ionicons>['name'] }[] = [
  { title: 'Weather', prompt: "What's the weather like nearby?", icon: 'partly-sunny-outline' },
  { title: 'Code', prompt: 'Help me write some code.', icon: 'code-slash-outline' },
  { title: 'Write', prompt: 'Help me write something.', icon: 'pencil-outline' },
];

export type ExtraPill = {
  title: string;
  icon?: ComponentProps<typeof Ionicons>['name'];
  onPress: () => void;
};

export function SuggestionPills({
  onPick,
  extra,
}: {
  onPick: (text: string) => void;
  extra?: ExtraPill[];
}) {
  const extras = extra ?? [];
  if (!PILLS.length && !extras.length) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      keyboardShouldPersistTaps="handled">
      {extras.map((p) => (
        <Pressable
          key={p.title}
          onPress={() => {
            selection();
            p.onPress();
          }}
          style={[styles.pill, styles.capPill]}>
          <Ionicons name={p.icon ?? 'flash-outline'} size={16} color={Colors.dark.accent} />
          <Text style={[styles.label, styles.capLabel]}>{p.title}</Text>
        </Pressable>
      ))}
      {PILLS.map((p) => (
        <Pressable
          key={p.title}
          onPress={() => {
            selection();
            onPick(p.prompt);
          }}
          style={styles.pill}>
          <Ionicons name={p.icon} size={16} color={Colors.dark.text} />
          <Text style={styles.label}>{p.title}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 4,
    paddingBottom: 4,
    paddingTop: 4,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: Colors.dark.surface,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  capPill: {
    borderColor: 'rgba(59,130,246,0.45)',
    backgroundColor: Colors.dark.infoDim,
  },
  label: { ...Type.meta, color: Colors.dark.text, fontWeight: '500' },
  capLabel: { color: Colors.dark.accent },
});
