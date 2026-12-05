import Ionicons from '@expo/vector-icons/Ionicons';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { SnapSheet } from '@/components/chat/snap-sheet';
import { Favicon, FaviconStack, hostOf } from '@/components/tool-ui/favicon';
import { Colors, Type } from '@/constants/theme';
import { parseLiveEnvelope } from '@/lib/widgets/adapt';
import type { ToolHit } from '@/lib/tools/types';
import type { CitationItem } from '@/lib/widgets/kinds';

function resultText(hit: ToolHit): string {
  const env = parseLiveEnvelope(hit.output);
  if (env?.text) return env.text;
  try {
    const j = JSON.parse(hit.output) as { text?: unknown };
    if (typeof j.text === 'string' && j.text.trim()) return j.text.trim();
  } catch {
    /* not json */
  }
  return (hit.summary || hit.output || '').replace(/\s+/g, ' ').trim();
}

function prettyName(name: string): string {
  if (name === 'web_search') return 'Web search';
  return name.replace(/_/g, ' ');
}

export function ToolCallLine({
  count,
  onPress,
}: {
  count: number;
  onPress: () => void;
}) {
  if (count < 1) return null;
  return (
    <Pressable onPress={onPress} style={styles.toolLine} accessibilityRole="button">
      <Text style={styles.toolLineText}>
        {count} tool call{count === 1 ? '' : 's'}
      </Text>
      <Ionicons name="chevron-forward" size={14} color={Colors.dark.textMute} />
    </Pressable>
  );
}

export function SourcesChip({
  count,
  items,
  onPress,
}: {
  count: number;
  items: { domain?: string; href?: string }[];
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.chip} accessibilityRole="button" accessibilityLabel={`${count} sources`}>
      <FaviconStack items={items} />
      <Text style={styles.chipText}>
        {count} source{count === 1 ? '' : 's'}
      </Text>
      <Ionicons name="chevron-forward" size={12} color={Colors.dark.textMute} />
    </Pressable>
  );
}

export function ToolCallSheet({
  visible,
  onClose,
  tools,
}: {
  visible: boolean;
  onClose: () => void;
  tools?: ToolHit[];
}) {
  const [open, setOpen] = useState<number | null>(0);
  const hits = tools ?? [];
  return (
    <SnapSheet visible={visible} title="Tool calls" onClose={onClose}>
      {hits.map((hit, i) => {
          const query = typeof hit.params?.query === 'string' ? hit.params.query : '';
          const shown = open === i;
          return (
            <Pressable key={`${hit.name}-${i}`} onPress={() => setOpen(shown ? null : i)} style={styles.toolBlock}>
              <View style={styles.toolHead}>
                <Ionicons
                  name={hit.icon === 'search' ? 'globe-outline' : 'construct-outline'}
                  size={16}
                  color={Colors.dark.textMute}
                />
                <Text style={styles.toolName}>{prettyName(hit.name)}</Text>
                <Ionicons
                  name={shown ? 'chevron-down' : 'chevron-forward'}
                  size={14}
                  color={Colors.dark.textMute}
                />
              </View>
              {query ? (
                <Text style={styles.meta} numberOfLines={shown ? 4 : 1}>
                  {query}
                </Text>
              ) : null}
              {shown ? <Text style={styles.body}>{resultText(hit)}</Text> : null}
            </Pressable>
          );
        })}
    </SnapSheet>
  );
}

export function SourcesSheet({
  visible,
  onClose,
  sources,
}: {
  visible: boolean;
  onClose: () => void;
  sources: CitationItem[];
}) {
  return (
    <SnapSheet visible={visible} title="Sources" onClose={onClose}>
      {sources.map((c) => {
          const host = hostOf(c.domain, c.href);
          return (
            <Pressable key={c.id} onPress={() => void WebBrowser.openBrowserAsync(c.href)} style={styles.source}>
              <Favicon domain={c.domain} href={c.href} size={28} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.host} numberOfLines={1}>
                  {host}
                </Text>
                <Text style={styles.sourceTitle} numberOfLines={2}>
                  {c.title}
                </Text>
                {c.snippet ? (
                  <Text style={styles.meta} numberOfLines={2}>
                    {c.snippet}
                  </Text>
                ) : null}
              </View>
            </Pressable>
          );
        })}
    </SnapSheet>
  );
}

const styles = StyleSheet.create({
  toolLine: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4, alignSelf: 'flex-start' },
  toolLineText: { ...Type.meta, color: Colors.dark.text, fontWeight: '600' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chipText: { ...Type.meta, color: Colors.dark.textMute, fontWeight: '600' },
  toolBlock: { gap: 8, paddingVertical: 12 },
  toolHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  toolName: { ...Type.body, color: Colors.dark.text, fontWeight: '600', flex: 1, textTransform: 'capitalize' },
  body: { ...Type.body, color: Colors.dark.text, lineHeight: 22 },
  meta: { ...Type.meta, color: Colors.dark.textMute },
  source: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 12 },
  host: { ...Type.kicker, color: Colors.dark.textMute, fontSize: 10 },
  sourceTitle: { ...Type.body, color: Colors.dark.text, fontWeight: '600' },
});
