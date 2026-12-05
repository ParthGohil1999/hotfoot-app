import { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { HubEntityCard, HubFormCard, HubHintRow, HubSectionTitle } from '@/components/hub';
import { SubpageHeader, HeaderTextButton } from '@/components/shell/headers';
import { lookFor } from '@/components/tools/tool-look';
import { ParamPickCard } from '@/components/tools/param-pick';
import { PrimaryButton } from '@/components/ui/primary-button';
import { Screen } from '@/components/ui/screen';
import { Colors, Radius, Type } from '@/constants/theme';
import { useAuth } from '@/lib/auth/session';
import { getPublishedTool } from '@/lib/tools/cloud';
import { sendToolRequest } from '@/lib/tools/send';
import { saveTool, setToolEnabled, getTool } from '@/lib/tools/store';
import {
  displayTitle,
  isCatalogBuiltin,
  requestPreview,
  toolMetaLine,
  type DeclarativeTool,
} from '@/lib/tools/types';

export default function ToolDetailScreen() {
  const { id, cloudId } = useLocalSearchParams<{ id?: string; cloudId?: string }>();
  const { session } = useAuth();
  const [tool, setTool] = useState<DeclarativeTool | null>(null);
  const [fromCloud, setFromCloud] = useState(Boolean(cloudId));
  const [vals, setVals] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState('');

  useEffect(() => {
    void (async () => {
      if (cloudId) {
        const row = await getPublishedTool(cloudId);
        setFromCloud(true);
        setTool(row);
        return;
      }
      if (!id) return;
      setFromCloud(false);
      setTool(await getTool(id));
    })();
  }, [id, cloudId]);

  if (!tool) {
    return (
      <Screen>
        <SubpageHeader title="Capability" />
        <Text style={styles.empty}>This capability is not on the phone.</Text>
      </Screen>
    );
  }

  const current = tool;
  const look = lookFor(current);
  const builtin = isCatalogBuiltin(current) || Boolean(current.builtin);
  const preview = requestPreview(current);
  const title = displayTitle(current);

  async function onSend() {
    setBusy(true);
    setOut('');
    try {
      const ran = await sendToolRequest(current, vals);
      setOut(`${ran.status || (ran.ok ? 'ok' : 'fail')} · ${ran.ms}ms\n\n${ran.body}`);
    } catch (e) {
      setOut(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function onInstall() {
    await saveTool({
      ...current,
      id: `tool-${Date.now()}`,
      builtin: false,
      archived: false,
      enabled: true,
      publishedId: current.publishedId ?? current.id,
      createdAt: Date.now(),
    });
    Alert.alert('Installed', 'It’s on your phone and ready for chat.');
    router.replace('/(app)/tools' as never);
  }

  return (
    <Screen>
      <SubpageHeader
        title={title}
        trailing={
          builtin || fromCloud ? (
            <View style={{ width: 48 }} />
          ) : (
            <HeaderTextButton label="Edit" onPress={() => router.push(`/(app)/tool-edit?id=${tool.id}` as never)} />
          )
        }
      />
      <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
        <HubEntityCard
          icon={look.icon}
          iconColor={look.iconColor}
          title={title}
          subtitle={current.description}
          meta={toolMetaLine(tool)}
          kindLabel="Recipe"
          kindColor="#60A5FA"
          trailing={<View style={{ width: 18 }} />}
        />

        {!fromCloud ? (
          <HubFormCard>
            <View style={styles.toggleRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>Use in chat</Text>
                <Text style={styles.rowSub}>Off means Auto will skip this capability.</Text>
              </View>
              <Switch
                value={tool.enabled}
                onValueChange={async (v) => {
                  await setToolEnabled(tool.id, v);
                  setTool({ ...tool, enabled: v });
                }}
                trackColor={{ true: Colors.dark.info, false: Colors.dark.backgroundSelected }}
                ios_backgroundColor={Colors.dark.backgroundSelected}
              />
            </View>
          </HubFormCard>
        ) : null}

        <HubSectionTitle title="What it calls" />
        <HubFormCard>
          <View style={styles.endpointRow}>
            <View style={styles.method}>
              <Text style={styles.methodText}>{preview.method}</Text>
            </View>
            <Text style={styles.url} numberOfLines={2}>
              {preview.host || preview.url || 'This phone'}
            </Text>
          </View>
        </HubFormCard>

        <HubSectionTitle title="Parameters" count={tool.inputs.length} />
        {tool.inputs.length ? (
          <HubFormCard>
            {tool.inputs.map((f, i) => (
              <View key={f.name} style={[styles.paramRow, i > 0 && styles.paramBorder]}>
                <Text style={styles.paramName}>{f.name}</Text>
                <View style={styles.typePill}>
                  <Text style={styles.typeText}>{f.type}</Text>
                </View>
              </View>
            ))}
          </HubFormCard>
        ) : (
          <HubHintRow text="None. Send runs as-is." />
        )}

        <HubSectionTitle title="Test on phone" />
        <HubFormCard>
          <HubHintRow text="Fill values below and send a live request — same path chat uses." />
          {tool.inputs.map((f) => (
            <ParamPickCard
              key={`t-${f.name}`}
              title={f.name === 'city' ? 'City (leave empty for nearby)' : f.name}
              description={f.description}
              choices={f.choices}
              value={vals[f.name] ?? ''}
              onChange={(v) => setVals((s) => ({ ...s, [f.name]: v }))}
            />
          ))}
          <PrimaryButton label={busy ? 'Sending…' : 'Send'} block onPress={() => void onSend()} busy={busy} />
          {out ? (
            <View style={styles.term}>
              <Text style={styles.termText}>{out}</Text>
            </View>
          ) : null}
        </HubFormCard>

        {fromCloud ? (
          <>
            <PrimaryButton label="Install on this phone" block onPress={() => void onInstall()} />
            {session?.email ? (
              <Text style={styles.meta}>
                Shared by {session.email === (tool as { ownerEmail?: string }).ownerEmail ? 'you' : 'the community'}
              </Text>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 16, paddingBottom: 40, gap: 12 },
  empty: { ...Type.body, color: Colors.dark.textMute, textAlign: 'center', marginTop: 40 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowTitle: { ...Type.title, color: Colors.dark.text },
  rowSub: { ...Type.meta, color: Colors.dark.textMute },
  endpointRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  method: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: Colors.dark.infoDim,
  },
  methodText: { ...Type.meta, color: Colors.dark.accent, fontWeight: '700' },
  url: { ...Type.meta, color: Colors.dark.text, flex: 1, fontFamily: 'ui-monospace' },
  paramRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  paramBorder: { borderTopWidth: 1, borderTopColor: Colors.dark.ring, marginTop: 4, paddingTop: 12 },
  paramName: { ...Type.body, color: Colors.dark.text },
  typePill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: Colors.dark.infoDim,
  },
  typeText: { ...Type.meta, color: Colors.dark.accent },
  meta: { ...Type.meta, color: Colors.dark.textMute, textAlign: 'center' },
  term: {
    borderRadius: Radius.card,
    padding: 12,
    backgroundColor: Colors.dark.bg,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  termText: { ...Type.mono, color: Colors.dark.text, fontFamily: 'ui-monospace' },
});
