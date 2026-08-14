import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { getInferenceEngine } from '@/lib/inference';
import {
  downloadModel,
  listInstalled,
  ramTierGb,
  removeInstalled,
  STARTER_MODELS,
  warnIfTooBig,
} from '@/lib/models/registry';

export default function ModelsScreen() {
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [installed, setInstalled] = useState<string[]>([]);
  const ram = ramTierGb();

  async function refresh() {
    try {
      const rows = await listInstalled();
      setInstalled(rows.map((r) => r.slug));
    } catch {
      setInstalled([]);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <ThemedText type="title">Models</ThemedText>
      <ThemedText type="small">This phone has about {ram} GB RAM. Cactus CQ bundles, not GGUF files.</ThemedText>
      {STARTER_MODELS.map((m) => {
        const warn = warnIfTooBig(m);
        const p = progress[m.slug];
        const on = installed.includes(m.slug);
        return (
          <ThemedView key={m.slug} type="backgroundElement" style={styles.card}>
            <ThemedText type="smallBold">
              {m.name} · {m.kind} · {m.sizeMb} MB
            </ThemedText>
            {warn ? <ThemedText type="small">{warn}</ThemedText> : null}
            {p != null && p < 1 ? <ThemedText type="small">Downloading {Math.round(p * 100)}%</ThemedText> : null}
            <Pressable
              style={styles.btn}
              onPress={async () => {
                if (warn) {
                  const go = await new Promise<boolean>((resolve) => {
                    Alert.alert('Might not fit', warn, [
                      { text: 'Cancel', onPress: () => resolve(false) },
                      { text: 'Download anyway', onPress: () => resolve(true) },
                    ]);
                  });
                  if (!go) return;
                }
                const path = await downloadModel(m, (v) => setProgress((s) => ({ ...s, [m.slug]: v })));
                try {
                  await getInferenceEngine().init(m.kind, path);
                } catch (e) {
                  Alert.alert('Loaded folder only', e instanceof Error ? e.message : String(e));
                }
                await refresh();
              }}>
              <ThemedText>{on ? 'Re-download' : 'Download'}</ThemedText>
            </Pressable>
            {on ? (
              <Pressable
                style={styles.btn}
                onPress={async () => {
                  await getInferenceEngine().destroy(m.kind);
                  await removeInstalled(m.slug);
                  await refresh();
                }}>
                <ThemedText>Delete</ThemedText>
              </Pressable>
            ) : null}
          </ThemedView>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: Spacing.three, gap: Spacing.three },
  card: { padding: Spacing.three, borderRadius: 16, gap: 8 },
  btn: { padding: 10, backgroundColor: '#eee', borderRadius: 10, alignSelf: 'flex-start' },
});
