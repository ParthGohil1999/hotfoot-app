import Ionicons from '@expo/vector-icons/Ionicons';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { type ComponentProps } from 'react';

import { Colors } from '@/constants/theme';
import { PressScale } from '@/components/ui/press-scale';

type Props = {
  visible: boolean;
  onClose: () => void;
  onPhoto: () => void;
  onCamera: () => void;
  onFile: () => void;
};

export function AttachSheet({ visible, onClose, onPhoto, onCamera, onFile }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.dim} onPress={onClose}>
        <Pressable style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]} onPress={() => {}}>
          <View style={styles.handle} />
          <Text style={styles.title}>Add to chat</Text>
          <View style={styles.row}>
            <Tile icon="image-outline" label="Photo" onPress={onPhoto} />
            <Tile icon="camera-outline" label="Camera" onPress={onCamera} />
            <Tile icon="document-text-outline" label="File" onPress={onFile} />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function Tile({
  icon,
  label,
  onPress,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
}) {
  return (
    <PressScale onPress={onPress} containerStyle={styles.tile}>
      <View style={styles.circle}>
        <Ionicons name={icon} size={22} color={Colors.dark.text} />
      </View>
      <Text style={styles.tileLabel}>{label}</Text>
    </PressScale>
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
    paddingHorizontal: 20,
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.18)',
    marginBottom: 14,
  },
  title: {
    color: Colors.dark.text,
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 18,
    textAlign: 'center',
  },
  row: { flexDirection: 'row', justifyContent: 'space-around', paddingBottom: 8 },
  tile: { alignItems: 'center', gap: 8, width: 88 },
  circle: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: Colors.dark.surface,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileLabel: { color: Colors.dark.text, fontSize: 13, fontWeight: '500' },
});
