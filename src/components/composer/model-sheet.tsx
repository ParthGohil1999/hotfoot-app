import Ionicons from '@expo/vector-icons/Ionicons';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Colors, Type } from '@/constants/theme';
import { CHAT_PREF_AUTO } from '@/lib/models/prefs';

export type ChatModelOption = { slug: string; name: string; kind: 'llm' | 'vlm' };

type Props = {
  visible: boolean;
  selected: string;
  options: ChatModelOption[];
  onClose: () => void;
  onPick: (slug: string) => void;
  onGetMore: () => void;
};

export function ModelSheet({ visible, selected, options, onClose, onPick, onGetMore }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.dim} onPress={onClose}>
        <Pressable style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]} onPress={() => {}}>
          <View style={styles.handle} />
          <Text style={styles.title}>Model</Text>
          <ScrollView
            style={styles.list}
            bounces={false}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled">
            <Row
              title="Auto"
              subtitle="Routes by intent: vision, tools, speech, chat"
              kind="auto"
              on={selected === CHAT_PREF_AUTO}
              onPress={() => onPick(CHAT_PREF_AUTO)}
            />
            {options.map((o) => (
              <Row
                key={o.slug}
                title={o.name}
                subtitle={o.kind === 'vlm' ? 'Vision' : 'Chat'}
                kind={o.kind}
                on={selected === o.slug}
                onPress={() => onPick(o.slug)}
              />
            ))}
          </ScrollView>
          <Pressable onPress={onGetMore} style={styles.more} accessibilityRole="button">
            <Text style={styles.moreLabel}>Get more models</Text>
            <Ionicons name="chevron-forward" size={16} color={Colors.dark.textMute} />
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function Row({
  title,
  subtitle,
  kind,
  on,
  onPress,
}: {
  title: string;
  subtitle: string;
  kind: 'auto' | 'llm' | 'vlm';
  on: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.row, on && styles.rowOn]} accessibilityRole="button">
      <View style={[styles.icon, on && styles.iconOn]}>
        <Ionicons
          name={kind === 'auto' ? 'sparkles-outline' : kind === 'vlm' ? 'eye-outline' : 'chatbubble-outline'}
          size={16}
          color={on ? '#FFFFFF' : Colors.dark.text}
        />
      </View>
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, on && styles.rowTitleOn]} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.rowSub} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      {on ? <Ionicons name="checkmark" size={18} color={Colors.dark.accent} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  dim: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  sheet: {
    backgroundColor: Colors.dark.bgRaised,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderColor: Colors.dark.ring,
    paddingTop: 10,
    maxHeight: '72%',
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.16)',
    marginBottom: 12,
  },
  title: {
    ...Type.title,
    color: Colors.dark.text,
    paddingHorizontal: 20,
    marginBottom: 8,
  },
  list: {
    paddingHorizontal: 12,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 12,
  },
  rowOn: {
    backgroundColor: Colors.dark.accentMuted,
    borderWidth: 1,
    borderColor: 'rgba(59,130,246,0.4)',
  },
  icon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.dark.surface,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  iconOn: {
    backgroundColor: Colors.dark.info,
    borderColor: Colors.dark.info,
  },
  rowText: { flex: 1, gap: 2, minWidth: 0 },
  rowTitle: { ...Type.body, color: Colors.dark.text, fontWeight: '600' },
  rowTitleOn: { color: Colors.dark.text },
  rowSub: { ...Type.meta, color: Colors.dark.textMute },
  more: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
    marginHorizontal: 12,
    paddingVertical: 14,
    paddingHorizontal: 10,
    borderTopWidth: 1,
    borderTopColor: Colors.dark.ring,
  },
  moreLabel: { ...Type.body, color: Colors.dark.textMute, fontWeight: '500' },
});
