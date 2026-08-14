import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, TextInput } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { deleteTool, listTools, saveTool } from '@/lib/tools/store';
import type { DeclarativeTool } from '@/lib/tools/types';

export default function ToolsScreen() {
  const [tools, setTools] = useState<DeclarativeTool[]>([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [url, setUrl] = useState('');
  const [allow, setAllow] = useState('');
  const [needsNetwork, setNeedsNetwork] = useState(true);
  const [action, setAction] = useState<'http' | 'location' | 'template'>('http');

  async function refresh() {
    try {
      setTools(await listTools());
    } catch {
      setTools([]);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <ThemedText type="title">No-code tools</ThemedText>
      <ThemedText type="small">JSON tools only. No JavaScript in v1.</ThemedText>
      <TextInput placeholder="Name" value={name} onChangeText={setName} style={styles.input} />
      <TextInput placeholder="What the brain reads" value={description} onChangeText={setDescription} style={styles.input} />
      <ThemedView style={styles.row}>
        {(['http', 'location', 'template'] as const).map((a) => (
          <Pressable key={a} onPress={() => setAction(a)}>
            <ThemedText type="smallBold">{action === a ? `[${a}]` : a}</ThemedText>
          </Pressable>
        ))}
      </ThemedView>
      {action === 'http' ? (
        <TextInput placeholder="https://example.com" value={url} onChangeText={setUrl} style={styles.input} />
      ) : null}
      <TextInput placeholder="allowed domain (example.com)" value={allow} onChangeText={setAllow} style={styles.input} />
      <ThemedView style={styles.row}>
        <ThemedText>Needs internet</ThemedText>
        <Switch value={needsNetwork} onValueChange={setNeedsNetwork} />
      </ThemedView>
      <Pressable
        style={styles.btn}
        onPress={async () => {
          if (!name) return;
          await saveTool({
            id: `${Date.now()}`,
            name,
            description: description || name,
            needsNetwork: action === 'http' ? true : needsNetwork,
            action,
            params: {
              url,
              domainAllowlist: allow ? [allow] : [],
              template: '{{input}}',
            },
          });
          setName('');
          setDescription('');
          setUrl('');
          await refresh();
        }}>
        <ThemedText type="smallBold">Save tool</ThemedText>
      </Pressable>
      {tools.map((t) => (
        <ThemedView key={t.id} type="backgroundElement" style={styles.card}>
          <ThemedText type="smallBold">{t.name}</ThemedText>
          <ThemedText type="small">
            {t.description}
            {t.needsNetwork ? ' · needs internet' : ''}
          </ThemedText>
          <Pressable onPress={async () => { await deleteTool(t.id); await refresh(); }}>
            <ThemedText type="small">Delete</ThemedText>
          </Pressable>
        </ThemedView>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: Spacing.three, gap: Spacing.two },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 10, padding: 10 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  btn: { padding: 12, backgroundColor: '#eee', borderRadius: 12, alignSelf: 'flex-start' },
  card: { padding: Spacing.two, borderRadius: 12, gap: 4 },
});
