import Ionicons from '@expo/vector-icons/Ionicons';
import { type ComponentProps } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PressScale } from '@/components/ui/press-scale';
import { Colors, Radius, Type } from '@/constants/theme';
import { selection } from '@/lib/haptics';

export type HubPanelOption = {
  id: string;
  title: string;
  blurb: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  tint: string;
  onPress: () => void;
};

type Props = {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  options: HubPanelOption[];
};

export function HubBottomPanel({ visible, title, subtitle, onClose, options }: Props) {
  const insets = useSafeAreaInsets();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]} onPress={() => {}}>
          <View style={styles.grabber} />
          <Text style={styles.heading}>{title}</Text>
          {subtitle ? <Text style={styles.lede}>{subtitle}</Text> : null}
          <View style={styles.list}>
            {options.map((o) => (
              <PressScale
                key={o.id}
                onPress={() => {
                  selection();
                  onClose();
                  o.onPress();
                }}
                containerStyle={styles.row}>
                <View style={[styles.icon, { backgroundColor: `${o.tint}22` }]}>
                  <Ionicons name={o.icon} size={22} color={o.tint} />
                </View>
                <View style={styles.copy}>
                  <Text style={styles.rowTitle}>{o.title}</Text>
                  <Text style={styles.blurb}>{o.blurb}</Text>
                </View>
                <Ionicons name="arrow-forward" size={18} color={Colors.dark.textMute} />
              </PressScale>
            ))}
          </View>
          <Pressable onPress={onClose} style={styles.cancel}>
            <Text style={styles.cancelText}>Not now</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: Colors.dark.bgRaised,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: Colors.dark.ring,
    paddingHorizontal: 16,
    paddingTop: 10,
    gap: 8,
  },
  grabber: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.dark.ring,
    marginBottom: 8,
  },
  heading: { ...Type.title, color: Colors.dark.text, fontSize: 20 },
  lede: { ...Type.meta, color: Colors.dark.textMute, marginBottom: 4 },
  list: { gap: 8, marginTop: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: Radius.card,
    backgroundColor: Colors.dark.surface,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: { flex: 1, gap: 3 },
  rowTitle: { ...Type.title, color: Colors.dark.text, fontSize: 16 },
  blurb: { ...Type.meta, color: Colors.dark.textMute, lineHeight: 18 },
  cancel: { alignItems: 'center', paddingVertical: 14, marginTop: 4 },
  cancelText: { ...Type.body, color: Colors.dark.textMute, fontWeight: '600' },
});
