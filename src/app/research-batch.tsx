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
import { runWarmRuntimeBatch } from '@/lib/research/runtime';
import { splitQualificationPayload } from '@/lib/research/qualification-codec';
import { FIXTURES } from '@/lib/research/trials';
import { BATCH_FIXTURES, BATCH_MANIFEST_SHA256, type BatchFixture } from '@/lib/research/batch-fixtures';
import { solveResearchArithmetic } from '@/lib/research/arithmetic-baseline';

type Modality = 'text' | 'vision';
type State = 'READY' | 'PROVISIONING' | 'RUNNING' | 'COMPLETE' | 'ERROR';
type Export = { fixture: string; digest: string; chunks: string[] };
type Net = { connected: boolean | null; reachable: boolean | null; type: string | null; observed_utc: string };
type BatchBlock = 1 | 2;
type Arm = 'connected' | 'provisioned_offline_reported';
const isDisconnected = (n: Net) => n.connected === false && n.reachable !== true;
const limits = [
  'direct native runtime, not full application chat workflow',
  'synthetic controlled tasks, not real user workload distribution',
  'no calibrated external energy or independent network capture',
  'model asset sizes recorded; model digests not independently verified',
  'one shared warm load per modality; SDK receives independent single-turn messages; internal KV-cache reset unverified',
  'neutral prime excluded from scoring; first image reused only for vision priming',
  'network fields are Expo-reported state, not proof of no outbound communication',
  'SDK sampling configuration inherited from runtime preset; no fixed seed',
  'arithmetic comparator is deterministic JS tool output, separate from raw AI response',
];
async function net(): Promise<Net> {
  const state = await Network.getNetworkStateAsync();
  return { connected: state.isConnected ?? null, reachable: state.isInternetReachable ?? null, type: state.type ?? null, observed_utc: new Date().toISOString() };
}
function asHex(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
}
function cardFor(modality: Modality) {
  const card = STARTER_MODELS.find(c => c.slug === FIXTURES[modality].model);
  if (!card || card.unavailableReason) throw new Error('Selected model unavailable.');
  const sources = collectHttpSources(resolveEtConfig(card));
  if (!sources.length) throw new Error('Model source list empty.');
  return { card, sources };
}
function available(sources: string[]) {
  return sources.every(source => { const file = localPathForSource(source); return file.exists && file.size > 0; });
}
async function imageFile(fixture: BatchFixture, session: string): Promise<string> {
  if (!fixture.imageBase64 || !fixture.sha256) throw new Error('Missing embedded fixture image: ' + fixture.id);
  const bytes = Uint8Array.from(atob(fixture.imageBase64), ch => ch.charCodeAt(0));
  const file = new File(Paths.cache, 'bts-batch-' + session + '-' + fixture.id + '.png');
  file.create();
  await file.write(bytes);
  if (!file.uri.startsWith('file://')) throw new Error('Expected local file URI.');
  const digest = asHex(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, await file.bytes()));
  if (digest !== fixture.sha256) throw new Error('Fixture digest mismatch: ' + fixture.id);
  return file.uri;
}
export default function ResearchBatch() {
  const [status, setStatus] = useState<State>('READY');
  const [detail, setDetail] = useState('Select a fixed benchmark block.');
  const [session, setSession] = useState('');
  const [block, setBlock] = useState<BatchBlock | null>(null);
  const [exports, setExports] = useState<Export[]>([]);
  const [current, setCurrent] = useState(0);
  const active = useRef(false);
  const enabled = Platform.OS !== 'web' && process.env.EXPO_PUBLIC_WINGMAN_RESEARCH === '1' &&
    process.env.EXPO_PUBLIC_WINGMAN_RESEARCH_QUALIFICATION === '1' &&
    process.env.EXPO_PUBLIC_WINGMAN_RESEARCH_BATCH === '1';
  if (!enabled) return <Redirect href="/" />;
  const busy = status === 'PROVISIONING' || status === 'RUNNING';
  const selected = exports[current];

  async function start(selectedBlock: BatchBlock, arm: Arm = 'connected') {
    if (active.current) return;
    active.current = true;
    const sessionId = 'b' + Crypto.randomUUID().replace(/-/g, '');
    setSession(sessionId); setBlock(selectedBlock); setExports([]); setCurrent(0);
    setStatus('PROVISIONING'); setDetail('Checking assets.');
    let finished = 0;
    const createdImages: string[] = [];
    const startUtc = new Date().toISOString();
    const started = performance.now();
    try {
      if (!Device.isDevice || !nativeEtAvailable()) throw new Error('Physical device and native ExecuTorch required.');
      const items = BATCH_FIXTURES.filter(f => f.block === selectedBlock);
      if (items.length !== 20 || new Set(items.map(f => f.id)).size !== 20 ||
          items.filter(f => f.modality === 'text').length !== 10 ||
          items.filter(f => f.modality === 'vision').length !== 10) throw new Error('Unbalanced fixture block.');
      const before = await net();
      if (before.connected !== true || before.reachable === false) throw new Error('This benchmark build requires a connected device at entry.');
      // Alternate modality order between fixed blocks; provisioning order follows execution order.
      const order: Modality[] = selectedBlock === 1 ? ['text', 'vision'] : ['vision', 'text'];
      const setup = {} as Record<Modality, {model_id:string; provision_ms:number; files_preexisting:boolean}>;
      for (const modality of order) {
        const t = performance.now();
        const { card, sources } = cardFor(modality);
        const filesPreexisting = available(sources);
        if (!filesPreexisting) await downloadModel(card, p => setDetail('Provisioning ' + modality + ': ' + Math.round(p.fraction * 100) + '%'));
        if (!available(sources)) throw new Error('Missing model files after download: ' + modality);
        setup[modality] = {model_id:card.slug, provision_ms:performance.now()-t, files_preexisting: filesPreexisting};
      }
      const device = { is_device: Device.isDevice, manufacturer: Device.manufacturer, brand: Device.brand, model_name: Device.modelName,
        model_id: Device.modelId, os: Platform.OS, os_version: Device.osVersion, os_build: Device.osBuildId, memory_bytes: Device.totalMemory };
      const prepared = new Map<string, {id:string; prompt:string; uri?:string}>();
      for (const f of items) {
        const uri = f.modality === 'vision' ? await imageFile(f, sessionId) : undefined;
        if (uri) createdImages.push(uri);
        prepared.set(f.id, {id:f.id, prompt:f.prompt, uri});
      }
      // The offline arm uses a pre-generation gate AFTER every asset has been provisioned.
      // No input fixture or model is fetched after this boundary.
      const offlineGateSamples: Net[] = [];
      if (arm === 'provisioned_offline_reported') {
        setDetail('OFFLINE_GATE_READY');
        console.info('BTS_OFFLINE_GATE_READY ' + sessionId);
        const deadline = performance.now() + 90000;
        while (performance.now() < deadline) {
          const sample = await net();
          if (!isDisconnected(sample)) offlineGateSamples.length = 0;
          else offlineGateSamples.push(sample);
          if (offlineGateSamples.length >= 2) break;
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
        if (offlineGateSamples.length < 2) throw new Error('Offline gate not qualified; no inference started.');
        console.info('BTS_OFFLINE_GATE_PASSED ' + sessionId);
      }
      const inferenceEntry = await net();
      if (arm === 'provisioned_offline_reported' && !isDisconnected(inferenceEntry))
        throw new Error('Network returned before inference.');
      const beforeById = new Map<string,Net>();
      setStatus('RUNNING'); setDetail('Running fixed block ' + selectedBlock);
      console.info('BTS_BATCH_BEGIN ' + sessionId + ' ' + selectedBlock + ' ' + BATCH_MANIFEST_SHA256);
      for (const modality of order) {
        const cohort = items.filter(f => f.modality === modality);
        await runWarmRuntimeBatch(modality, cohort.map(f => prepared.get(f.id)!), async event => {
          const f = cohort.find(f => f.id === event.fixture_id);
          if (!f) throw new Error('Unexpected runtime event fixture.');
          const after = await net();
          const comparatorStart = performance.now();
          const comparatorAnswer = f.modality === 'text' ? solveResearchArithmetic(f.prompt) : null;
          const comparator = comparatorAnswer === null ? null : {
            arm: 'deterministic_js_arithmetic', output_text: comparatorAnswer,
            latency_ms: performance.now()-comparatorStart, native_model_used: false,
          };
          const actualBefore = beforeById.get(f.id) ?? null;
          const connected = actualBefore?.connected === true && actualBefore.reachable !== false &&
            after.connected === true && after.reachable !== false;
          const record = {
            schema_version: 1, evidence_kind: 'expanded_direct_runtime_batch_observation',
            session_id: sessionId, block: selectedBlock, fixture_manifest_sha256: BATCH_MANIFEST_SHA256,
            sequence: finished, session_start_utc: startUtc,
            fixture_id: f.id, modality: f.modality, family: f.family, prompt: f.prompt,
            source_image_sha256: f.sha256 ?? null,
            device, model: setup[modality], model_digest_status: 'not_independently_verified',
            condition: connected ? 'direct_warm_connected_reported' : 'direct_warm_network_state_unverified',
            network_session_entry: before, network_before: actualBefore, network_after: after,
            experiment_arm: arm, inference_entry: inferenceEntry, offline_gate_samples: offlineGateSamples,
            runtime: event, comparator, limits,
          };
          const raw = JSON.stringify(record) + '\n';
          const file = new File(Paths.document, 'bts-batch-' + sessionId + '-' + f.id + '.json');
          file.create(); await file.write(raw);
          const digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, raw);
          if (asHex(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, await file.bytes())) !== digest) throw new Error('Persisted record digest mismatch.');
          const chunks = splitQualificationPayload(raw);
          // Console evidence is a parallel transport for provider log capture.
          // Host MUST independently verify complete numbered chunks + SHA-256.
          console.info('BTS_BATCH_RECORD ' + sessionId + ' ' + f.id + ' ' + chunks.length + ' ' + digest);
          chunks.forEach((chunk, i) => console.info('BTS_BATCH_CHUNK ' + sessionId + ' ' + f.id + ' ' + i + ' ' + chunk));
          console.info('BTS_BATCH_END_RECORD ' + sessionId + ' ' + f.id);
          finished += 1;
          setExports(prior => [...prior, {fixture:f.id,digest,chunks}]);
          setDetail('Finished ' + finished + '/20 records: ' + f.id);
          if (arm === 'provisioned_offline_reported' && !isDisconnected(after)) throw new Error('Offline state lost during fixture: ' + f.id);
        }, async id => { const sample = await net();
          if (arm === 'provisioned_offline_reported' && !isDisconnected(sample)) throw new Error('Offline state lost before fixture: ' + id);
          beforeById.set(id, sample); setDetail('Running ' + id + ' (' + finished + '/20)'); });
      }
      if (finished !== 20) throw new Error('Block missing one or more outcome records.');
      const duration = performance.now() - started;
      console.info('BTS_BATCH_COMPLETE ' + sessionId + ' ' + finished + ' ' + Math.round(duration));
      setStatus('COMPLETE'); setDetail('20 outcome records exported; host must independently validate and score.');
    } catch (e) {
      console.info('BTS_BATCH_ERROR ' + sessionId + ' ' + finished + ' ' + String(e).slice(0, 500));
      setStatus('ERROR'); setDetail(String(e));
    } finally {
      // Use only test fixtures created by this session. Record files are retained.
      for (const uri of createdImages) {
        try { new File(uri).delete(); } catch { /* cache cleaned separately */ }
      }
      active.current = false;
    }
  }
  const field = (id:string, value:string, multiline = false) => (
    <TextInput testID={id} accessibilityLabel={id} value={value} editable={false} multiline={multiline} style={styles.field} />
  );
  return (
    <View style={styles.shell}>
      <View style={styles.header}>
        {field('bts-batch-status',status)}
        {field('bts-batch-session',session)}
        {field('bts-batch-block',block === null ? '' : String(block))}
        {field('bts-batch-count',String(exports.length))}
        <View style={styles.controls}>
          <Button title="Block 1" accessibilityLabel="bts-batch-start-1" testID="bts-batch-start-1" disabled={busy} onPress={() => void start(1)} />
          <Button title="Block 2" accessibilityLabel="bts-batch-start-2" testID="bts-batch-start-2" disabled={busy} onPress={() => void start(2)} />
        </View>
        <View style={styles.controls}>
          <Button title="Offline B1" accessibilityLabel="bts-batch-offline-1" testID="bts-batch-offline-1" disabled={busy} onPress={() => void start(1, 'provisioned_offline_reported')} />
          <Button title="Offline B2" accessibilityLabel="bts-batch-offline-2" testID="bts-batch-offline-2" disabled={busy} onPress={() => void start(2, 'provisioned_offline_reported')} />
        </View>
        {field('bts-batch-detail',detail,true)}
        <View style={styles.controls}>
          <Button title="Previous" accessibilityLabel="bts-batch-previous" testID="bts-batch-previous" disabled={current<=0} onPress={() => setCurrent(v => Math.max(0,v-1))}/>
          <Button title="Next" accessibilityLabel="bts-batch-next" testID="bts-batch-next" disabled={current+1>=exports.length} onPress={() => setCurrent(v => Math.min(exports.length-1,v+1))}/>
        </View>
        {field('bts-batch-index',String(current))}
        {field('bts-batch-fixture',selected?.fixture ?? '')}
        {field('bts-batch-digest',selected?.digest ?? '',true)}
        {field('bts-batch-chunk-count',String(selected?.chunks.length ?? 0))}
      </View>
      <ScrollView key={current} testID="bts-batch-export-scroll" accessibilityLabel="bts-batch-export-scroll" contentContainerStyle={styles.export}>
        {selected?.chunks.map((chunk,i) => <TextInput key={i} testID={'bts-batch-export-'+i} accessibilityLabel={'bts-batch-export-'+i} value={chunk} editable={false} multiline style={styles.chunk}/>)}
        <Text style={styles.text}>Research-only direct-runtime batch; outcome records include failures. No full app, energy, or independent privacy measurement.</Text>
      </ScrollView>
    </View>
  );
}
const styles=StyleSheet.create({
  shell:{flex:1,paddingTop:56,backgroundColor:'#0f172a'}, header:{paddingHorizontal:12,gap:2,paddingBottom:4},
  controls:{flexDirection:'row',justifyContent:'space-evenly'}, field:{color:'#fff',borderWidth:1,borderColor:'#64748b',fontSize:11,minHeight:23,paddingHorizontal:4,paddingVertical:2},
  export:{padding:12,gap:4},chunk:{color:'#fff',borderWidth:1,borderColor:'#64748b',fontSize:12,minHeight:66,padding:4},
  text:{color:'#fff'},
});
