import { useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { HubFieldLabel, HubFormCard, HubHintRow, HubScreenTip, HubSectionTitle } from '@/components/hub';
import { SubpageHeader } from '@/components/shell/headers';
import { Field } from '@/components/ui/field';
import { PrimaryButton } from '@/components/ui/primary-button';
import { PressScale } from '@/components/ui/press-scale';
import { Screen } from '@/components/ui/screen';
import { Colors, Radius, Type } from '@/constants/theme';
import { blocksForKind, defaultBlockConfig } from '@/lib/capabilities/blocks';
import { capabilityToFlow, capabilityToTool } from '@/lib/capabilities/adapters';
import type { CapabilityBlock, CapabilityDefinition } from '@/lib/capabilities/schema';
import { runCapability } from '@/lib/capabilities/engine';
import { syncFlowIndex } from '@/lib/flows/embed';
import { saveFlow } from '@/lib/flows/store';
import { saveTool } from '@/lib/tools/store';
import { defaultStepFor, fieldKeyFor, inputsFromSteps, domainsFromSteps } from '@/lib/tools/jobs';
import { snakeFlowName } from '@/lib/flows/schema';
import { snakeName } from '@/lib/tools/types';

type Step = 'describe' | 'blocks' | 'inputs' | 'test' | 'save';

export default function CapabilityWizardScreen() {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const [step, setStep] = useState<Step>('describe');
  const [cap, setCap] = useState<CapabilityDefinition>(() => ({
    id: `tool-${Date.now()}`,
    name: '',
    description: '',
    enabled: true,
    kind: mode === 'flow' ? 'flow' : 'recipe',
    variables: [{ name: 'input', description: 'What to do', defaultValue: '' }],
    blocks: [],
    examples: [],
    updatedAt: Date.now(),
    cloudId: null,
  }));
  const [testOut, setTestOut] = useState('');
  const [busy, setBusy] = useState(false);
  const [testInput, setTestInput] = useState('');

  const blockTiles = useMemo(() => blocksForKind(cap.kind === 'flow' ? 'flow' : 'recipe'), [cap.kind]);

  function addBlock(kind: CapabilityBlock['kind']) {
    const max = cap.kind === 'flow' ? 16 : 3;
    if (cap.blocks.length >= max) {
      Alert.alert('Limit reached', cap.kind === 'flow' ? 'Flows allow up to 16 blocks.' : 'Recipes allow up to 3 blocks.');
      return;
    }
    const id = `b-${Date.now()}`;
    setCap((c) => ({
      ...c,
      blocks: [...c.blocks, { id, kind, config: defaultBlockConfig(kind) }],
      kind: c.blocks.length + 1 >= 4 ? 'flow' : c.kind,
    }));
  }

  async function runTest() {
    setBusy(true);
    try {
      const out = await runCapability(cap, { input: testInput || cap.description });
      setTestOut(out.output.slice(0, 2000));
    } catch (e) {
      setTestOut(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function onSave() {
    if (!cap.description.trim()) {
      Alert.alert('Name it', 'Add a short description first.');
      return;
    }
    const name = cap.name.trim()
      ? cap.name
      : cap.kind === 'flow'
        ? snakeFlowName(cap.description)
        : snakeName(cap.description);
    const final: CapabilityDefinition = {
      ...cap,
      name,
      examples: cap.examples.length
        ? cap.examples
        : [{ prompt: cap.description.slice(0, 120), call: '{}' }],
      updatedAt: Date.now(),
    };
    if (final.kind === 'flow' || final.blocks.length >= 4) {
      const flow = capabilityToFlow(final);
      await saveFlow(flow);
      await syncFlowIndex(flow);
    } else {
      const tool = capabilityToTool(final);
      const steps = final.blocks.map((b) => {
        const step = defaultStepFor(b.kind as never);
        const key = fieldKeyFor(b.kind as never);
        if (key && b.config[key]) step.args[key] = b.config[key]!;
        return step;
      });
      await saveTool({
        ...tool,
        steps: steps.length ? steps : tool.steps,
        inputs: inputsFromSteps(steps),
        domainAllowlist: domainsFromSteps(steps),
      });
    }
    Alert.alert('Saved', `${name.replace(/_/g, ' ')} is ready in chat.`);
    router.back();
  }

  const steps: { id: Step; label: string }[] = [
    { id: 'describe', label: 'Describe' },
    { id: 'blocks', label: 'Blocks' },
    { id: 'inputs', label: 'Inputs' },
    { id: 'test', label: 'Test' },
    { id: 'save', label: 'Save' },
  ];

  return (
    <Screen>
      <SubpageHeader title="Build step by step" />
      <View style={styles.head}>
        <View style={styles.stepRow}>
          {steps.map((s, i) => {
            const idx = steps.findIndex((x) => x.id === step);
            const done = i < idx;
            const on = s.id === step;
            return (
              <View key={s.id} style={styles.stepItem}>
                <View style={[styles.stepDot, on && styles.stepDotOn, done && styles.stepDotDone]}>
                  <Text style={[styles.stepNum, (on || done) && styles.stepNumOn]}>{i + 1}</Text>
                </View>
                {i < steps.length - 1 ? <View style={[styles.stepLine, done && styles.stepLineDone]} /> : null}
              </View>
            );
          })}
        </View>
        <HubScreenTip text={`${steps.find((s) => s.id === step)?.label} · step ${steps.findIndex((s) => s.id === step) + 1} of ${steps.length}`} />
      </View>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={styles.stepLabel}>
          {step === 'describe' && 'What should it do?'}
          {step === 'blocks' && 'Pick blocks'}
          {step === 'inputs' && 'Fill inputs'}
          {step === 'test' && 'Test on phone'}
          {step === 'save' && 'Save and name'}
        </Text>

        {step === 'describe' ? (
          <HubFormCard>
            <HubFieldLabel label="Describe it" />
            <Field
              value={cap.description}
              onChangeText={(description) => setCap((c) => ({ ...c, description }))}
              placeholder="Gets weather and copies the forecast"
              multiline
            />
            <HubHintRow text="Recipes = 1–3 quick steps. Flows unlock when you add a 4th block." />
            <View style={styles.row}>
              <PressScale
                onPress={() => setCap((c) => ({ ...c, kind: 'recipe' }))}
                containerStyle={[styles.kindBtn, cap.kind === 'recipe' && styles.kindOn]}>
                <Text style={styles.kindText}>Recipe (1–3 steps)</Text>
              </PressScale>
              <PressScale
                onPress={() => setCap((c) => ({ ...c, kind: 'flow' }))}
                containerStyle={[styles.kindBtn, cap.kind === 'flow' && styles.kindOn]}>
                <Text style={styles.kindText}>Flow (multi-step)</Text>
              </PressScale>
            </View>
          </HubFormCard>
        ) : null}

        {step === 'blocks' ? (
          <>
            <HubSectionTitle title="Pick a block" />
            <View style={styles.tiles}>
              {blockTiles.map((b) => (
                <PressScale key={b.kind} onPress={() => addBlock(b.kind)} containerStyle={styles.tile}>
                  <Text style={styles.tileTitle}>{b.title}</Text>
                  <Text style={styles.tileBlurb}>{b.blurb}</Text>
                </PressScale>
              ))}
            </View>
            {cap.blocks.map((b) => (
              <HubFormCard key={b.id}>
                <Text style={styles.blockKind}>{b.kind}</Text>
                {Object.entries(b.config).map(([k, v]) => (
                  <View key={k}>
                    <HubFieldLabel label={k} />
                    <Field
                      value={v}
                      onChangeText={(val) =>
                        setCap((c) => ({
                          ...c,
                          blocks: c.blocks.map((x) =>
                            x.id === b.id ? { ...x, config: { ...x.config, [k]: val } } : x,
                          ),
                        }))
                      }
                    />
                  </View>
                ))}
              </HubFormCard>
            ))}
          </>
        ) : null}

        {step === 'inputs' ? (
          <HubFormCard>
            <HubFieldLabel label="Name (optional)" />
            <Field value={cap.name} onChangeText={(name) => setCap((c) => ({ ...c, name }))} />
            <HubFieldLabel label="Example prompt" />
            <Field
              value={cap.examples[0]?.prompt ?? ''}
              onChangeText={(prompt) =>
                setCap((c) => ({ ...c, examples: [{ prompt, call: c.examples[0]?.call ?? '{}' }] }))
              }
              placeholder="Phrase that should run this in chat"
            />
            <HubHintRow text="Chat matches capabilities from this phrase and your description." />
          </HubFormCard>
        ) : null}

        {step === 'test' ? (
          <HubFormCard>
            <HubFieldLabel label="Try it with" />
            <Field value={testInput} onChangeText={setTestInput} placeholder={cap.description} />
            <PrimaryButton label={busy ? 'Running…' : 'Run test'} onPress={() => void runTest()} disabled={busy} />
            {testOut ? <Text style={styles.out}>{testOut}</Text> : null}
          </HubFormCard>
        ) : null}

        {step === 'save' ? (
          <HubFormCard>
            <Text style={styles.summary}>{cap.description}</Text>
            <Text style={styles.meta}>
              {cap.blocks.length} block{cap.blocks.length === 1 ? '' : 's'} · {cap.kind}
            </Text>
            <PrimaryButton label="Save capability" onPress={() => void onSave()} />
          </HubFormCard>
        ) : null}

        <View style={styles.nav}>
          {step !== 'describe' ? (
            <PressScale
              onPress={() =>
                setStep(
                  step === 'blocks'
                    ? 'describe'
                    : step === 'inputs'
                      ? 'blocks'
                      : step === 'test'
                        ? 'inputs'
                        : 'test',
                )
              }
              containerStyle={styles.navBtn}>
              <Text style={styles.navText}>Back</Text>
            </PressScale>
          ) : null}
          {step !== 'save' ? (
            <PressScale
              onPress={() => {
                if (step === 'describe' && !cap.description.trim()) {
                  Alert.alert('Describe it', 'Tell us what this should do.');
                  return;
                }
                if (step === 'blocks' && !cap.blocks.length) {
                  Alert.alert('Add a block', 'Pick at least one action.');
                  return;
                }
                setStep(
                  step === 'describe'
                    ? 'blocks'
                    : step === 'blocks'
                      ? 'inputs'
                      : step === 'inputs'
                        ? 'test'
                        : 'save',
                );
              }}
              containerStyle={[styles.navBtn, styles.navPrimary]}>
              <Text style={[styles.navText, styles.navPrimaryText]}>Next</Text>
            </PressScale>
          ) : null}
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { paddingHorizontal: 16, paddingBottom: 4, gap: 8 },
  stepRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 4 },
  stepItem: { flexDirection: 'row', alignItems: 'center' },
  stepDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.dark.surface,
  },
  stepDotOn: { borderColor: Colors.dark.accent, backgroundColor: Colors.dark.infoDim },
  stepDotDone: { borderColor: Colors.dark.accent, backgroundColor: `${Colors.dark.accent}33` },
  stepNum: { ...Type.meta, color: Colors.dark.textMute, fontWeight: '700', fontSize: 12 },
  stepNumOn: { color: Colors.dark.text },
  stepLine: { width: 16, height: 2, backgroundColor: Colors.dark.ring, marginHorizontal: 2 },
  stepLineDone: { backgroundColor: Colors.dark.accent },
  body: { padding: 16, gap: 12, paddingBottom: 48 },
  stepLabel: { ...Type.title, color: Colors.dark.text },
  row: { flexDirection: 'row', gap: 8 },
  kindBtn: {
    flex: 1,
    padding: 12,
    borderRadius: Radius.card,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  kindOn: { borderColor: Colors.dark.accent, backgroundColor: Colors.dark.infoDim },
  kindText: { ...Type.meta, color: Colors.dark.text, textAlign: 'center' },
  tiles: { gap: 8 },
  tile: {
    padding: 12,
    borderRadius: Radius.card,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
    backgroundColor: Colors.dark.surface,
  },
  tileTitle: { ...Type.body, color: Colors.dark.text, fontWeight: '600' },
  tileBlurb: { ...Type.meta, color: Colors.dark.textMute, marginTop: 4 },
  blockKind: { ...Type.meta, color: Colors.dark.accent, fontWeight: '700', textTransform: 'uppercase' },
  out: { ...Type.meta, color: Colors.dark.text, marginTop: 8 },
  summary: { ...Type.body, color: Colors.dark.text },
  meta: { ...Type.meta, color: Colors.dark.textMute },
  nav: { flexDirection: 'row', gap: 10, marginTop: 16 },
  navBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  navPrimary: { backgroundColor: Colors.dark.surfaceHover, borderColor: Colors.dark.accent },
  navText: { ...Type.body, color: Colors.dark.textMute, fontWeight: '600' },
  navPrimaryText: { color: Colors.dark.text },
});
