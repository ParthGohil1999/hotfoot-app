import { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  HubEntityCard,
  HubFieldLabel,
  HubFormCard,
  HubHintRow,
  HubScreenTip,
  HubStatsStrip,
} from '@/components/hub';
import { SubpageHeader } from '@/components/shell/headers';
import { Field } from '@/components/ui/field';
import { EmptyHint } from '@/components/ui/empty-hint';
import { PrimaryButton } from '@/components/ui/primary-button';
import { PressScale } from '@/components/ui/press-scale';
import { Screen } from '@/components/ui/screen';
import { Colors, Type } from '@/constants/theme';
import { refreshMcpServerTools, testMcpConnection } from '@/lib/mcp/client';
import { deleteMcpServer, listMcpServers, saveMcpServer, listMcpTools } from '@/lib/mcp/store';
import type { McpServer, McpTransport } from '@/lib/mcp/types';

function emptyServer(): Omit<McpServer, 'lastError' | 'createdAt'> {
  return {
    id: `mcp-${Date.now()}`,
    name: '',
    url: 'http://127.0.0.1:3847/mcp',
    transport: 'streamable',
    headersJson: '{}',
    enabled: true,
  };
}

export default function McpScreen() {
  const insets = useSafeAreaInsets();
  const [servers, setServers] = useState<McpServer[]>([]);
  const [draft, setDraft] = useState(emptyServer());
  const [token, setToken] = useState('');
  const [toolCounts, setToolCounts] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [showForm, setShowForm] = useState(false);

  const refresh = useCallback(async () => {
    const rows = await listMcpServers();
    setServers(rows);
    const counts: Record<string, number> = {};
    for (const s of rows) {
      counts[s.id] = (await listMcpTools(s.id)).length;
    }
    setToolCounts(counts);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const totalTools = Object.values(toolCounts).reduce((a, b) => a + b, 0);
  const enabledServers = servers.filter((s) => s.enabled).length;

  async function onConnect() {
    if (!draft.name.trim() || !draft.url.trim()) {
      Alert.alert('Missing fields', 'Name and URL are required.');
      return;
    }
    setBusy(true);
    try {
      const headers: Record<string, string> = {};
      if (token.trim()) headers.Authorization = `Bearer ${token.trim()}`;
      const server: McpServer = {
        ...draft,
        name: draft.name.trim(),
        headersJson: JSON.stringify(headers),
        lastError: null,
        createdAt: Date.now(),
      };
      await testMcpConnection(server);
      await saveMcpServer(server);
      const tools = await refreshMcpServerTools(server.id);
      setDraft(emptyServer());
      setToken('');
      setShowForm(false);
      await refresh();
      Alert.alert('Connected', `Found ${tools.length} tool(s) — they join Capabilities when enabled.`);
    } catch (e) {
      Alert.alert('Connection failed', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function toggleServer(s: McpServer) {
    await saveMcpServer({ ...s, enabled: !s.enabled });
    await refresh();
  }

  async function refreshTools(s: McpServer) {
    setBusy(true);
    try {
      const tools = await refreshMcpServerTools(s.id);
      await refresh();
      Alert.alert('Refreshed', `${tools.length} tools cached.`);
    } catch (e) {
      Alert.alert('Refresh failed', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function removeServer(s: McpServer) {
    Alert.alert('Remove server', `Disconnect ${s.name}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          await deleteMcpServer(s.id);
          await refresh();
        },
      },
    ]);
  }

  return (
    <Screen>
      <SubpageHeader
        title="MCP servers"
        trailing={
          <PressScale onPress={() => setShowForm(true)} containerStyle={styles.addBtn}>
            <Text style={styles.addText}>Connect</Text>
          </PressScale>
        }
      />
      <View style={styles.head}>
        <HubStatsStrip
          count={servers.length}
          label="servers"
          breakdown={
            <Text style={styles.breakdown}>
              <Text style={{ color: '#4ADE80' }}>{totalTools}</Text> tools ·{' '}
              <Text style={{ color: Colors.dark.ok }}>{enabledServers}</Text> live
            </Text>
          }
        />
        <HubHintRow
          text="HTTP/SSE MCP servers stay on this phone. For npx/uvx stdio servers, use the Wingman companion on Mac/PC."
          actionLabel={showForm ? 'Hide form' : 'Add server'}
          onAction={() => setShowForm((v) => !v)}
        />
        <HubScreenTip text="Tools appear in Capabilities under MCP after connect" />
      </View>

      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}>
        {showForm ? (
          <HubFormCard>
            <HubFieldLabel label="Server name" />
            <Field value={draft.name} onChangeText={(name) => setDraft((d) => ({ ...d, name }))} placeholder="My MCP" />
            <HubFieldLabel label="URL" />
            <Field
              value={draft.url}
              onChangeText={(url) => setDraft((d) => ({ ...d, url }))}
              placeholder="http://192.168.1.10:3847/mcp"
              autoCapitalize="none"
            />
            <HubFieldLabel label="Pairing token (optional)" />
            <Field value={token} onChangeText={setToken} placeholder="Companion token" secureTextEntry autoCapitalize="none" />
            <View style={styles.transport}>
              {(['streamable', 'sse'] as McpTransport[]).map((t) => (
                <PressScale
                  key={t}
                  onPress={() => setDraft((d) => ({ ...d, transport: t }))}
                  containerStyle={[styles.transportBtn, draft.transport === t && styles.transportOn]}>
                  <Text style={[styles.transportText, draft.transport === t && styles.transportTextOn]}>{t}</Text>
                </PressScale>
              ))}
            </View>
            <PrimaryButton label={busy ? 'Connecting…' : 'Test & save'} block onPress={() => void onConnect()} disabled={busy} />
          </HubFormCard>
        ) : null}

        {servers.length === 0 ? (
          <EmptyHint
            title="No servers yet"
            body="Connect a streamable HTTP URL from a hosted MCP or your LAN companion."
            action={<PrimaryButton label="Connect server" block onPress={() => setShowForm(true)} />}
          />
        ) : (
          servers.map((s) => (
            <View key={s.id} style={styles.stack}>
              <HubEntityCard
                icon="server-outline"
                iconColor="#4ADE80"
                kindLabel="MCP"
                kindColor="#4ADE80"
                title={s.name}
                subtitle={s.url}
                meta={
                  s.lastError
                    ? `Error: ${s.lastError}`
                    : `${toolCounts[s.id] ?? 0} tools · ${s.transport}`
                }
                dimmed={!s.enabled}
                trailing={
                  <Switch value={s.enabled} onValueChange={() => void toggleServer(s)} trackColor={{ true: Colors.dark.accent, false: Colors.dark.surface }} />
                }
                onPress={() => router.push('/(app)/tools?kind=mcp' as never)}
              />
              <View style={styles.actions}>
                <PressScale onPress={() => void refreshTools(s)} containerStyle={styles.actionBtn}>
                  <Text style={styles.actionText}>Refresh tools</Text>
                </PressScale>
                <PressScale onPress={() => void removeServer(s)} containerStyle={[styles.actionBtn, styles.dangerBtn]}>
                  <Text style={[styles.actionText, styles.dangerText]}>Remove</Text>
                </PressScale>
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { paddingHorizontal: 16, paddingBottom: 8, gap: 12 },
  breakdown: { ...Type.meta, textAlign: 'right' },
  body: { paddingHorizontal: 16, gap: 12 },
  addBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: Colors.dark.surfaceHover,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  addText: { ...Type.meta, color: Colors.dark.text, fontWeight: '700' },
  transport: { flexDirection: 'row', gap: 8 },
  transportBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 999,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  transportOn: { borderColor: '#4ADE80', backgroundColor: 'rgba(74,222,128,0.12)' },
  transportText: { ...Type.meta, color: Colors.dark.textMute, fontWeight: '600' },
  transportTextOn: { color: Colors.dark.text },
  stack: { gap: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingLeft: 4 },
  actionBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
    backgroundColor: Colors.dark.surface,
  },
  dangerBtn: { borderColor: 'rgba(239,68,68,0.35)' },
  actionText: { ...Type.meta, color: Colors.dark.text, fontWeight: '700' },
  dangerText: { color: Colors.dark.danger },
});
