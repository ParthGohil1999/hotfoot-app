import { useCallback, useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  HubFilterChips,
  HubHintRow,
  HubScreenTip,
  HubStatsStrip,
} from '@/components/hub';
import { CapabilityCard, type HubItem, type CapabilityKind } from '@/components/capabilities/capability-card';
import { CreateCapabilityPanel } from '@/components/capabilities/create-panel';
import { SubpageHeader } from '@/components/shell/headers';
import { FilterChips } from '@/components/tools/filter-chips';
import { EmptyHint } from '@/components/ui/empty-hint';
import { IconCircle } from '@/components/ui/icon-circle';
import { PrimaryButton } from '@/components/ui/primary-button';
import { PressScale } from '@/components/ui/press-scale';
import { Screen } from '@/components/ui/screen';
import { SearchField } from '@/components/ui/search-field';
import { Colors, Radius, Type } from '@/constants/theme';
import { useAuth } from '@/lib/auth/session';
import { listFlows } from '@/lib/flows/store';
import type { FlowDefinition } from '@/lib/flows/schema';
import { listMcpServers, listMcpTools } from '@/lib/mcp/store';
import type { McpToolEntry } from '@/lib/mcp/types';
import { listMyPublishedTools, listPublishedTools, publishToolToCloud } from '@/lib/tools/cloud';
import { archiveTools, deleteTools, listLocalTools, saveTool, setPublishedId } from '@/lib/tools/store';
import { deleteFlow } from '@/lib/flows/store';
import { isCatalogBuiltin, type DeclarativeTool } from '@/lib/tools/types';

type SourceTab = 'installed' | 'published' | 'mine' | 'archive';
type KindFilter = 'all' | 'recipe' | 'flow' | 'mcp';

