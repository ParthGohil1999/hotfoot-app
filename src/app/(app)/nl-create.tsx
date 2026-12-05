import { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';

import { HubEntityCard, HubFormCard, HubHintRow, HubFieldLabel } from '@/components/hub';
import { SubpageHeader } from '@/components/shell/headers';
import { Field } from '@/components/ui/field';
import { PrimaryButton } from '@/components/ui/primary-button';
import { Screen } from '@/components/ui/screen';
import { Colors, Type } from '@/constants/theme';
import { draftCapabilityFromText, type DraftStatus } from '@/lib/capabilities/nl-create';
import { usesFlowEngine } from '@/lib/capabilities/engine';
import type { CapabilityDefinition } from '@/lib/capabilities/schema';
import { capabilityToFlow, capabilityToTool, blockToToolStep } from '@/lib/capabilities/adapters';
import { syncFlowIndex } from '@/lib/flows/embed';
import { saveFlow } from '@/lib/flows/store';
import { saveTool } from '@/lib/tools/store';
import { inputsFromSteps, domainsFromSteps } from '@/lib/tools/jobs';
import { restoreFirebaseGoogleSession } from '@/lib/firebase/auth';
import { cloudDraftAvailable } from '@/lib/capabilities/nl-cloud';

const STATUS_LABEL: Record<DraftStatus, string> = {
  loading_model: 'Loading chat model…',
  drafting_local: 'Drafting on-device…',
  researching: 'Researching the web…',
  drafting_cloud: 'Cloud drafting with Gemini…',
};

export default function NlCreateScreen() {
  const [prompt, setPrompt] = useState('');
  const [draft, setDraft] = useState<CapabilityDefinition | null>(null);
  const [draftSource, setDraftSource] = useState<'llm' | 'cloud' | 'fallback' | null>(null);
  const [draftNote, setDraftNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    if (cloudDraftAvailable()) {
      void restoreFirebaseGoogleSession();
    }
  }, []);

  async function onDraft() {
    const q = prompt.trim();
    if (!q) return;
    setBusy(true);
    setDraft(null);
    setDraftSource(null);
    setDraftNote(null);
    setStatus(null);
    try {
      const result = await draftCapabilityFromText(q, (s) => setStatus(STATUS_LABEL[s]));
      if (!result.ok) {
        setStatus(null);
        if (result.needsAuth) {
          Alert.alert('Sign in required', result.error, [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Sign in', onPress: () => router.push('/(auth)/sign-in' as never) },
          ]);
        } else {
          Alert.alert('Cannot draft', result.error);
        }
        return;
      }
      setDraft(result.draft);
      setDraftSource(result.source);
      if (result.source === 'cloud') {
        const parts = [`Drafted with ${result.cloudModel ?? 'Gemini'}.`];
        if (result.researchSkipped) parts.push('Add a Tavily key in Settings for fresher research.');
        setDraftNote(parts.join(' '));
      } else if (result.source === 'fallback') {
        setDraftNote(result.llmNote ?? 'Starter template — edit before saving.');
      }
      setStatus(null);
    } finally {
      setBusy(false);
    }
  }

  async function onSave() {
    if (!draft) return;
    if (usesFlowEngine(draft)) {
      const flow = capabilityToFlow(draft);
      await saveFlow(flow);
      await syncFlowIndex(flow);
    } else {
      const tool = capabilityToTool(draft);
      const steps = draft.blocks.map(blockToToolStep);
      await saveTool({
        ...tool,
        steps,
        inputs: inputsFromSteps(steps),
        domainAllowlist: domainsFromSteps(steps),
      });
    }
    Alert.alert('Saved', `${draft.name.replace(/_/g, ' ')} is ready.`);
    router.replace('/(app)/tools' as never);
  }

  const kindColor = draft?.kind === 'flow' ? '#C084FC' : '#60A5FA';

  return (
    <Screen>
      <SubpageHeader title="Create with words" />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <HubHintRow text="Describe what you want. Wingman tries your on-device model first, then researches the web and drafts with Gemini in the cloud if needed." />
        <HubFormCard>
          <HubFieldLabel label="Your idea" />
          <Field
            value={prompt}
            onChangeText={setPrompt}
            placeholder="Open Gmail and draft a mail to my team about the launch"
            multiline
          />
          <PrimaryButton
            label={busy ? 'Working…' : 'Draft preview'}
            block
            onPress={() => void onDraft()}
            disabled={busy}
            busy={busy}
          />
          {status ? <Text style={styles.status}>{status}</Text> : null}
        </HubFormCard>
        {draft ? (
          <View style={styles.preview}>
            <HubEntityCard
              icon="sparkles-outline"
              iconColor="#F472B6"
              kindLabel={draft.kind}
              kindColor={kindColor}
              title={draft.name.replace(/_/g, ' ')}
              subtitle={draft.description}
              meta={`${draft.blocks.length} block${draft.blocks.length === 1 ? '' : 's'}`}
              trailing={null}
            />
            <HubFormCard>
              {draftSource === 'llm' ? (
                <HubHintRow text="Drafted on-device. Review blocks before saving." />
              ) : null}
              {draftSource === 'cloud' ? (
                <HubHintRow text={draftNote ?? 'Researched the web and drafted with Gemini (cloud).'} />
              ) : null}
              {draftSource === 'fallback' ? (
                <HubHintRow text={`Starter template only — ${draftNote ?? 'edit before saving.'}`} />
              ) : null}
              {draft.blocks.map((b) => (
                <Text key={b.id} style={styles.block}>
                  • {b.kind}
                </Text>
              ))}
              <PrimaryButton label="Save capability" block onPress={() => void onSave()} />
              <PrimaryButton
                label="Edit steps"
                variant="ghost"
                block
                onPress={() => router.push(`/(app)/capability-wizard?mode=${draft.kind}` as never)}
              />
            </HubFormCard>
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { padding: 16, gap: 12, paddingBottom: 48 },
  preview: { gap: 10 },
  block: { ...Type.meta, color: Colors.dark.text },
  status: { ...Type.meta, color: Colors.dark.textMute, textAlign: 'center' },
});
