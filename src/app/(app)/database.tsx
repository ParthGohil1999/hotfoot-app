import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HubFilterChips, HubHintRow, HubScreenTip, HubStatsStrip } from '@/components/hub';
import { SubpageHeader } from '@/components/shell/headers';
import { EmptyHint } from '@/components/ui/empty-hint';
import { PrimaryButton } from '@/components/ui/primary-button';
import { Screen } from '@/components/ui/screen';
import { SearchField } from '@/components/ui/search-field';
import { Colors, Radius, Type } from '@/constants/theme';
import {
  clearSqliteTable,
  clearVectorStore,
  deleteSqliteRow,
  deleteVectorChunk,
  listSqliteRows,
  listSqliteTables,
  listVectorChunks,
  listVectorKinds,
  vectorIndexCounts,
  type TableInfo,
  type VecChunk,
} from '@/lib/storage/inspect';

type Tab = 'sqlite' | 'vector';

export default function DatabaseScreen() {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>('sqlite');
  const [tables, setTables] = useState<TableInfo[]>([]);
  const [openTable, setOpenTable] = useState<string | null>(null);
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [chunks, setChunks] = useState<VecChunk[]>([]);
  const [kinds, setKinds] = useState<{ kind: string; count: number }[]>([]);
  const [vecKind, setVecKind] = useState('all');
  const [vecStats, setVecStats] = useState({ chunks: 0, vec384: null as number | null, docs: 0 });
  const [q, setQ] = useState('');
  const [err, setErr] = useState('');

  const refresh = useCallback(async () => {
    try {
      setErr('');
      const [t, k, stats] = await Promise.all([listSqliteTables(), listVectorKinds(), vectorIndexCounts()]);
      setTables(t);
      setKinds(k);
      setVecStats(stats);
      setChunks(await listVectorChunks(vecKind === 'all' ? undefined : vecKind));
      if (openTable) setRows(await listSqliteRows(openTable));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }, [openTable, vecKind]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  async function open(name: string) {
    if (openTable === name) {
      setOpenTable(null);
      setRows([]);
      return;
    }
    setOpenTable(name);
    setRows(await listSqliteRows(name));
  }

  async function pickKind(id: string) {
    setVecKind(id);
    setChunks(await listVectorChunks(id === 'all' ? undefined : id));
  }

  function confirmClearSqliteTable(name: string, count: number) {
    Alert.alert(`Clear ${name}?`, `Delete all ${count} rows. This cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await clearSqliteTable(name);
              if (openTable === name) setRows([]);
              await refresh();
            } catch (e) {
              setErr(e instanceof Error ? e.message : String(e));
            }
          })();
        },
      },
    ]);
  }

  function confirmDeleteSqliteRow(table: string, row: Record<string, unknown>) {
    Alert.alert('Delete row?', `Remove this row from ${table}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await deleteSqliteRow(table, row);
              await refresh();
            } catch (e) {
              setErr(e instanceof Error ? e.message : String(e));
            }
          })();
        },
      },
    ]);
  }

  function confirmDeleteVectorChunk(chunk: VecChunk) {
    Alert.alert('Delete chunk?', `Remove vector #${chunk.id} (${chunk.kind})?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await deleteVectorChunk(chunk.id);
              await refresh();
            } catch (e) {
              setErr(e instanceof Error ? e.message : String(e));
            }
          })();
        },
      },
    ]);
  }

  function confirmClearVectors() {
    const label = vecKind === 'all' ? 'all vector chunks' : `all "${vecKind}" chunks`;
    Alert.alert(`Clear ${label}?`, 'Embeddings will be removed from this phone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await clearVectorStore(vecKind === 'all' ? undefined : vecKind);
              await refresh();
            } catch (e) {
              setErr(e instanceof Error ? e.message : String(e));
            }
          })();
        },
      },
    ]);
  }

  const needle = q.trim().toLowerCase();
  const shownTables = needle ? tables.filter((t) => t.name.toLowerCase().includes(needle)) : tables;
  const shownChunks = needle
    ? chunks.filter(
        (c) =>
          c.kind.toLowerCase().includes(needle) ||
          c.source.toLowerCase().includes(needle) ||
          c.content.toLowerCase().includes(needle),
      )
    : chunks;

  const sqliteRows = tables.reduce((n, t) => n + Math.max(0, t.count), 0);
  const vecChips = [
    { id: 'all', label: 'All', count: vecStats.chunks, tint: Colors.dark.text },
    ...kinds.map((k) => ({
      id: k.kind,
      label: k.kind,
      count: k.count,
      tint: k.kind === 'flow' ? '#C084FC' : k.kind === 'tool' ? '#60A5FA' : '#4ADE80',
    })),
  ];

  return (
    <Screen>
      <SubpageHeader title="Database" />
      <View style={styles.head}>
        <HubStatsStrip
          count={tab === 'sqlite' ? tables.length : vecStats.chunks}
          label={tab === 'sqlite' ? 'tables' : 'vector chunks'}
          breakdown={
            <Text style={styles.breakdown}>
              {tab === 'sqlite' ? (
                <Text style={{ color: Colors.dark.textMute }}>{sqliteRows} rows total</Text>
              ) : (
                <Text style={{ color: Colors.dark.textMute }}>
                  {vecStats.vec384 != null ? `vec384 ${vecStats.vec384}` : 'vec0 missing'}
                  {vecStats.docs ? ` · docs ${vecStats.docs}` : ''}
                </Text>
              )}
            </Text>
          }
        />
        <HubFilterChips
          chips={[
            { id: 'sqlite', label: 'SQLite', count: tables.length, icon: 'server-outline', tint: '#60A5FA' },
            { id: 'vector', label: 'Vector', count: vecStats.chunks, icon: 'git-network-outline', tint: '#4ADE80' },
          ]}
          value={tab}
          onChange={(id) => setTab(id as Tab)}
        />
        <SearchField placeholder="Filter…" value={q} onChangeText={setQ} autoCapitalize="none" />
        <HubHintRow
          text={
            tab === 'sqlite'
              ? 'SQLCipher wingman.db — tap a table to expand rows.'
              : 'MiniLM embeddings for chat, tools, flows, and capabilities.'
          }
        />
        {err ? <Text style={styles.err}>{err}</Text> : null}
      </View>
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 32 }]}>
        {tab === 'sqlite' ? (
          shownTables.length === 0 ? (
            <EmptyHint title="No tables" body="SQLite is empty or still migrating." />
          ) : (
            shownTables.map((t) => (
              <View key={t.name} style={styles.card}>
                <Pressable onPress={() => void open(t.name)} style={styles.tableHead}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.title}>{t.name}</Text>
                    <Text style={styles.sub}>
                      {t.type} · {t.count < 0 ? 'unreadable' : `${t.count} row${t.count === 1 ? '' : 's'}`}
                    </Text>
                  </View>
                  {t.count > 0 && !['settings', 'installed_models'].includes(t.name) ? (
                    <Pressable
                      onPress={() => confirmClearSqliteTable(t.name, t.count)}
                      hitSlop={8}
                      style={styles.deleteBtn}>
                      <Text style={styles.deleteText}>Clear</Text>
                    </Pressable>
                  ) : null}
                  <Text style={styles.chev}>{openTable === t.name ? '▾' : '›'}</Text>
                </Pressable>
                {openTable === t.name ? (
                  rows.length === 0 ? (
                    <Text style={styles.empty}>Empty.</Text>
                  ) : (
                    rows.map((row, i) => (
                      <View key={i} style={styles.rowBlock}>
                        <Pressable
                          onPress={() => confirmDeleteSqliteRow(t.name, row)}
                          style={styles.rowDelete}>
                          <Text style={styles.deleteText}>Delete</Text>
                        </Pressable>
                        <Text selectable style={styles.dump}>
                          {JSON.stringify(row, null, 2)}
                        </Text>
                      </View>
                    ))
                  )
                ) : null}
              </View>
            ))
          )
        ) : (
          <>
            <HubFilterChips chips={vecChips} value={vecKind} onChange={(id) => void pickKind(id)} />
            <HubScreenTip text="Capability index uses kind=capability · legacy rows may show as tool or flow" />
            {vecStats.chunks > 0 ? (
              <PrimaryButton
                label={vecKind === 'all' ? 'Clear all vectors' : `Clear ${vecKind} vectors`}
                variant="danger"
                onPress={confirmClearVectors}
              />
            ) : null}
            {shownChunks.length === 0 ? (
              <EmptyHint
                title="Vector store empty"
                body="Chunks land here after MiniLM embeds chat, files, tools, flows, or MCP."
              />
            ) : (
              shownChunks.map((c) => (
                <View key={c.id} style={styles.card}>
                  <View style={styles.tableHead}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.title}>
                        #{c.id} · {c.kind}
                      </Text>
                      <Text style={styles.sub}>
                        {c.source || 'no source'}
                        {c.conversationId ? ` · chat ${c.conversationId.slice(0, 8)}` : ''}
                      </Text>
                      <Text style={styles.sub}>
                        {c.dims ? `${c.dims}-d · ${c.bytes} bytes` : 'no embedding'}
                        {c.createdAt ? ` · ${new Date(c.createdAt).toLocaleString()}` : ''}
                      </Text>
                    </View>
                    <Pressable onPress={() => confirmDeleteVectorChunk(c)} hitSlop={8} style={styles.deleteBtn}>
                      <Text style={styles.deleteText}>Delete</Text>
                    </Pressable>
                  </View>
                  <Text selectable style={styles.dump}>
                    {c.content}
                  </Text>
                </View>
              ))
            )}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { paddingHorizontal: 16, paddingTop: 4, gap: 12 },
  breakdown: { ...Type.meta, textAlign: 'right' },
  body: { padding: 16, gap: 10 },
  err: { ...Type.meta, color: Colors.dark.danger },
  card: {
    backgroundColor: Colors.dark.surface,
    borderRadius: Radius.card,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
    padding: 14,
    gap: 6,
  },
  tableHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { ...Type.title, color: Colors.dark.text },
  sub: { ...Type.meta, color: Colors.dark.textMute },
  chev: { color: Colors.dark.textMute, fontSize: 18 },
  empty: { ...Type.meta, color: Colors.dark.textMute, paddingTop: 8 },
  dump: { ...Type.mono, color: Colors.dark.text, marginTop: 6 },
  rowBlock: { gap: 6, marginTop: 8, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.dark.line },
  rowDelete: { alignSelf: 'flex-start' },
  deleteBtn: { paddingHorizontal: 8, paddingVertical: 4 },
  deleteText: { ...Type.meta, color: Colors.dark.danger, fontWeight: '700' },
});
