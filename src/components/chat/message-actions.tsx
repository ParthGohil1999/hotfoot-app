import Ionicons from '@expo/vector-icons/Ionicons';
import Clipboard from '@react-native-clipboard/clipboard';
import { Alert, Pressable, Share, StyleSheet, Text, View } from 'react-native';

import { SourcesChip } from '@/components/chat/think-drawer';
import { Colors, Type } from '@/constants/theme';
import { selection } from '@/lib/haptics';
import type { CitationItem } from '@/lib/widgets/kinds';

type Props = {
  text: string;
  durationSec?: number;
  sources?: CitationItem[];
  onRegenerate?: () => void;
  onOpenSources?: () => void;
};

export function MessageActions({ text, durationSec, sources, onRegenerate, onOpenSources }: Props) {
  const n = sources?.length ?? 0;
  return (
    <View style={styles.row}>
      <Pressable
        hitSlop={8}
        accessibilityLabel="Copy"
        onPress={() => {
          Clipboard.setString(text);
          selection();
        }}>
        <Ionicons name="copy-outline" size={16} color={Colors.dark.textMute} />
      </Pressable>
      {onRegenerate ? (
        <Pressable hitSlop={8} accessibilityLabel="Regenerate" onPress={onRegenerate}>
          <Ionicons name="refresh-outline" size={16} color={Colors.dark.textMute} />
        </Pressable>
      ) : null}
      <Pressable
        hitSlop={8}
        accessibilityLabel="More"
        onPress={() => {
          Alert.alert('Message', undefined, [
            {
              text: 'Copy',
              onPress: () => Clipboard.setString(text),
            },
            {
              text: 'Share',
              onPress: () => void Share.share({ message: text }),
            },
            { text: 'Cancel', style: 'cancel' },
          ]);
        }}>
        <Ionicons name="ellipsis-horizontal" size={16} color={Colors.dark.textMute} />
      </Pressable>
      {durationSec != null ? (
        <Text style={styles.dur}>{durationSec.toFixed(2)}s</Text>
      ) : null}
      {n ? <SourcesChip count={n} items={sources ?? []} onPress={() => onOpenSources?.()} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 8,
    paddingHorizontal: 2,
  },
  dur: {
    ...Type.meta,
    color: Colors.dark.textMute,
    fontVariant: ['tabular-nums'],
  },
});
