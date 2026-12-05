import { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { HubFieldLabel, HubFilterChips, HubFormCard, HubHintRow, HubSectionTitle } from '@/components/hub';
import { HeaderTextButton, SubpageHeader } from '@/components/shell/headers';
import { Field } from '@/components/ui/field';
import { PrimaryButton } from '@/components/ui/primary-button';
import { PressScale } from '@/components/ui/press-scale';
import { Screen } from '@/components/ui/screen';
import { Colors, Type } from '@/constants/theme';
import {
  emptyFlow,
  FLOW_BLOCK_META,
  MAX_FLOW_BLOCKS,
  snakeFlowName,
  type FlowBlock,
  type FlowBlockKind,
  type FlowDefinition,
  type FlowVariable,
} from '@/lib/flows/schema';
import { deleteFlow, getFlow, saveFlow } from '@/lib/flows/store';
import { runFlow } from '@/lib/flows/run';

function newBlock(kind: FlowBlockKind): FlowBlock {
  const id = `b-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const defaults: Record<FlowBlockKind, Record<string, string>> = {
    http: { url: 'https://', method: 'GET', resultVar: '' },
    web_search: { query: '${input}', resultVar: '' },
    scrape: { url: 'https://', resultVar: 'pageContent' },
    llm: { instructions: 'Summarize: ${input}', resultVar: '' },
    template: { text: '${input}', resultVar: '' },
    location: { resultVar: 'coords' },
    open_url: { url: 'https://', resultVar: '' },
    share: { text: '${input}', resultVar: '' },
    clipboard: { text: '${input}', resultVar: '' },
  };
  return { id, kind, config: defaults[kind] };
}

export default function FlowEditScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [flow, setFlow] = useState<FlowDefinition>(emptyFlow());
  const [testOut, setTestOut] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    void (async () => {
      const row = await getFlow(id);
      if (row) setFlow(row);
      else setFlow({ ...emptyFlow(), id });
    })();
  }, [id]);

  function patch(p: Partial<FlowDefinition>) {
    setFlow((f) => ({ ...f, ...p }));
  }

  function patchVar(i: number, p: Partial<FlowVariable>) {
    setFlow((f) => {
      const variables = [...f.variables];
      variables[i] = { ...variables[i], ...p };
      return { ...f, variables };
    });
  }

  function addVar() {
    patch({ variables: [...flow.variables, { name: `var${flow.variables.length + 1}`, defaultValue: '' }] });
  }

  function patchBlock(i: number, p: Partial<FlowBlock>) {
    setFlow((f) => {
      const blocks = [...f.blocks];
      blocks[i] = { ...blocks[i], ...p, config: { ...blocks[i].config, ...(p.config ?? {}) } };
      return { ...f, blocks };
    });
  }

  function insertBlock(after: number, kind: FlowBlockKind) {
    if (flow.blocks.length >= MAX_FLOW_BLOCKS) {
      Alert.alert('Limit', `Flows can have at most ${MAX_FLOW_BLOCKS} blocks.`);
      return;
    }
    const blocks = [...flow.blocks];
    blocks.splice(after + 1, 0, newBlock(kind));
    patch({ blocks });
  }

  function removeBlock(i: number) {
    patch({ blocks: flow.blocks.filter((_, idx) => idx !== i) });
  }

  async function onSave() {
    if (!flow.description.trim()) {
      Alert.alert('Description required', 'The agent uses the description to pick this flow.');
      return;
    }
    const name = flow.name.trim() ? snakeFlowName(flow.name) : snakeFlowName(flow.description);
    const next = { ...flow, name, id: flow.id || `flow-${Date.now()}` };
    await saveFlow(next);
    Alert.alert('Saved', 'Flow indexed as an agent skill.');
    router.back();
  }

  async function onTest() {
    setBusy(true);
    try {
      const out = await runFlow(flow, {});
      setTestOut(out.output.slice(0, 2000));
    } catch (e) {
      setTestOut(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function onDelete() {
    Alert.alert('Delete flow', 'Remove this flow from the catalog?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await deleteFlow(flow.id);
          router.back();
        },
      },
    ]);
  }

  const meta = Object.fromEntries(FLOW_BLOCK_META.map((m) => [m.kind, m]));
  const blockChips = FLOW_BLOCK_META.map((m) => ({
    id: m.kind,
    label: m.title,
    tint: Colors.dark.accent,
  }));

  return (
    <Screen>
      <SubpageHeader
        title={flow.name || 'New flow'}
        trailing={<HeaderTextButton label="Save" onPress={() => void onSave()} />}
      />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <HubFormCard>
          <HubFieldLabel label="Name" />
          <Field value={flow.name} onChangeText={(name) => patch({ name })} placeholder="hacker_news_filter" />
          <HubFieldLabel label="Description" />
          <Field
            value={flow.description}
            onChangeText={(description) => patch({ description })}
            placeholder="What this flow does — the model reads this"
            multiline
          />
          <HubHintRow text="Write a clear one-liner. Chat matches flows from this description and example prompts." />
          <View style={styles.row}>
            <Text style={styles.toggleLabel}>Enabled in chat</Text>
            <Switch value={flow.enabled} onValueChange={(enabled) => patch({ enabled })} />
          </View>
        </HubFormCard>

        <HubSectionTitle title="Variables" count={flow.variables.length} />
        {flow.variables.map((v, i) => (
          <HubFormCard key={`v-${i}`}>
            <HubFieldLabel label="Name" />
            <Field value={v.name} onChangeText={(name) => patchVar(i, { name })} />
            <HubFieldLabel label="Default" />
            <Field value={v.defaultValue ?? ''} onChangeText={(defaultValue) => patchVar(i, { defaultValue })} />
            <HubFieldLabel label="Description" />
            <Field value={v.description ?? ''} onChangeText={(description) => patchVar(i, { description })} />
          </HubFormCard>
        ))}
        <PrimaryButton label="Add variable" variant="ghost" onPress={addVar} />

        <HubSectionTitle title="Blocks" count={flow.blocks.length} />
        {flow.blocks.length === 0 ? (
          <HubHintRow text="Add blocks below. Each step runs in order; use ${'{var}'} in configs." />
        ) : null}
        {flow.blocks.map((b, i) => (
          <View key={b.id}>
            <HubFormCard>
              <Text style={styles.blockTitle}>{meta[b.kind]?.title ?? b.kind}</Text>
              <Text style={styles.blockBlurb}>{meta[b.kind]?.blurb}</Text>
              {Object.entries(b.config).map(([k, v]) => (
                <View key={k}>
                  <HubFieldLabel label={k} />
                  <Field
                    value={v}
                    onChangeText={(val) => patchBlock(i, { config: { [k]: val } })}
                    multiline={k === 'instructions' || k === 'text' || k === 'body'}
                  />
                </View>
              ))}
              <PressScale onPress={() => removeBlock(i)}>
                <Text style={styles.remove}>Remove block</Text>
              </PressScale>
            </HubFormCard>
            <AddBlockRow chips={blockChips} onPick={(kind) => insertBlock(i, kind)} />
          </View>
        ))}
        {flow.blocks.length < MAX_FLOW_BLOCKS && flow.blocks.length === 0 ? (
          <AddBlockRow chips={blockChips} onPick={(kind) => insertBlock(-1, kind)} />
        ) : null}

        <HubFormCard>
          <View style={styles.actions}>
            <PrimaryButton label={busy ? 'Running…' : 'Test run'} variant="ghost" onPress={() => void onTest()} disabled={busy} />
            <PrimaryButton label="Delete" variant="danger" onPress={() => void onDelete()} />
          </View>
          {testOut ? <Text style={styles.testOut}>{testOut}</Text> : null}
        </HubFormCard>
      </ScrollView>
    </Screen>
  );
}

function AddBlockRow({
  chips,
  onPick,
}: {
  chips: { id: string; label: string; tint?: string }[];
  onPick: (kind: FlowBlockKind) => void;
}) {
  const [kind, setKind] = useState<string>('');
  return (
    <View style={styles.addRow}>
      <Text style={styles.addLabel}>Add block</Text>
      <HubFilterChips
        chips={chips}
        value={kind}
        onChange={(id) => {
          setKind(id);
          onPick(id as FlowBlockKind);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  body: { padding: 16, gap: 12, paddingBottom: 40 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  toggleLabel: { ...Type.meta, color: Colors.dark.textMute, fontWeight: '600' },
  blockTitle: { ...Type.title, color: Colors.dark.text },
  blockBlurb: { ...Type.meta, color: Colors.dark.textMute },
  remove: { ...Type.meta, color: Colors.dark.danger, marginTop: 4 },
  addRow: { gap: 8, marginVertical: 8 },
  addLabel: { ...Type.meta, color: Colors.dark.textMute, textAlign: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  testOut: { ...Type.meta, color: Colors.dark.textMute, marginTop: 8, fontFamily: 'ui-monospace' },
});
