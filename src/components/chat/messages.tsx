import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { MessageActions } from '@/components/chat/message-actions';
import { SourcesSheet, ToolCallLine, ToolCallSheet } from '@/components/chat/think-drawer';
import { WidgetStack } from '@/components/chat/widget-stack';
import { SwipeStamp } from '@/components/chat/swipe-stamp';
import { Colors, Radius, Type } from '@/constants/theme';
import { citesFromWidgets, type ThinkNote } from '@/lib/agent/trace';
import { clockTime } from '@/lib/format';
import { looksLikeJsonPayload } from '@/lib/inference/guardrails';
import type { ToolHit } from '@/lib/tools/types';
import type { WidgetAction, WidgetPayload } from '@/lib/widgets/kinds';

export function UserBubble({
  text,
  images,
  createdAt,
}: {
  text: string;
  images?: string[];
  createdAt?: number;
}) {
  return (
    <SwipeStamp time={clockTime(createdAt ?? Date.now())}>
      <View style={styles.wrap}>
        {images?.length ? (
          <View style={styles.photos}>
            {images.map((uri) => (
              <Image key={uri} source={{ uri }} style={styles.photo} contentFit="cover" />
            ))}
          </View>
        ) : null}
        {text ? (
          <View style={styles.bubble}>
            <Text style={styles.text}>{text}</Text>
          </View>
        ) : null}
      </View>
    </SwipeStamp>
  );
}

export function AssistantMessage({
  text,
  streaming,
  createdAt,
  durationSec,
  model,
  tools,
  widgets,
  onRegenerate,
  onWidgetAction,
}: {
  text: string;
  streaming?: boolean;
  createdAt?: number;
  durationSec?: number;
  model?: { name: string; auto?: boolean; reason?: string };
  tools?: ToolHit[];
  widgets?: WidgetPayload[];
  think?: ThinkNote[];
  onRegenerate?: () => void;
  onWidgetAction?: (a: WidgetAction) => void;
}) {
  const [sheet, setSheet] = useState<'tools' | 'sources' | null>(null);
  const cites = citesFromWidgets(widgets);
  const extras = (widgets ?? []).filter((w) => w.kind !== 'citation' && w.kind !== 'itemCarousel');
  const toolCount = tools?.length ?? 0;

  return (
    <>
      <SwipeStamp time={streaming ? '' : clockTime(createdAt ?? Date.now())}>
        <View style={styles.assistant}>
          {toolCount ? <ToolCallLine count={toolCount} onPress={() => setSheet('tools')} /> : null}
          {text && !looksLikeJsonPayload(text) ? (
            <Text style={styles.assistantText}>{text}</Text>
          ) : null}
          {extras.length ? <WidgetStack widgets={extras} onAction={onWidgetAction} /> : null}
          {model?.name ? (
            <Text style={styles.modelMeta} numberOfLines={2}>
              {model.auto ? 'Auto → ' : ''}
              {model.name}
              {model.reason ? ` · ${model.reason}` : ''}
            </Text>
          ) : null}
          {!streaming && (text || toolCount || cites.length) ? (
            <MessageActions
              text={text}
              durationSec={durationSec}
              sources={cites}
              onRegenerate={onRegenerate}
              onOpenSources={() => setSheet('sources')}
            />
          ) : null}
        </View>
      </SwipeStamp>
      <ToolCallSheet visible={sheet === 'tools'} onClose={() => setSheet(null)} tools={tools} />
      <SourcesSheet visible={sheet === 'sources'} onClose={() => setSheet(null)} sources={cites} />
    </>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'flex-end' },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'flex-end', marginBottom: 8, maxWidth: '84%' },
  photo: { width: 120, height: 120, borderRadius: 12, backgroundColor: Colors.dark.surfaceHover },
  bubble: {
    maxWidth: '84%',
    backgroundColor: Colors.dark.surfaceHover,
    borderRadius: Radius.card,
    borderBottomRightRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  text: { ...Type.body, color: Colors.dark.text },
  assistant: { alignSelf: 'stretch', width: '100%', gap: 6 },
  assistantText: { ...Type.body, color: Colors.dark.text, alignSelf: 'stretch' },
  modelMeta: { ...Type.meta, color: Colors.dark.textMute, marginTop: 4, paddingHorizontal: 2 },
});
