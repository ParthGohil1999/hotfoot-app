import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, TextInput } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth/session';
import { exportBackup, importBackupFromString } from '@/lib/backup/export';
import { getInferenceEngine } from '@/lib/inference';
import { listPublished, paymentsEnabled, publishTool } from '@/lib/marketplace/client';
import { ramTierGb } from '@/lib/models/registry';
import { getSetting, setSetting } from '@/lib/storage/db';
import { listTools } from '@/lib/tools/store';

export default function SettingsScreen() {
  const { session, signOut } = useAuth();
  const engine = getInferenceEngine();
  const [cloud, setCloud] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [temperature, setTemperature] = useState('0.7');
  const [topP, setTopP] = useState('0.9');
  const [topK, setTopK] = useState('40');
  const [maxTokens, setMaxTokens] = useState('512');

  useEffect(() => {
    void (async () => {
      try {
        setCloud((await getSetting('cloudHandoff')) === '1');
        setTemperature((await getSetting('temperature')) ?? '0.7');
        setTopP((await getSetting('topP')) ?? '0.9');
        setTopK((await getSetting('topK')) ?? '40');
        setMaxTokens((await getSetting('maxTokens')) ?? '512');
      } catch {
        /* db after native rebuild */
      }
    })();
  }, []);

  async function saveKnob(key: string, value: string) {
    await setSetting(key, value);
  }

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <ThemedText type="title">Settings</ThemedText>
      <ThemedText type="small">
        {session?.email ?? session?.provider} · RAM ~{ramTierGb()} GB
      </ThemedText>
      <ThemedText type="small">
        Cactus native: {engine.isNativeAvailable ? 'yes' : 'no — use a development build, not Expo Go'}
      </ThemedText>
      <ThemedView style={styles.row}>
        <ThemedText>Cloud handoff (off = local only)</ThemedText>
        <Switch
          value={cloud}
          onValueChange={async (v) => {
            setCloud(v);
            await saveKnob('cloudHandoff', v ? '1' : '0');
          }}
        />
      </ThemedView>
      <ThemedText type="small">TTS: Cactus only (no OS voices)</ThemedText>
      <ThemedText type="small">Payments: {paymentsEnabled() ? 'on' : 'blocked until store-rules pass'}</ThemedText>
      <ThemedView style={styles.row}>
        <ThemedText>Advanced knobs</ThemedText>
        <Switch value={advanced} onValueChange={setAdvanced} />
      </ThemedView>
      {advanced ? (
        <>
          <TextInput
            style={styles.input}
            value={temperature}
            onChangeText={setTemperature}
            onEndEditing={() => saveKnob('temperature', temperature)}
            placeholder="temperature"
          />
          <TextInput
            style={styles.input}
            value={topP}
            onChangeText={setTopP}
            onEndEditing={() => saveKnob('topP', topP)}
            placeholder="top_p"
          />
          <TextInput
            style={styles.input}
            value={topK}
            onChangeText={setTopK}
            onEndEditing={() => saveKnob('topK', topK)}
            placeholder="top_k"
          />
          <TextInput
            style={styles.input}
            value={maxTokens}
            onChangeText={setMaxTokens}
            onEndEditing={() => saveKnob('maxTokens', maxTokens)}
            placeholder="max tokens"
          />
        </>
      ) : null}
      <Pressable style={styles.btn} onPress={() => exportBackup()}>
        <ThemedText>Export backup</ThemedText>
      </Pressable>
      <Pressable
        style={styles.btn}
        onPress={async () => {
          const res = await DocumentPicker.getDocumentAsync({ type: 'application/json' });
          if (res.canceled || !res.assets[0]) return;
          const raw = await new File(res.assets[0].uri).text();
          await importBackupFromString(raw);
          Alert.alert('Imported', 'Chats and tools restored on this phone.');
        }}>
        <ThemedText>Import backup</ThemedText>
      </Pressable>
      <Pressable
        style={styles.btn}
        onPress={async () => {
          try {
            const tools = await listTools();
            const listed = await listPublished();
            Alert.alert(
              'Mailbox',
              listed.length
                ? `${listed.length} published tools`
                : 'No marketplace URL yet. Set EXPO_PUBLIC_MARKETPLACE_URL. Stripe stays off.',
            );
            if (tools[0] && process.env.EXPO_PUBLIC_MARKETPLACE_URL) {
              await publishTool(tools[0]);
            }
          } catch (e) {
            Alert.alert('Mailbox', e instanceof Error ? e.message : String(e));
          }
        }}>
        <ThemedText>Publish tools (account mailbox only)</ThemedText>
      </Pressable>
      <Pressable style={styles.btn} onPress={() => signOut()}>
        <ThemedText>Sign out</ThemedText>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: Spacing.four, gap: Spacing.three },
  btn: { padding: 12, backgroundColor: '#eee', borderRadius: 12 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 10, padding: 10 },
});
