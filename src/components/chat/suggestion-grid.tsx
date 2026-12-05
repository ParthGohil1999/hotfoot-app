import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Radius, Type } from '@/constants/theme';
import { selection } from '@/lib/haptics';

const SUGGESTIONS = [
  { title: 'Summarize a file', hint: 'Drop a note into on-device memory' },
  { title: 'Look at a photo', hint: 'Vision on this phone' },
  { title: "What's nearby?", hint: 'Maps without leaving chat' },
];

export function SuggestionGrid({ onPick }: { onPick: (text: string) => void }) {
  return (
    <View style={styles.wrap}>
      {SUGGESTIONS.map((s) => (
        <Pressable
          key={s.title}
          onPress={() => {
            selection();
            onPick(s.title);
          }}
          style={styles.row}>
          <View style={styles.copy}>
            <Text style={styles.title}>{s.title}</Text>
            <Text style={styles.hint}>{s.hint}</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={Colors.dark.textMute} />
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', gap: 8, marginTop: 28 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Radius.card,
    paddingHorizontal: 14,
    paddingVertical: 14,
    backgroundColor: Colors.dark.surface,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
    gap: 12,
  },
  copy: { flex: 1, gap: 2 },
  title: { ...Type.title, color: Colors.dark.text },
  hint: { ...Type.meta, color: Colors.dark.textMute },
});