export default function ToolsScreen() {
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const params = useLocalSearchParams<{ kind?: string }>();
  const [local, setLocal] = useState<DeclarativeTool[]>([]);
  const [flows, setFlows] = useState<FlowDefinition[]>([]);
  const [mcpTools, setMcpTools] = useState<McpToolEntry[]>([]);
  const [mcpNames, setMcpNames] = useState<Record<string, string>>({});
  const [cloud, setCloud] = useState<DeclarativeTool[]>([]);
  const [mine, setMine] = useState<DeclarativeTool[]>([]);
  const [sourceTab, setSourceTab] = useState<SourceTab>('installed');
  const [kindFilter, setKindFilter] = useState<KindFilter>(
    params.kind === 'flow' ? 'flow' : params.kind === 'recipe' ? 'recipe' : params.kind === 'mcp' ? 'mcp' : 'all',
  );
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [createOpen, setCreateOpen] = useState(false);
  const selecting = selected.size > 0;

  const refresh = useCallback(async () => {
    try {
      const rows = await listLocalTools();
      setLocal(rows);
      void import('@/lib/tools/embed').then((m) => m.ensureToolIndex(rows)).catch(() => {});
    } catch {
      setLocal([]);
    }
    try {
      setFlows(await listFlows());
    } catch {
      setFlows([]);
    }
    try {
      const servers = await listMcpServers();
      const names: Record<string, string> = {};
      for (const s of servers) names[s.id] = s.name;
      setMcpNames(names);
      setMcpTools(await listMcpTools());
    } catch {
      setMcpTools([]);
      setMcpNames({});
    }
    const email = session?.email ?? '';
    try {
      setCloud(await listPublishedTools());
      setMine(email ? await listMyPublishedTools(email) : []);
    } catch {
      setCloud([]);
      setMine([]);
    }
  }, [session?.email]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const installedRecipes = local.filter((t) => !t.archived);
  const archivedRecipes = local.filter((t) => t.archived);
  const enabledFlows = flows.filter((f) => f.name.trim());
  const enabledMcp = mcpTools.filter((m) => m.enabled);

  const counts = useMemo(
    () => ({
      all: installedRecipes.length + enabledFlows.length + enabledMcp.length,
      recipe: installedRecipes.length,
      flow: enabledFlows.length,
      mcp: enabledMcp.length,
    }),
    [installedRecipes.length, enabledFlows.length, enabledMcp.length],
  );

  const kindChips = useMemo(
    () => [
      { id: 'all', label: 'All', count: counts.all, icon: 'layers-outline' as const, tint: Colors.dark.text },
      { id: 'recipe', label: 'Recipes', count: counts.recipe, icon: 'flash-outline' as const, tint: '#60A5FA' },
      { id: 'flow', label: 'Flows', count: counts.flow, icon: 'git-network-outline' as const, tint: '#C084FC' },
      { id: 'mcp', label: 'MCP', count: counts.mcp, icon: 'extension-puzzle-outline' as const, tint: '#4ADE80' },
    ],
    [counts],
  );

  const hubItems = useMemo((): HubItem[] => {
    const needle = q.trim().toLowerCase();
    const match = (title: string, desc: string) =>
      !needle || `${title} ${desc}`.toLowerCase().includes(needle);

    if (sourceTab !== 'installed') {
      const src = sourceTab === 'archive' ? archivedRecipes : sourceTab === 'mine' ? mine : cloud;
      return src
        .filter((t) => match(t.name, t.description))
        .map((tool) => ({ kind: 'recipe' as const, id: tool.id, tool }));
    }

    const items: HubItem[] = [];
    if (kindFilter === 'all' || kindFilter === 'recipe') {
      for (const tool of installedRecipes) {
        if (match(tool.name, tool.description)) items.push({ kind: 'recipe', id: tool.id, tool });
      }
    }
    if (kindFilter === 'all' || kindFilter === 'flow') {
      for (const flow of enabledFlows) {
        if (match(flow.name, flow.description)) items.push({ kind: 'flow', id: flow.id, flow });
      }
    }
    if (kindFilter === 'all' || kindFilter === 'mcp') {
      for (const mcp of enabledMcp) {
        if (match(mcp.name, mcp.description)) {
          items.push({ kind: 'mcp', id: mcp.mcpToolId, mcp, serverName: mcpNames[mcp.serverId] });
        }
      }
    }

    items.sort((a, b) => titleOf(a).localeCompare(titleOf(b)));
    return items;
  }, [sourceTab, kindFilter, q, installedRecipes, archivedRecipes, mine, cloud, enabledFlows, enabledMcp, mcpNames]);

  function titleOf(item: HubItem): string {
    if (item.kind === 'recipe') return item.tool.name;
    if (item.kind === 'flow') return item.flow.name;
    return item.mcp.name;
  }

  function open(item: HubItem) {
    if (selecting && (item.kind === 'recipe' || item.kind === 'flow')) {
      toggle(item.id);
      return;
    }
    if (item.kind === 'flow') {
      router.push(`/(app)/flow-edit?id=${item.flow.id}` as never);
      return;
    }
    if (item.kind === 'mcp') {
      router.push('/(app)/mcp' as never);
      return;
    }
    if (sourceTab === 'published' || sourceTab === 'mine') {
      router.push(`/(app)/tool-detail?cloudId=${item.tool.id}` as never);
      return;
    }
    router.push(`/(app)/tool-detail?id=${item.tool.id}` as never);
  }

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function startSelect(id: string) {
    if (sourceTab === 'published' || sourceTab === 'mine') return;
    setSelected(new Set([id]));
  }

  function clearSelect() {
    setSelected(new Set());
  }

  function selectedKinds(): Set<CapabilityKind> {
    const kinds = new Set<CapabilityKind>();
    for (const id of selected) {
      const item = hubItems.find((i) => i.id === id);
      if (item) kinds.add(item.kind);
    }
    return kinds;
  }

  async function onArchive() {
    await archiveTools([...selected], sourceTab !== 'archive');
    clearSelect();
    await refresh();
  }

  async function onDelete() {
    const flowIds: string[] = [];
    const toolIds: string[] = [];
    for (const id of selected) {
      const item = hubItems.find((i) => i.id === id);
      if (item?.kind === 'flow') flowIds.push(id);
      else if (item?.kind === 'recipe' && !id.startsWith('builtin-')) toolIds.push(id);
    }
    if (!flowIds.length && !toolIds.length) {
      Alert.alert('Can’t delete', 'Built-in skills stay on the phone.');
      return;
    }
    const total = flowIds.length + toolIds.length;
    Alert.alert('Delete selected?', `${total} item${total === 1 ? '' : 's'} will be removed.`, [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          for (const id of flowIds) await deleteFlow(id);
          if (toolIds.length) await deleteTools(toolIds);
          clearSelect();
          await refresh();
        },
      },
    ]);
  }

  async function onPublish() {
    const email = session?.email;
    if (!email) {
      Alert.alert('Sign in', 'Sign in to publish recipes.');
      return;
    }
    const picks = installedRecipes.filter((t) => selected.has(t.id) && !isCatalogBuiltin(t) && !t.builtin);
    if (!picks.length) {
      Alert.alert('Nothing to publish', 'Select your recipes, not built-ins.');
      return;
    }
    try {
      for (const tool of picks) {
        const pubId = await publishToolToCloud(tool, email);
        await setPublishedId(tool.id, pubId);
      }
      clearSelect();
      await refresh();
      Alert.alert('Published', `${picks.length} recipe${picks.length === 1 ? '' : 's'} are online.`);
    } catch (e) {
      Alert.alert('Publish failed', e instanceof Error ? e.message : String(e));
    }
  }

  async function onInstall(tool: DeclarativeTool) {
    await saveTool({
      ...tool,
      id: `tool-${Date.now()}`,
      builtin: false,
      archived: false,
      enabled: true,
      publishedId: tool.id,
      createdAt: Date.now(),
    });
    setSourceTab('installed');
    await refresh();
  }

  const showSourceTabs = kindFilter === 'all' || kindFilter === 'recipe';
  const bottomPublish = selecting && sourceTab === 'installed';
  const bottomLocal =
    selecting &&
    (sourceTab === 'installed' || sourceTab === 'archive') &&
    (selectedKinds().has('recipe') || selectedKinds().has('flow'));

  const emptyCopy = useMemo(() => {
    if (sourceTab !== 'installed') {
      return {
        title: 'Nothing here yet',
        body: 'Shared recipes from the community show up here.',
        action: null,
      };
    }
    if (kindFilter === 'flow') {
      return {
        title: 'No flows yet',
        body: 'Chain search, scrape, and LLM steps — chat runs them automatically when you ask.',
        action: (
          <PrimaryButton
            label="Create a flow"
            block
            onPress={() => router.push('/(app)/capability-wizard?mode=flow' as never)}
          />
        ),
      };
    }
    if (kindFilter === 'mcp') {
      return {
        title: 'No MCP tools yet',
        body: 'Connect an MCP server to pull in Gmail, GitHub, and other external skills.',
        action: <PrimaryButton label="Connect MCP server" block onPress={() => router.push('/(app)/mcp' as never)} />,
      };
    }
    return {
      title: 'Your catalog is empty',
      body: 'Recipes are quick one-shots. Flows are multi-step pipelines. MCP hooks into outside services.',
      action: <PrimaryButton label="Build something" block onPress={() => setCreateOpen(true)} />,
    };
  }, [kindFilter, sourceTab]);

  return (
    <Screen>
      <SubpageHeader
        title={selecting ? `${selected.size} selected` : 'Capabilities'}
        trailing={
          selecting ? (
            <IconCircle name="close" accessibilityLabel="Cancel selection" onPress={clearSelect} />
          ) : (
            <IconCircle name="add" accessibilityLabel="Create capability" onPress={() => setCreateOpen(true)} />
          )
        }
      />

      <View style={styles.head}>
        <HubStatsStrip
          count={counts.all}
          label="on this phone"
          breakdown={
            <Text style={styles.statMini}>
              <Text style={{ color: '#60A5FA' }}>{counts.recipe}</Text> recipes ·{' '}
              <Text style={{ color: '#C084FC' }}>{counts.flow}</Text> flows ·{' '}
              <Text style={{ color: '#4ADE80' }}>{counts.mcp}</Text> mcp
            </Text>
          }
        />

        <SearchField placeholder="Search capabilities…" value={q} onChangeText={setQ} autoCapitalize="none" />

        <HubFilterChips chips={kindChips} value={kindFilter} onChange={(id) => setKindFilter(id as KindFilter)} />

        {showSourceTabs ? (
          <FilterChips
            value={sourceTab}
            onChange={(id) => {
              clearSelect();
              setSourceTab(id as SourceTab);
            }}
            chips={[
              { id: 'installed', label: 'On phone', count: counts.recipe + counts.flow + counts.mcp },
              { id: 'published', label: 'Shared', count: cloud.length },
              { id: 'mine', label: 'Mine', count: mine.length },
              { id: 'archive', label: 'Archive', count: archivedRecipes.length },
            ]}
          />
        ) : (
          <View style={styles.hintRow}>
            <HubHintRow
              text={
                kindFilter === 'flow'
                  ? 'Flows run in chat when your message matches their description or examples.'
                  : 'MCP tools come from connected servers — tap a card to manage connections.'
              }
              actionLabel={kindFilter === 'mcp' ? 'Manage servers' : 'New flow'}
              onAction={() =>
                router.push(kindFilter === 'mcp' ? '/(app)/mcp' : '/(app)/capability-wizard?mode=flow' as never)
              }
            />
          </View>
        )}

        {showSourceTabs && sourceTab === 'installed' ? (
          <HubScreenTip text="Long-press a recipe or flow to select · tap any card to open" />
        ) : null}
      </View>

      <ScrollView
        contentContainerStyle={[styles.wrap, selecting && styles.wrapBar, !hubItems.length && styles.wrapEmpty]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        {hubItems.length ? (
          hubItems.map((item) => (
            <CapabilityCard
              key={`${item.kind}-${item.id}`}
              item={item}
              selecting={selecting && (item.kind === 'recipe' || item.kind === 'flow')}
              selected={selected.has(item.id)}
              onPress={() => {
                if (item.kind === 'recipe' && sourceTab === 'published' && !selecting) {
                  Alert.alert(item.tool.name.replace(/_/g, ' '), item.tool.description, [
                    { text: 'Close', style: 'cancel' },
                    { text: 'Preview', onPress: () => open(item) },
                    { text: 'Install', onPress: () => void onInstall(item.tool) },
                  ]);
                  return;
                }
                open(item);
              }}
              onLongPress={item.kind === 'recipe' || item.kind === 'flow' ? () => startSelect(item.id) : undefined}
            />
          ))
        ) : (
          <EmptyHint title={emptyCopy.title} body={emptyCopy.body} action={emptyCopy.action} />
        )}
      </ScrollView>

      {selecting ? (
        <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          {bottomLocal ? (
            <PressScale onPress={() => void onArchive()} containerStyle={styles.barBtn}>
              <Text style={styles.archiveLabel}>{sourceTab === 'archive' ? 'Restore' : 'Archive'}</Text>
            </PressScale>
          ) : null}
          {bottomLocal ? (
            <PressScale onPress={onDelete} containerStyle={[styles.barBtn, styles.dangerBtn]}>
              <Text style={styles.dangerLabel}>Delete</Text>
            </PressScale>
          ) : null}
          {bottomPublish ? (
            <PressScale onPress={() => void onPublish()} containerStyle={[styles.barBtn, styles.publishBtn]}>
              <Text style={styles.publishLabel}>Publish</Text>
            </PressScale>
          ) : null}
        </View>
      ) : null}

      <CreateCapabilityPanel
        visible={createOpen}
        onClose={() => setCreateOpen(false)}
        options={[
          {
            id: 'nl',
            title: 'Describe it',
            blurb: 'Tell Wingman what you want in plain English — it drafts the blocks.',
            icon: 'sparkles-outline',
            tint: '#F472B6',
            onPress: () => router.push('/(app)/nl-create' as never),
          },
          {
            id: 'wizard',
            title: 'Step by step',
            blurb: 'Pick blocks like LEGO — search, share, API, format text.',
            icon: 'grid-outline',
            tint: '#60A5FA',
            onPress: () => router.push('/(app)/capability-wizard' as never),
          },
          {
            id: 'http',
            title: 'Advanced HTTP',
            blurb: 'Full request control — methods, headers, auth, test tab.',
            icon: 'code-slash-outline',
            tint: '#A3E635',
            onPress: () => router.push('/(app)/tool-edit?id=new' as never),
          },
        ]}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { paddingHorizontal: 16, paddingBottom: 8, gap: 12 },
  statMini: { ...Type.meta, color: Colors.dark.textMute, textAlign: 'right' },
  hintRow: { marginTop: -4 },
  wrap: { paddingHorizontal: 16, paddingBottom: 48, gap: 10 },
  wrapBar: { paddingBottom: 16 },
  wrapEmpty: { flexGrow: 1, justifyContent: 'center' },
  bar: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 8,
    backgroundColor: Colors.dark.bg,
    borderTopWidth: 1,
    borderTopColor: Colors.dark.ring,
  },
  barBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  dangerBtn: { borderColor: 'rgba(239,68,68,0.35)' },
  publishBtn: { backgroundColor: Colors.dark.surfaceHover },
  archiveLabel: { ...Type.meta, color: Colors.dark.warn, fontWeight: '700' },
  dangerLabel: { ...Type.meta, color: Colors.dark.danger, fontWeight: '700' },
  publishLabel: { ...Type.meta, color: Colors.dark.text, fontWeight: '700' },
});
