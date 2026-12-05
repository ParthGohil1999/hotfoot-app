import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import {
  HubEntityCard,
  HubFilterChips,
  HubHintRow,
  HubScreenTip,
  HubStatsStrip,
} from '@/components/hub';
import { CqLeftoverBanner } from '@/components/shell/cq-leftover-banner';
import { SubpageHeader } from '@/components/shell/headers';
import { PressScale } from '@/components/ui/press-scale';
import { SearchField } from '@/components/ui/search-field';
import { ProgressEmbed } from '@/components/ui/progress-embed';
import { EmptyHint } from '@/components/ui/empty-hint';
import { Screen } from '@/components/ui/screen';
import { Colors, Type } from '@/constants/theme';
import { formatBytes, formatEta, formatRate } from '@/lib/format';
import { getInferenceEngine } from '@/lib/inference';
import { invalidateLoadedModels } from '@/lib/models/load';
import { DownloadCancelledError } from '@/lib/models/et-fetch';
import {
  CHAT_PREF_AUTO,
  getChatModelPref,
  isRagEmbedCard,
  resolveRagEmbedSlug,
  setChatModelPref,
  setRagEmbedSlug,
} from '@/lib/models/prefs';
import { activeDownloadCount, activeDownloadSlugs } from '@/lib/models/download-count';
import {
  STARTER_MODELS,
  cancelModelDownload,
  downloadModel,
  listInstalled,
  onDownloadProgress,
  onDownloadQueue,
  removeInstalled,
  warnIfTooBig,
  type DownloadProgress,
  type DownloadQueueSnap,
} from '@/lib/models/registry';
import type { ModelKind } from '@/lib/inference/types';

const TASKS: { id: 'all' | ModelKind; label: string; icon?: keyof typeof Ionicons.glyphMap; tint?: string }[] = [
  { id: 'all', label: 'All', icon: 'layers-outline', tint: Colors.dark.text },
  { id: 'llm', label: 'Chat', icon: 'chatbubbles-outline', tint: '#60A5FA' },
  { id: 'vlm', label: 'Vision', icon: 'eye-outline', tint: '#C084FC' },
  { id: 'stt', label: 'Speech', icon: 'mic-outline', tint: '#F472B6' },
  { id: 'tts', label: 'Voice', icon: 'volume-high-outline', tint: '#FB923C' },
  { id: 'embed', label: 'Embed', icon: 'git-network-outline', tint: '#4ADE80' },
  { id: 'ocr', label: 'OCR', icon: 'document-text-outline', tint: '#A3E635' },
  { id: 't2i', label: 'Image gen', icon: 'image-outline', tint: '#38BDF8' },
];

const KIND_ICON: Partial<Record<ModelKind, keyof typeof Ionicons.glyphMap>> = {
  llm: 'chatbubbles-outline',
  vlm: 'eye-outline',
  stt: 'mic-outline',
  tts: 'volume-high-outline',
  embed: 'git-network-outline',
  ocr: 'document-text-outline',
  t2i: 'image-outline',
};

const KIND_TINT: Partial<Record<ModelKind, string>> = {
  llm: '#60A5FA',
  vlm: '#C084FC',
  stt: '#F472B6',
  tts: '#FB923C',
  embed: '#4ADE80',
};

