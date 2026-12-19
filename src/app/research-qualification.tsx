import { Asset } from 'expo-asset';
import * as Crypto from 'expo-crypto';
import * as Device from 'expo-device';
import { File, Paths } from 'expo-file-system';
import * as Network from 'expo-network';
import { Redirect } from 'expo-router';
import { useRef, useState } from 'react';
import { Button, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { nativeEtAvailable } from '@/lib/et/bootstrap';
import { collectHttpSources, resolveEtConfig, STARTER_MODELS } from '@/lib/models/et-catalog';
import { localPathForSource } from '@/lib/models/et-fetch';
import { downloadModel } from '@/lib/models/registry';
import { runRuntimeProbes } from '@/lib/research/runtime';
import { splitQualificationPayload } from '@/lib/research/qualification-codec';
import { FIXTURES, type RuntimeObservation } from '@/lib/research/trials';

const VISION = {
  blue: { module: require('../../assets/research-qualification/square-blue.png'), sha256: '373e6292bc0a482977cde3e45ed9f49dc47e90e14ce3031205b657aeb39a1451' },
  red: { module: require('../../assets/research-qualification/square-red.png'), sha256: '4a643acbd8b216f3cf74e33ce942314c976e9b8be8f63a4da9b36bd4d79272f8' },
} as const;
type Fixture = 'text' | keyof typeof VISION;

function cardFor(fixture: Fixture) {
  const p = fixture === 'text' ? 'text' : 'vision';
  const card = STARTER_MODELS.find(c => c.slug === FIXTURES[p].model);
  if (!card || card.unavailableReason) throw new Error('Qualification model unavailable.');
  const sources = collectHttpSources(resolveEtConfig(card));
  if (sources.length === 0) throw new Error('Cannot resolve model assets.');
  return { card, sources, probe: p } as const;
}

export default function ResearchQualification() {
  const [fixture, setFixture] = useState<Fixture>('text');
  const [prompt, setPrompt] = useState<string>(FIXTURES.text.prompt);
  const [runId, setRunId] = useState('');
  const [status, setStatus] = useState('READY');
  const [detail, setDetail] = useState('Use synthetic qualification inputs only.');
  const [busy, setBusy] = useState(false);
  const [chunks, setChunks] = useState<string[]>([]);
  const [digest, setDigest] = useState('');
  const active = useRef(false);
  const enabled = Platform.OS !== 'web' &&
    process.env.EXPO_PUBLIC_WINGMAN_RESEARCH === '1' &&
    process.env.EXPO_PUBLIC_WINGMAN_RESEARCH_QUALIFICATION === '1';
  if (!enabled) return <Redirect href="/" />;

  function choose(next: Fixture) {
    setFixture(next);
    setPrompt(next === 'text' ? FIXTURES.text.prompt : FIXTURES.vision.prompt);
    setStatus('READY');
    setDetail('Provision model before running.');
    setChunks([]);
    setDigest('');
  }

  function assertNative() {
    if (!Device.isDevice || !nativeEtAvailable()) throw new Error('Physical device and native ExecuTorch required.');
  }

  async function provision() {
    if (active.current) return;
    active.current = true;
    setBusy(true); setStatus('PROVISIONING'); setDetail('Checking assets…');
    try {
      assertNative();
      const { card, sources } = cardFor(fixture);
      if (!sources.every(source => { const f = localPathForSource(source); return f.exists && f.size > 0; })) {
        await downloadModel(card, (p) => {
          setDetail('Model provisioning: ' + Math.round(p.fraction * 100) + '%');
        });
      }
      if (!sources.every(source => { const f = localPathForSource(source); return f.exists && f.size > 0; })) throw new Error('Missing model assets.');
      setStatus('PROVISIONED'); setDetail('Model files present; independent model digest verification remains required.');
    } catch (error) {
      setStatus('ERROR'); setDetail(String(error));
    } finally {
      active.current = false; setBusy(false);
    }
  }

  async function run() {
    if (active.current) return;
    const id = runId.trim(), task = prompt.trim();
    if (!/^[A-Za-z0-9_-]{1,96}$/.test(id) || !task || task.length > 1024) {
      setStatus('ERROR'); setDetail('Set a valid diagnostic ID and a synthetic prompt (max 1024 characters).');
      return;
    }
    active.current = true;
    setBusy(true); setStatus('RUNNING'); setChunks([]); setDigest('');
    const begun = new Date().toISOString();
    let fixtureHash: string | null = null;
    let uri: string | undefined;
    const rows: { observation: RuntimeObservation; asset_bytes_by_source: Record<string, number> }[] = [];
    try {
      assertNative();
      const network = await Network.getNetworkStateAsync();
      if (network.isConnected !== true || network.isInternetReachable === false) throw new Error('Connected qualification requires a connected device.');
      const { card, sources, probe } = cardFor(fixture);
      if (!sources.every(source => { const f = localPathForSource(source); return f.exists && f.size > 0; })) throw new Error('Provision model first.');
      if (fixture !== 'text') {
        const selected = VISION[fixture];
        const asset = Asset.fromModule(selected.module);
        await asset.downloadAsync();
        if (!asset.localUri) throw new Error('Bundled diagnostic image unavailable.');
        uri = asset.localUri;
        const bytes = await new File(uri).bytes();
        const hash = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes);
        fixtureHash = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
        if (fixtureHash !== selected.sha256) throw new Error('Input image byte digest mismatch; no vision observation collected.');
      }
      // Warm probe performs one unscored priming request. Any returned blocked/error row
      // is preserved as a qualification diagnostic, never as a confirmatory task sample.
      await runRuntimeProbes(probe, { prompt: task, uri }, 1, 'warm',
        (observation, resources) => rows.push({ observation, asset_bytes_by_source: resources }));
      const finishedNetwork = await Network.getNetworkStateAsync();
      if (!rows.length) throw new Error('No runtime diagnostic row produced.');
      const record = {
        schema_version: 1,
        evidence_kind: 'qualification_diagnostic_not_confirmatory',
        qualification_id: id,
        start_utc: begun,
        end_utc: new Date().toISOString(),
        device: { is_device: Device.isDevice, model_name: Device.modelName, os: Platform.OS, os_version: Device.osVersion, os_build: Device.osBuildId, memory_bytes: Device.totalMemory },
        model_id: card.slug,
        model_digest_status: 'not_independently_verified',
        condition: 'direct_runtime_warm_diagnostic',
        fixture_id: fixture === 'text' ? 'operator_synthetic_text' : 'bundled_' + fixture,
        fixture_prompt: task,
        source_image_sha256: fixtureHash,
        network_before: { connected: network.isConnected, reachable: network.isInternetReachable ?? null, type: network.type },
        network_after: { connected: finishedNetwork.isConnected, reachable: finishedNetwork.isInternetReachable ?? null, type: finishedNetwork.type },
        rows,
        limits: ['no full application workflow', 'no external energy measure', 'no independent network capture', 'priming failure may be reported instead of measured request', 'model digest not independently verified'],
      };
      const raw = JSON.stringify(record) + '\n';
      const output = new File(Paths.document, 'bts-qualification-' + Crypto.randomUUID() + '.json');
      output.write(raw);
      const sha256 = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, raw);
      const data = splitQualificationPayload(raw);
      setDigest(sha256); setChunks(data);
      setStatus('COMPLETE');
      setDetail('Raw diagnostic exported. Host must validate SHA-256 and independently score output.');
    } catch (error) {
      setStatus('ERROR'); setDetail(String(error));
    } finally {
      active.current = false; setBusy(false);
    }
  }

  return (
    <View style={styles.shell}>
      <View style={styles.telemetry}>
        <TextInput testID="bts-status" accessibilityLabel="bts-status" value={status} editable={false} style={styles.telemetryField} />
        <TextInput testID="bts-count" accessibilityLabel="bts-count" value={String(chunks.length)} editable={false} style={styles.telemetryField} />
        <TextInput testID="bts-digest" accessibilityLabel="bts-digest" value={digest} editable={false} multiline style={styles.telemetryField} />
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.heading}>Direct runtime qualification only</Text>
      <Text style={styles.text}>This isolated test build is not the normal app pathway and produces no confirmatory results.</Text>
      <View style={styles.row}>
        {(['text','blue','red'] as const).map(v =>
          <Button key={v} title={v} testID={'bts-mode-' + v} accessibilityLabel={'bts-mode-' + v} onPress={() => choose(v)} disabled={busy} />)}
      </View>
      <Text style={styles.text}>Qualification ID</Text>
      <TextInput testID="bts-id" accessibilityLabel="bts-id" value={runId} onChangeText={setRunId} style={styles.input} autoCapitalize="none" autoCorrect={false} editable={!busy} />
      <Text style={styles.text}>Synthetic prompt</Text>
      <TextInput testID="bts-prompt" accessibilityLabel="bts-prompt" value={prompt} onChangeText={setPrompt} style={styles.input} autoCapitalize="none" autoCorrect={false} editable={!busy} multiline maxLength={1024} />
      <Button title="Provision selected model" testID="bts-provision" accessibilityLabel="bts-provision" onPress={() => void provision()} disabled={busy} />
      <Button title="Run qualification" testID="bts-run" accessibilityLabel="bts-run" onPress={() => void run()} disabled={busy} />
      <TextInput testID="bts-detail" accessibilityLabel="bts-detail" value={detail} editable={false} multiline style={styles.input} />
      {chunks.map((chunk, i) => (
        <TextInput key={i} testID={'bts-export-' + i} accessibilityLabel={'bts-export-' + i} value={chunk} editable={false} multiline style={styles.input} />
      ))}
      </ScrollView>
    </View>
  );
}
const styles = StyleSheet.create({
  shell: { flex: 1, paddingTop: 72, backgroundColor: '#0f172a' },
  telemetry: { paddingHorizontal: 20, paddingBottom: 6, gap: 4 },
  telemetryField: { color: '#fff', borderWidth: 1, borderColor: '#94a3b8', padding: 4, minHeight: 28, fontSize: 12 },
  content: { padding: 20, gap: 12, backgroundColor: '#0f172a' },
  row: { flexDirection: 'row', gap: 8 },
  heading: { color: '#fff', fontSize: 17, fontWeight: 'bold' },
  text: { color: '#fff' },
  input: { color: '#fff', borderWidth: 1, borderColor: '#94a3b8', padding: 10, minHeight: 42 },
});
