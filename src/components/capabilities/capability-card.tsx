import Ionicons from '@expo/vector-icons/Ionicons';
import { type ComponentProps } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { lookFor } from '@/components/tools/tool-look';
import { PressScale } from '@/components/ui/press-scale';
import { Colors, Radius, Type } from '@/constants/theme';
import type { FlowDefinition } from '@/lib/flows/schema';
import type { McpToolEntry } from '@/lib/mcp/types';
import { displayTitle, toolMetaLine, type DeclarativeTool } from '@/lib/tools/types';

export type CapabilityKind = 'recipe' | 'flow' | 'mcp';

export type HubItem =
  | { kind: 'recipe'; id: string; tool: DeclarativeTool }
  | { kind: 'flow'; id: string; flow: FlowDefinition }
  | { kind: 'mcp'; id: string; mcp: McpToolEntry; serverName?: string };

const KIND_STYLE: Record<
  CapabilityKind,
  { label: string; color: string; icon: ComponentProps<typeof Ionicons>['name'] }
> = {
  recipe: { label: 'Recipe', color: '#60A5FA', icon: 'flash-outline' },
  flow: { label: 'Flow', color: '#C084FC', icon: 'git-network-outline' },
  mcp: { label: 'MCP', color: '#4ADE80', icon: 'extension-puzzle-outline' },
};

function titleOf(item: HubItem): string {
  if (item.kind === 'recipe') return displayTitle(item.tool);
  if (item.kind === 'flow') return item.flow.name.replace(/_/g, ' ') || 'Untitled flow';
  return item.mcp.name.replace(/_/g, ' ');
}

function subtitleOf(item: HubItem): string {
  if (item.kind === 'recipe') return item.tool.description || lookFor(item.tool).subtitle;
  if (item.kind === 'flow') return item.flow.description || `${item.flow.blocks.length} steps wired together`;
  return item.mcp.description || 'External MCP tool';
}

function metaOf(item: HubItem): string {
  if (item.kind === 'recipe') return toolMetaLine(item.tool);
  if (item.kind === 'flow') {
    const v = item.flow.variables.length;
    const b = item.flow.blocks.length;
    return `${b} block${b === 1 ? '' : 's'} · ${v} variable${v === 1 ? '' : 's'}${item.flow.enabled ? '' : ' · off'}`;
  }
  const bits = [item.serverName ?? 'MCP server'];
  if (item.mcp.needsApproval) bits.push('asks first');
  return bits.join(' · ');
}

type Props = {
  item: HubItem;
  selected?: boolean;
  selecting?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
};

export function CapabilityCard({ item, selected, selecting, onPress, onLongPress }: Props) {
  const kind = KIND_STYLE[item.kind];
  const recipeLook = item.kind === 'recipe' ? lookFor(item.tool) : null;
  const icon = recipeLook?.icon ?? kind.icon;
  const iconColor = recipeLook?.iconColor ?? kind.color;
  const published = item.kind === 'recipe' && Boolean(item.tool.publishedId);
  const disabled =
    (item.kind === 'flow' && !item.flow.enabled) ||
    (item.kind === 'mcp' && !item.mcp.enabled) ||
    (item.kind === 'recipe' && item.tool.enabled === false);

  return (
    <PressScale onPress={onPress} onLongPress={onLongPress} containerStyle={styles.press}>
      <View style={[styles.card, selected && styles.cardOn, disabled && styles.cardOff]}>
        <View style={[styles.iconWrap, { backgroundColor: `${iconColor}20` }]}>
          <Ionicons name={icon} size={22} color={iconColor} />
        </View>
        <View style={styles.copy}>
          <View style={styles.titleRow}>
            <View style={[styles.kindPill, { borderColor: `${kind.color}55`, backgroundColor: `${kind.color}14` }]}>
              <Text style={[styles.kindText, { color: kind.color }]}>{kind.label.toUpperCase()}</Text>
            </View>
            {published ? (
              <View style={styles.published}>
                <Text style={styles.publishedText}>CLOUD</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.title} numberOfLines={1}>
            {titleOf(item)}
          </Text>
          <Text style={styles.sub} numberOfLines={2}>
            {subtitleOf(item)}
          </Text>
          <Text style={styles.meta}>{metaOf(item)}</Text>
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
    minHeight: 96,
    borderRadius: Radius.card,
    backgroundColor: Colors.dark.surface,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 12,
  },
  cardOn: {
    borderColor: Colors.dark.accent,
    backgroundColor: Colors.dark.surfaceHover,
  },
  cardOff: { opacity: 0.72 },
  iconWrap: {
    width: 46,
    height: 46,
    borderRadius: Radius.icon,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: { flex: 1, gap: 4 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  kindPill: {
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderWidth: 1,
  },
  kindText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.6 },
  title: { ...Type.title, color: Colors.dark.text },
  sub: { ...Type.meta, color: Colors.dark.textMute },
  meta: { ...Type.meta, color: Colors.dark.textMute, opacity: 0.85, fontSize: 12 },
  published: {
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
    backgroundColor: Colors.dark.infoDim,
  },
  publishedText: { fontSize: 9, fontWeight: '800', color: Colors.dark.accent, letterSpacing: 0.5 },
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
