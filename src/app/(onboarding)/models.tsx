import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HubEntityCard, HubFormCard, HubScreenTip } from '@/components/hub';
import { PrimaryButton } from '@/components/ui/primary-button';
import { ProgressEmbed } from '@/components/ui/progress-embed';
import { Screen } from '@/components/ui/screen';
import { Colors, Type } from '@/constants/theme';
import { formatBytes, formatEta, formatRate } from '@/lib/format';
import { essentialOnboardingModels } from '@/lib/onboarding/essential-models';
import { setOnboardingModelsComplete } from '@/lib/onboarding/state';
import { invalidateLoadedModels } from '@/lib/models/load';
import { DownloadCancelledError } from '@/lib/models/et-fetch';
import { isRagEmbedCard, resolveRagEmbedSlug, setRagEmbedSlug } from '@/lib/models/prefs';
import {
  cancelModelDownload,
  downloadModel,
  listInstalled,
  onDownloadQueue,
  type DownloadProgress,
  type DownloadQueueSnap,
} from '@/lib/models/registry';

const ESSENTIAL = essentialOnboardingModels();

export default function OnboardingModelsScreen() {
  const insets = useSafeAreaInsets();
  const [installed, setInstalled] = useState<string[]>([]);
  const [progress, setProgress] = useState<Record<string, DownloadProgress>>({});
  const [queue, setQueue] = useState<DownloadQueueSnap>({ active: null, queued: [] });
  const [running, setRunning] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const started = useRef(false);

  const refreshInstalled = useCallback(async () => {
    const rows = await listInstalled().catch(() => []);
    setInstalled(rows.map((r) => r.slug));
  }, []);

  useEffect(() => {
    void refreshInstalled();
    return onDownloadQueue(setQueue);
  }, [refreshInstalled]);

  const essentialSlugs = ESSENTIAL.map((e) => e.card.slug);
  const readyCount = essentialSlugs.filter((s) => installed.includes(s)).length;
  const allReady = readyCount === essentialSlugs.length;

  async function downloadOne(slug: string) {
    const entry = ESSENTIAL.find((e) => e.card.slug === slug);
    if (!entry || installed.includes(slug)) return;
    setProgress((s) => ({
      ...s,
      [slug]: {
        fraction: 0,
        downloadedBytes: 0,
        totalBytes: entry.card.sizeMb * 1024 * 1024,
        bytesPerSec: 0,
      },
    }));
    try {
      const path = await downloadModel(entry.card, (v) => setProgress((s) => ({ ...s, [slug]: v })));
      invalidateLoadedModels();
      if (isRagEmbedCard(entry.card) && !(await resolveRagEmbedSlug())) {
        await setRagEmbedSlug(entry.card.slug);
      }
      setProgress((s) => {
        const next = { ...s };
        delete next[slug];
        return next;
      });
      await refreshInstalled();
      return path;
    } catch (e) {
      setProgress((s) => {
        const next = { ...s };
        delete next[slug];
        return next;
      });
      if (e instanceof DownloadCancelledError) throw e;
      throw e;
    }
  }

  async function downloadAllMissing() {
    if (running) return;
    setRunning(true);
    try {
      for (const entry of ESSENTIAL) {
        if (installed.includes(entry.card.slug)) continue;
        if (queue.active === entry.card.slug || queue.queued.includes(entry.card.slug)) continue;
        await downloadOne(entry.card.slug);
      }
    } catch (e) {
      if (!(e instanceof DownloadCancelledError)) {
        Alert.alert('Download issue', e instanceof Error ? e.message : String(e));
      }
    } finally {
      setRunning(false);
      await refreshInstalled();
    }
  }

  useEffect(() => {
    if (started.current || allReady) return;
    started.current = true;
    void downloadAllMissing();
  }, [allReady]);

  async function finish() {
    setFinishing(true);
    try {
      await setOnboardingModelsComplete();
      router.replace('/(app)/chat' as never);
    } finally {
      setFinishing(false);
    }
  }

  async function skip() {
    Alert.alert(
      'Skip downloads?',
      'Chat, vision, and voice features need these models. You can download them later from Models.',
      [
        { text: 'Keep downloading', style: 'cancel' },
        {
          text: 'Skip for now',
          style: 'destructive',
          onPress: () => void finish(),
        },
      ],
    );
  }

  const overall =
    essentialSlugs.reduce((sum, slug) => {
      if (installed.includes(slug)) return sum + 1;
      const p = progress[slug];
      if (p) return sum + p.fraction;
      return sum;
    }, 0) / Math.max(essentialSlugs.length, 1);

  return (
    <Screen>
      <ScrollView contentContainerStyle={[styles.body, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
        <Text style={styles.kicker}>Setup</Text>
        <Text style={styles.title}>Download essential models</Text>
        <Text style={styles.lede}>
          Wingman runs on your phone. These models stay on-device for chat, memory, tools, vision, and voice.
        </Text>

        <HubFormCard>
          <ProgressEmbed
            progress={overall}
            stage={allReady ? 'All essential models ready' : running ? 'Downloading…' : `${readyCount} of ${essentialSlugs.length} ready`}
            detail={allReady ? undefined : `${Math.round(overall * 100)}% overall`}
          />
        </HubFormCard>

        <View style={styles.list}>
          {ESSENTIAL.map((entry) => {
            const slug = entry.card.slug;
            const on = installed.includes(slug);
            const isActive = queue.active === slug;
            const isQueued = queue.queued.includes(slug);
            const p = progress[slug];
            const remain = p && p.bytesPerSec > 256 ? (p.totalBytes - p.downloadedBytes) / p.bytesPerSec : 0;
            const eta = remain ? formatEta(remain) : '';

            return (
              <HubEntityCard
                key={entry.id}
                icon={
                  entry.id === 'embed'
                    ? 'git-network-outline'
                    : entry.id === 'vlm'
                      ? 'eye-outline'
                      : entry.id === 'stt'
                        ? 'mic-outline'
                        : entry.id === 'tts'
                          ? 'volume-high-outline'
                          : entry.id === 'tools'
                            ? 'hammer-outline'
                            : 'chatbubbles-outline'
                }
                iconColor={Colors.dark.info}
                kindLabel={entry.label}
                kindColor={Colors.dark.info}
                title={entry.card.name}
                subtitle={entry.description}
                meta={`${entry.card.sizeMb} MB · ${entry.card.minRamGb}+ GB RAM`}
                trailing={on ? <Ionicons name="checkmark-circle" size={22} color={Colors.dark.ok} /> : undefined}
                footer={
                  isQueued && !isActive ? (
                    <ProgressEmbed progress={0} stage="Queued" onStop={() => cancelModelDownload(slug)} />
                  ) : isActive && p ? (
                    <ProgressEmbed
                      progress={p.fraction}
                      stage={p.note ?? 'Downloading'}
                      detail={[formatBytes(p.downloadedBytes), formatBytes(p.totalBytes), formatRate(p.bytesPerSec), eta]
                        .filter((part) => part && part !== '—')
                        .join(' · ')}
                      onStop={() => cancelModelDownload(slug)}
                    />
                  ) : null
                }
              />
            );
          })}
        </View>

        <View style={styles.actions}>
          <PrimaryButton
            label={finishing ? 'Opening Wingman…' : allReady ? 'Continue to Wingman' : 'Continue when ready'}
            block
            disabled={!allReady || finishing}
            busy={finishing}
            onPress={() => void finish()}
          />
          {!allReady ? (
            <PrimaryButton label={running ? 'Downloading…' : 'Retry downloads'} variant="ghost" block disabled={running} onPress={() => void downloadAllMissing()} />
          ) : null}
          {!allReady ? (
            <PrimaryButton label="Skip for now" variant="ghost" block disabled={finishing} onPress={() => void skip()} />
          ) : null}
        </View>
        <HubScreenTip text="Downloads stay on this phone · Wi‑Fi recommended for large models" />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 16, gap: 16 },
  kicker: { ...Type.meta, color: Colors.dark.info, fontWeight: '700', textTransform: 'uppercase' },
  title: { ...Type.display, color: Colors.dark.text },
  lede: { ...Type.body, color: Colors.dark.textMute, lineHeight: 22 },
  list: { gap: 10 },
  actions: { gap: 10, marginTop: 4 },
});
