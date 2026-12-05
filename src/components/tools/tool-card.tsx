import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';

import { lookFor } from '@/components/tools/tool-look';
import { PressScale } from '@/components/ui/press-scale';
import { Colors, Radius, Type } from '@/constants/theme';
import { displayTitle, toolMetaLine, type DeclarativeTool } from '@/lib/tools/types';

type Props = {
  tool: DeclarativeTool;
  selected?: boolean;
  selecting?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
};

export function ToolCard({ tool, selected, selecting, onPress, onLongPress }: Props) {
  const look = lookFor(tool);
  const published = Boolean(tool.publishedId);

  return (
    <PressScale onPress={onPress} onLongPress={onLongPress} containerStyle={styles.press}>
      <View style={[styles.card, selected && styles.cardOn]}>
        <View style={[styles.iconWrap, { backgroundColor: `${look.iconColor}22` }]}>
          <Ionicons name={look.icon} size={22} color={look.iconColor} />
        </View>
        <View style={styles.copy}>
          <View style={styles.titleRow}>
            <Text style={styles.title} numberOfLines={1}>
              {displayTitle(tool)}
            </Text>
            {published ? (
              <View style={styles.published}>
                <Text style={styles.publishedText}>PUBLISHED</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.sub} numberOfLines={2}>
            {tool.description || look.subtitle}
          </Text>
          <Text style={styles.meta}>{toolMetaLine(tool)}</Text>
        </View>
        {selecting ? (
          <View style={[styles.radio, selected && styles.radioOn]}>
            {selected ? <Ionicons name="checkmark" size={14} color="#FFFFFF" /> : null}
          </View>
        ) : (
          <Ionicons name="chevron-forward" size={18} color={Colors.dark.textMute} />
        )}
      </View>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  press: { borderRadius: Radius.card },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 92,
    borderRadius: Radius.card,
    backgroundColor: Colors.dark.surface,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 12,
  },
  cardOn: {
    borderColor: Colors.dark.ring,
    backgroundColor: Colors.dark.surfaceHover,
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: Radius.icon,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: { flex: 1, gap: 3 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { ...Type.title, color: Colors.dark.text, flexShrink: 1 },
  sub: { ...Type.meta, color: Colors.dark.textMute },
  meta: { ...Type.meta, color: Colors.dark.textMute, opacity: 0.8 },
  published: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    backgroundColor: Colors.dark.infoDim,
  },
  publishedText: { fontSize: 10, fontWeight: '700', color: Colors.dark.accent, letterSpacing: 0.4 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: Colors.dark.textMute,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: {
    borderColor: Colors.dark.text,
    backgroundColor: Colors.dark.text,
  },
});
