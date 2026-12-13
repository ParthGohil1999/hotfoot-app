import * as Crypto from 'expo-crypto';
import * as Device from 'expo-device';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Network from 'expo-network';
import * as Sharing from 'expo-sharing';
import { Redirect, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Button, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SubpageHeader } from '@/components/shell/headers';
import { Screen } from '@/components/ui/screen';
import { nativeEtAvailable } from '@/lib/et/bootstrap';
import { appTimingState, armAppTiming, cancelAppTiming } from '@/lib/research/app-timing';
import { runRuntimeProbes } from '@/lib/research/runtime';
import { FIXTURES, readPcmFixture, type NetworkLabel, type Probe, type RunCondition } from '@/lib/research/trials';

const PROBES = Object.keys(FIXTURES) as Probe[];

export default function ResearchProbe() {
  const insets = useSafeAreaInsets();
  const [probe, setProbe] = useState<Probe>('text');
  const [condition, setCondition] = useState<RunCondition>('warm');
  const [network, setNetwork] = useState<NetworkLabel>('offline');
  const [deviceId, setDeviceId] = useState('');
  const [buildId, setBuildId] = useState('');
  const [sessionId, setSessionId] = useState('');
  const [repetitions, setRepetitions] = useState('5');
  const [answer, setAnswer] = useState('');
  const [file, setFile] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [exportFile, setExportFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [appTiming, setAppTiming] = useState(appTimingState);
  const running = useRef(false);
  useFocusEffect(useCallback(() => setAppTiming(appTimingState()), []));
  if (process.env.EXPO_PUBLIC_WINGMAN_RESEARCH !== '1' || Platform.OS === 'web') {
    return <Redirect href="/" />;
  }
  const requiresFile = probe === 'vision' || probe === 'stt';

  async function pick() {
    try {
      const selected = await DocumentPicker.getDocumentAsync({
        type: probe === 'vision' ? ['image/png', 'image/jpeg'] : '*/*',
        copyToCacheDirectory: true,
      });
      if (!selected.canceled) setFile(selected.assets[0]);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not open fixture.');
    }
  }

  async function run() {
    if (running.current) return;
    const n = condition === 'process_cold' ? 1 : Number(repetitions);
    if (!deviceId.trim() || !buildId.trim() || !sessionId.trim() || !Number.isInteger(n) || n < 1 || n > 30) {
      setStatus('Set device/build/session IDs and 1–30 repetitions.');
      return;
    }
    if (requiresFile && !file) {
      setStatus('Choose the public fixture first.');
      return;
    }
    running.current = true;
    setBusy(true);
    setStatus('Checking physical device and fixture…');
    let rows = '';
    let count = 0;
    try {
      if (!Device.isDevice || !nativeEtAvailable()) throw new Error('A physical device with the ExecuTorch native module is required.');
      const currentNetwork = await Network.getNetworkStateAsync();
      if (network === 'offline' && currentNetwork.isConnected !== false) {
        throw new Error('Enable airplane mode and turn Wi-Fi off before an offline probe.');
      }
      if (network === 'online' && currentNetwork.isConnected !== true) {
        throw new Error('Connect the device before an online probe.');
      }
      let uri: string | undefined;
      let pcm: Float32Array | undefined;
      let fixtureHash: string | undefined;
      if (requiresFile && file) {
        const fixture = new File(file.uri);
        if (!fixture.exists || !fixture.size || fixture.size > 10 * 1024 * 1024) throw new Error('Choose a local fixture up to 10 MiB.');
        const bytes = await fixture.bytes();
        const digest = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes);
        fixtureHash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
        uri = file.uri;
        if (probe === 'stt') pcm = readPcmFixture(bytes);
      }
      const batch = Crypto.randomUUID();
      const output = new File(Paths.document, `wingman-probe-${batch}.jsonl`);
      setExportFile(null);
      setStatus('Running direct ExecuTorch probes…');
      await runRuntimeProbes(probe, { uri, pcm, answer: answer.trim() || undefined }, n, condition, (observation, assets) => {
        const nextCount = count + 1;
        const row = {
          schema_version: 1,
          run_id: `${batch}-${nextCount}`,
          session_id: sessionId.trim(),
          device_id: deviceId.trim(),
          build_id: buildId.trim(),
          pair_id: null,
          track: 'runtime',
          workload: probe,
          fixture_id: fixtureHash ?? FIXTURES[probe].id,
          model_id: FIXTURES[probe].model,
          condition,
          network,
          recorded_at: new Date().toISOString(),
          device: {
            platform: Platform.OS,
            os_version: Device.osVersion,
            os_build: Device.osBuildId,
            model_name: Device.modelName,
            total_memory_bytes: Device.totalMemory,
          },
          asset_bytes_by_source: assets,
          evidence_kind: 'runtime_probe',
          ...observation,
        };
        rows += `${JSON.stringify(row)}\n`;
        output.write(rows);
        count = nextCount;
        setExportFile(output);
        const timing = row.native_timing_status ? ` · native timing: ${row.native_timing_status.replaceAll('_', ' ')}` : '';
        setStatus(`Saved ${count} ${count === 1 ? 'row' : 'rows'} · latest: ${row.outcome}${timing}`);
      });
      setStatus((text) => `${text}. This measures the runtime path, not the full app.`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Probe did not complete.');
    } finally {
      setBusy(false);
      running.current = false;
    }
  }

  async function share() {
    if (!exportFile) return;
    try {
      if (!(await Sharing.isAvailableAsync())) {
        setStatus('Sharing unavailable; the JSONL remains in the app’s document folder.');
        return;
      }
      await Sharing.shareAsync(exportFile.uri);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not share the export.');
    }
  }

  function armTiming() {
    const ids = { device_id: deviceId.trim(), build_id: buildId.trim(), session_id: sessionId.trim() };
    if (!ids.device_id || !ids.build_id || !ids.session_id) {
      setStatus('Set device/build/session IDs before arming app timing.');
      return;
    }
    if (!Device.isDevice || !nativeEtAvailable() || !armAppTiming(ids)) {
      setStatus('App timing needs a physical device with an available ExecuTorch runtime.');
      return;
    }
    setAppTiming(appTimingState());
    setStatus('Armed. Go to chat and submit one public fixture, then return here.');
  }

  async function shareAppTiming() {
    const record = appTimingState().captured;
    if (!record) return;
    try {
      const file = new File(Paths.document, `wingman-app-timing-${Crypto.randomUUID()}.json`);
      file.write(`${JSON.stringify(record)}\n`);
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri);
      else setStatus('App timing saved locally in the app’s document folder.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not save app timing.');
    }
  }

  return (
    <Screen>
      <SubpageHeader title="Research probes" />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]} keyboardShouldPersistTaps="handled">
        <Text style={styles.text}>Physical-device pilot. Use only public fixtures. The direct runtime path loads provisioned assets and exports observations locally.</Text>
        <View style={styles.row}>
          {PROBES.map((value) => <Button key={value} title={`${value === probe ? '✓ ' : ''}${value}`} disabled={busy} onPress={() => {
            setProbe(value);
            setFile(null);
            setAnswer('');
          }} />)}
        </View>
        <Text style={styles.text}>Model: {FIXTURES[probe].model}</Text>
        <Text style={styles.text}>Device ID (pseudonymous)</Text>
        <TextInput autoCapitalize="none" style={styles.input} value={deviceId} editable={!busy} onChangeText={setDeviceId} />
        <Text style={styles.text}>Build ID (from trial manifest)</Text>
        <TextInput autoCapitalize="none" style={styles.input} value={buildId} editable={!busy} onChangeText={setBuildId} />
        <Text style={styles.text}>Session ID (reuse for the matched app run)</Text>
        <TextInput autoCapitalize="none" style={styles.input} value={sessionId} editable={!busy} onChangeText={setSessionId} />
        <View style={styles.row}>
          <Button title={`State: ${condition}`} disabled={busy} onPress={() => setCondition(condition === 'warm' ? 'process_cold' : 'warm')} />
          <Button title={`Network: ${network}`} disabled={busy} onPress={() => setNetwork(network === 'online' ? 'offline' : 'online')} />
        </View>
        {condition === 'warm' ? <>
          <Text style={styles.text}>Repetitions after one priming call</Text>
          <TextInput keyboardType="number-pad" style={styles.input} value={repetitions} editable={!busy} onChangeText={setRepetitions} />
        </> : <Text style={styles.text}>Force-quit and relaunch before each process-cold trial. Run one repeat.</Text>}
        {requiresFile ? <Button title={file ? 'Change fixture' : 'Choose local fixture'} disabled={busy} onPress={() => void pick()} /> : null}
        {probe === 'vision' ? <>
          <Text style={styles.text}>Reference answer from the fixture manifest (optional)</Text>
          <TextInput style={styles.input} value={answer} editable={!busy} onChangeText={setAnswer} />
        </> : null}
        <Button title="Run local probe" disabled={busy} onPress={() => void run()} />
        <Button title="Share JSONL" disabled={busy || !exportFile} onPress={() => void share()} />
        <Text style={styles.text}>App timing captures one engine operation, including retries. It does not record rendering or score the full task.</Text>
        <Button title={appTiming.armed ? 'Cancel armed app timing' : 'Arm next app generation'} disabled={busy || appTiming.capturing} onPress={() => {
          if (!appTiming.armed) return armTiming();
          cancelAppTiming();
          setAppTiming(appTimingState());
          setStatus('App timing disarmed.');
        }} />
        <Button title="Share captured app timing" disabled={busy || !appTiming.captured} onPress={() => void shareAppTiming()} />
        <Text accessibilityLiveRegion="polite" style={styles.text}>{status}</Text>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  text: { color: '#ffffff' },
  input: { borderWidth: 1, borderColor: '#738099', minHeight: 40, paddingHorizontal: 10, color: '#ffffff', borderRadius: 6 },
});