export default function ModelsScreen() {
  const [progress, setProgress] = useState<Record<string, DownloadProgress>>({});
  const [queue, setQueue] = useState<DownloadQueueSnap>({ active: null, queued: [] });
  const [installed, setInstalled] = useState<string[]>([]);
  const [ragSlug, setRagSlug] = useState<string | null>(null);
  const [filter, setFilter] = useState<(typeof TASKS)[number]['id']>('all');
  const [activeTab, setActiveTab] = useState<(typeof TASKS)[number]['id']>('all');
  const [query, setQuery] = useState('');
  const busySlugs = useRef(new Set<string>());
  const listRef = useRef<ScrollView>(null);
  const sectionY = useRef<Partial<Record<ModelKind, number>>>({});
  const cardY = useRef<Record<string, number>>({});
  const suppressSpyUntil = useRef(0);
  const engine = getInferenceEngine();

  function stopDownload(slug: string) {
    cancelModelDownload(slug);
    setProgress((s) => {
      const next = { ...s };
      delete next[slug];
      return next;
    });
    void refresh();
    setTimeout(() => void refresh(), 400);
  }

  async function refresh() {
    try {
      const rows = await listInstalled();
      setInstalled(rows.map((r) => r.slug));
      setRagSlug(await resolveRagEmbedSlug());
    } catch {
      setInstalled([]);
      setRagSlug(null);
    }
  }

  useEffect(() => {
    void refresh();
    const offQueue = onDownloadQueue(setQueue);
    const offProgress = onDownloadProgress(setProgress);
    return () => {
      offQueue();
      offProgress();
    };
  }, []);

  function pickFilter(id: (typeof TASKS)[number]['id']) {
    suppressSpyUntil.current = Date.now() + 450;
    setFilter(id);
    setActiveTab(id);
    if (id === 'all') sectionY.current = {};
    listRef.current?.scrollTo({ y: 0, animated: true });
  }

  function syncTabFromScroll(offsetY: number) {
    if (filter !== 'all') return;
    if (Date.now() < suppressSpyUntil.current) return;
    const kinds = TASKS.map((t) => t.id).filter((id): id is ModelKind => id !== 'all');
    let next: (typeof TASKS)[number]['id'] = 'all';
    for (const kind of kinds) {
      const y = sectionY.current[kind];
      if (y != null && y <= offsetY + 48) next = kind;
    }
    setActiveTab((prev) => (prev === next ? prev : next));
  }

  function scrollToSlug(slug: string) {
    const y = cardY.current[slug];
    if (y != null) listRef.current?.scrollTo({ y: Math.max(0, y - 8), animated: true });
  }

  function scrollToDownload() {
    const slug =
      queue.active ??
      queue.queued[0] ??
      activeDownloadSlugs(progress, queue).find((s) => (progress[s]?.fraction ?? 0) < 1);
    if (!slug) return;
    const card = STARTER_MODELS.find((m) => m.slug === slug);
    if (card && filter !== 'all' && card.kind !== filter) {
      suppressSpyUntil.current = Date.now() + 450;
      setFilter('all');
      setActiveTab('all');
      setTimeout(() => scrollToSlug(slug), 120);
      return;
    }
    scrollToSlug(slug);
  }

  const kindOrder = TASKS.map((t) => t.id);
  const q = query.trim().toLowerCase();
  const models = STARTER_MODELS.filter((m) => !m.unavailableReason)
    .filter((m) => filter === 'all' || m.kind === filter)
    .filter((m) => {
      if (!q) return true;
      const hay = [m.name, m.slug, m.kind, m.blurb ?? '', m.bits ?? '', m.hfId ?? ''].join(' ').toLowerCase();
      return hay.includes(q);
    })
    .slice()
    .sort((a, b) => kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind));

  const installedCount = installed.length;
  const downloadingCount = activeDownloadCount(progress, queue);

  const filterChips = TASKS.map((t) => ({
    id: t.id,
    label: t.label,
    icon: t.icon,
    tint: t.tint,
    count:
      t.id === 'all'
        ? STARTER_MODELS.filter((m) => !m.unavailableReason).length
        : STARTER_MODELS.filter((m) => !m.unavailableReason && m.kind === t.id).length,
  }));

  return (
    <Screen>
      <SubpageHeader title="Models" />
      <View style={styles.head}>
        <View style={styles.bannerPad}>
          <CqLeftoverBanner />
        </View>
        <HubStatsStrip
          count={installedCount}
          label="on this phone"
          breakdown={
            <Text style={styles.breakdown}>
              {downloadingCount > 0 ? (
                <Pressable onPress={scrollToDownload} hitSlop={8} accessibilityRole="button" accessibilityLabel="Scroll to downloading models">
                  <Text style={{ color: Colors.dark.accent }}>{downloadingCount} downloading</Text>
                </Pressable>
              ) : (
                <Text style={{ color: Colors.dark.textMute }}>{models.length} in view</Text>
              )}
            </Text>
          }
        />
        <SearchField
          value={query}
          onChangeText={setQuery}
          placeholder="Search models"
          autoCorrect={false}
          autoCapitalize="none"
          clearButtonMode="while-editing"
          returnKeyType="search"
          accessibilityLabel="Search models"
        />
        <HubFilterChips chips={filterChips} value={activeTab} onChange={(id) => pickFilter(id as typeof filter)} />
        <HubHintRow text="Downloads stay on-device. Chat and vision models load automatically after Get." />
        <HubScreenTip text="Tap Get to download · long downloads can be cancelled mid-flight" />
      </View>
      <ScrollView
        ref={listRef}
        style={styles.list}
        contentContainerStyle={styles.wrap}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={(e) => syncTabFromScroll(e.nativeEvent.contentOffset.y)}>
        {models.length === 0 ? (
          <EmptyHint
            title={q ? 'No matching models' : 'Nothing in this group'}
            body={q ? 'Try a different name, slug, or clear the search.' : 'Try another filter chip above.'}
          />
        ) : (
          models.map((m) => {
            const warn = warnIfTooBig(m);
            const p = progress[m.slug];
            const on = installed.includes(m.slug);
            const isActive = queue.active === m.slug;
            const isQueued = queue.queued.includes(m.slug);
            const downloading = isActive || (progress[m.slug] != null && (progress[m.slug]?.fraction ?? 0) < 1);
            const remain = p && p.bytesPerSec > 256 ? (p.totalBytes - p.downloadedBytes) / p.bytesPerSec : 0;
            const eta = remain ? formatEta(remain) : '';
            const busy = downloading || isQueued;
            const tint = KIND_TINT[m.kind] ?? Colors.dark.accent;
            const icon = KIND_ICON[m.kind] ?? 'cube-outline';

            return (
              <View
                key={m.slug}
                onLayout={(e) => {
                  cardY.current[m.slug] = e.nativeEvent.layout.y;
                  if (filter !== 'all') return;
                  const y = e.nativeEvent.layout.y;
                  const prev = sectionY.current[m.kind];
                  if (prev == null || y < prev) sectionY.current[m.kind] = y;
                }}>
                <HubEntityCard
                  icon={icon}
                  iconColor={tint}
                  kindLabel={m.kind}
                  kindColor={tint}
                  badge={on && ragSlug === m.slug && isRagEmbedCard(m) ? 'RAG' : undefined}
                  title={m.name}
                  subtitle={m.blurb ?? undefined}
                  meta={`${m.sizeMb} MB · ${m.minRamGb}+ GB RAM${on ? (engine.loadedSlug(m.kind) === m.slug ? ' · ready' : ' · on disk') : ''}`}
                  trailing={on ? <Ionicons name="checkmark-circle" size={22} color={Colors.dark.ok} /> : undefined}
                  footer={
                    <>
                      {warn ? <Text style={styles.warn}>{warn}</Text> : null}
                      {isQueued && !isActive ? (
                        <ProgressEmbed progress={0} stage="Queued" onStop={() => stopDownload(m.slug)} />
                      ) : null}
                      {isActive ? (
                        <ProgressEmbed
                          progress={p?.fraction ?? 0}
                          stage={p?.note ?? 'Downloading'}
                          detail={[
                            formatBytes(p?.downloadedBytes ?? 0),
                            formatBytes(p?.totalBytes ?? m.sizeMb * 1024 * 1024),
                            formatRate(p?.bytesPerSec ?? 0),
                            eta,
                          ]
                            .filter((part) => part && part !== '—')
                            .join(' · ')}
                          onStop={() => stopDownload(m.slug)}
                        />
                      ) : null}
                      <View style={styles.actions}>
                        {!isActive && (!on || busy || m.unavailableReason) ? (
                          <PressScale
                            disabled={!!m.unavailableReason || (on && !busy)}
                            containerStyle={[styles.btn, (busy || m.unavailableReason || (on && !busy)) && styles.btnOff]}
                            onPress={async () => {
                              if (busy) {
                                stopDownload(m.slug);
                                return;
                              }
                              busySlugs.current.add(m.slug);
                              if (warn) {
                                const go = await new Promise<boolean>((resolve) => {
                                  Alert.alert('Might not fit', warn, [
                                    { text: 'Cancel', onPress: () => resolve(false) },
                                    { text: 'Download anyway', onPress: () => resolve(true) },
                                  ]);
                                });
                                if (!go) {
                                  busySlugs.current.delete(m.slug);
                                  return;
                                }
                              }
                              try {
                                setProgress((s) => ({
                                  ...s,
                                  [m.slug]: {
                                    fraction: 0,
                                    downloadedBytes: 0,
                                    totalBytes: m.sizeMb * 1024 * 1024,
                                    bytesPerSec: 0,
                                  },
                                }));
                                const path = await downloadModel(m, (v) => setProgress((s) => ({ ...s, [m.slug]: v })));
                                invalidateLoadedModels();
                                if (isRagEmbedCard(m) && !(await resolveRagEmbedSlug())) {
                                  await setRagEmbedSlug(m.slug);
                                }
                                setProgress((s) => {
                                  const next = { ...s };
                                  delete next[m.slug];
                                  return next;
                                });
                                await refresh();
                                const ragWant = await resolveRagEmbedSlug();
                                const autoload =
                                  m.kind === 'llm' ||
                                  m.kind === 'vlm' ||
                                  m.kind === 'stt' ||
                                  (m.kind === 'embed' && isRagEmbedCard(m) && ragWant === m.slug) ||
                                  (m.kind === 'tts' && m.et?.path.startsWith('text_to_speech'));
                                if (autoload) {
                                  void getInferenceEngine()
                                    .init(m.kind, path)
                                    .then(() => refresh())
                                    .catch((e) => {
                                      Alert.alert(
                                        'Files downloaded, but the engine did not load',
                                        e instanceof Error ? e.message : String(e),
                                      );
                                    });
                                }
                              } catch (e) {
                                if (!(e instanceof DownloadCancelledError)) {
                                  Alert.alert('Download failed', e instanceof Error ? e.message : String(e));
                                }
                              } finally {
                                busySlugs.current.delete(m.slug);
                                setProgress((s) => {
                                  const next = { ...s };
                                  delete next[m.slug];
                                  return next;
                                });
                              }
                            }}>
                            <Text style={[styles.btnLabel, (busy || m.unavailableReason || on) && styles.btnLabelOff]}>
                              {m.unavailableReason
                                ? 'Unavailable'
                                : isQueued
                                  ? 'Cancel queue'
                                  : isActive
                                    ? 'Stop'
                                    : 'Get'}
                            </Text>
                          </PressScale>
                        ) : null}
                        {on && isRagEmbedCard(m) ? (
                          <PressScale
                            disabled={ragSlug === m.slug}
                            containerStyle={[styles.btn, ragSlug === m.slug && styles.btnOn]}
                            onPress={async () => {
                              if (ragSlug === m.slug) return;
                              await setRagEmbedSlug(m.slug);
                              invalidateLoadedModels();
                              try {
                                await getInferenceEngine().destroy('embed');
                                await getInferenceEngine().init('embed', m.slug);
                              } catch (e) {
                                Alert.alert('RAG model', e instanceof Error ? e.message : String(e));
                              }
                              await refresh();
                            }}>
                            <Text style={styles.btnLabel}>{ragSlug === m.slug ? 'RAG active' : 'Use for RAG'}</Text>
                          </PressScale>
                        ) : null}
                        {on && !busy ? (
                          <PressScale
                            containerStyle={styles.btnGhost}
                            onPress={async () => {
                              const go = await new Promise<boolean>((resolve) => {
                                Alert.alert(
                                  'Delete this model?',
                                  'Removes it from RAM and deletes downloaded files.',
                                  [
                                    { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
                                    { text: 'Delete', style: 'destructive', onPress: () => resolve(true) },
                                  ],
                                );
                              });
                              if (!go) return;
                              try {
                                if (m.kind === 'embed' || getInferenceEngine().loadedSlug(m.kind) === m.slug) {
                                  await getInferenceEngine().destroy(m.kind);
                                }
                                await removeInstalled(m.slug);
                                if ((await getChatModelPref()) === m.slug) await setChatModelPref(CHAT_PREF_AUTO);
                                if (ragSlug === m.slug) {
                                  const next = (await listInstalled()).find((r) => {
                                    const card = STARTER_MODELS.find((c) => c.slug === r.slug);
                                    return card ? isRagEmbedCard(card) : false;
                                  });
                                  await setRagEmbedSlug(next?.slug ?? '');
                                }
                                await refresh();
                              } catch (e) {
                                Alert.alert('Could not delete', e instanceof Error ? e.message : String(e));
                              }
                            }}>
                            <Text style={styles.btnDanger}>Delete</Text>
                          </PressScale>
                        ) : null}
                      </View>
                    </>
                  }
                />
              </View>
            );
          })
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { paddingHorizontal: 16, paddingBottom: 8, gap: 12 },
  bannerPad: { marginHorizontal: -4 },
  breakdown: { ...Type.meta, textAlign: 'right' },
  list: { flex: 1 },
  wrap: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 48, gap: 10 },
  warn: { ...Type.meta, color: Colors.dark.danger, marginTop: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  btn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: Colors.dark.surfaceHover,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  btnOn: { borderColor: Colors.dark.accent, opacity: 0.85 },
  btnOff: { opacity: 0.5 },
  btnGhost: { paddingHorizontal: 12, paddingVertical: 8 },
  btnLabel: { ...Type.meta, color: Colors.dark.text, fontWeight: '700' },
  btnLabelOff: { color: Colors.dark.textMute },
  btnDanger: { ...Type.meta, color: Colors.dark.danger, fontWeight: '700' },
});
