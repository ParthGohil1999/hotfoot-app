import { File } from 'expo-file-system';
import { useAudioRecorder } from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AgentStatus } from '@/components/chat/agent-status';
import { AssistantMessage, UserBubble } from '@/components/chat/messages';
import { SuggestionPills } from '@/components/chat/suggestion-pills';
import { AttachSheet } from '@/components/composer/attach-sheet';
import { Composer } from '@/components/composer/composer';
import { ModelSheet, type ChatModelOption } from '@/components/composer/model-sheet';
import { useAppNav } from '@/components/shell/app-nav';
import { CqLeftoverBanner } from '@/components/shell/cq-leftover-banner';
import { ChatHeader } from '@/components/shell/headers';
import { ThemedText } from '@/components/themed-text';
import { Screen } from '@/components/ui/screen';
import type { OrbState } from '@/components/thinking-orb';
import { SkillApprovalSheet } from '@/components/skills/approval-sheet';
import { NetworkPrompt } from '@/components/chat/network-prompt';
import { compileTurn } from '@/lib/agent/turn-policy';
import { runAgentLoop } from '@/lib/agent/loop';
import { impact } from '@/lib/haptics';
import { getChatToolsEnabled, setChatToolsEnabled, getTurnSkillKeys } from '@/lib/skills/prefs';
import { setApprovalHandler, type ApprovalRequest, type ApprovalResult } from '@/lib/skills/approval';
import { getInferenceEngine } from '@/lib/inference';
import { logChat, logChatMessage } from '@/lib/log';
import { ChatModelNeedError, ensureChatModelLoaded, ensureSttForVoice } from '@/lib/models/load';
import { runTurnPrepass } from '@/lib/intent/prepass';
import { pickMatchingFlowMedium, type CapabilityHint } from '@/lib/capabilities/router';
import { listFlows } from '@/lib/flows/store';
import { retrieveSimilarFlows } from '@/lib/flows/embed';
import { keywordTopTools, TOOL_PASS_CAP } from '@/lib/tools/select';
import { retrieveSimilarTools } from '@/lib/tools/embed';
import { sendToolRequest } from '@/lib/tools/send';
import { getTool, listTools } from '@/lib/tools/store';
import { resultWidgetsForBody, toolResultCaption } from '@/lib/tools/fill';
import { displayTitle, type ToolHit } from '@/lib/tools/types';
import {
  CHAT_PREF_AUTO,
  cardForSlug,
  listInstalledChat,
  resolveChatPref,
  setChatModelPref,
} from '@/lib/models/prefs';
import type { ChatRoute } from '@/lib/models/route';
import { isToolJunk, sanitizeChatReply, visibleChatReply, polishLongFormReply } from '@/lib/inference/guardrails';
import { looksLikeLiveFact, looksLikeMemoryAsk, wantsLongForm } from '@/lib/intent/detect';
import { isUnreliableChatModel, needsVerifiedBubble, shouldHideStream } from '@/lib/models/capabilities';
import { ingestChatTurn, ingestText, pauseRagIngest, resumeRagIngest, retrieve, formatRagPrefix, scheduleRagBackfill, type RagHit } from '@/lib/rag';
import { wantsLiveLookup } from '@/lib/tools/web-search';
import { deleteMessage, insertMessage, listMessages, updateMessage, type StoredMessage } from '@/lib/storage/chats';
import type { ThinkNote } from '@/lib/agent/trace';
import type { WidgetAction, WidgetPayload } from '@/lib/widgets/kinds';
import { VoiceSessionOverlay } from '@/components/voice/voice-session-overlay';
import { isVoiceNativeAvailable, useVoiceSession } from '@/hooks/use-voice-session';
import type { SendOpts } from '@/lib/voice/types';
import { ET_STT_RECORDING, ensureMic } from '@/lib/voice/et-audio';
import { VLM_MAX_IMAGES, prepareEtImage } from '@/lib/et/image';

export default function ChatScreen() {
  const insets = useSafeAreaInsets();
  const { conversationId, setOpen } = useAppNav();
  const listRef = useRef<ScrollView>(null);
  const pinUserId = useRef<number | null>(null);
  const pinUserY = useRef(0);
  const turnBottomY = useRef(0);
  const lockMaxY = useRef<number | null>(null);
  const pinnedScrollId = useRef<number | null>(null);
  const [listH, setListH] = useState(0);
  const [pinActive, setPinActive] = useState(false);
  const [text, setText] = useState('');
  const [messages, setMessages] = useState<StoredMessage[]>([]);
  const [orb, setOrb] = useState<OrbState>('breathing');
  const [listening, setListening] = useState(false);
  const [attach, setAttach] = useState(false);
  const [pendingImages, setPendingImages] = useState<string[]>([]);
  const [pendingFiles, setPendingFiles] = useState<{ uri: string; name?: string; mime?: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState('');
  const [toolHits, setToolHits] = useState<ToolHit[]>([]);
  const [liveWidgets, setLiveWidgets] = useState<WidgetPayload[]>([]);
  const [liveThink, setLiveThink] = useState<ThinkNote[]>([]);
  const [chatModel, setChatModel] = useState<{ slug: string; name: string } | null>(null);
  const [chatOptions, setChatOptions] = useState<ChatModelOption[]>([]);
  const [chatPref, setChatPref] = useState(CHAT_PREF_AUTO);
  const [modelSheet, setModelSheet] = useState(false);
  const [toolsEnabled, setToolsEnabled] = useState(true);
  const [approvalReq, setApprovalReq] = useState<(ApprovalRequest & { requestId: string }) | null>(null);
  const approvalResolve = useRef<((r: ApprovalResult) => void) | null>(null);
  const [liveRoute, setLiveRoute] = useState<ChatRoute | null>(null);
  const [capHint, setCapHint] = useState<CapabilityHint | null>(null);
  const [networkPending, setNetworkPending] = useState<{ query: string; message: string } | null>(null);
  const [lastDuration, setLastDuration] = useState<number | undefined>();
  const recorder = useAudioRecorder(ET_STT_RECORDING);
  const pendingRef = useRef({ images: [] as string[], files: [] as { uri: string; name?: string; mime?: string }[] });
  pendingRef.current = { images: pendingImages, files: pendingFiles };

  const voicePaused = attach || modelSheet || Boolean(approvalReq) || Boolean(networkPending);

  const sendRef = useRef<
    (
      content: string,
      imagePaths?: string[],
      echoUser?: boolean,
      historyBase?: StoredMessage[],
      files?: { uri: string; name?: string; mime?: string }[],
      forceFlowId?: string,
      opts?: SendOpts,
    ) => Promise<string | undefined>
  >(() => Promise.resolve(undefined));

  const refreshModel = useCallback(async () => {
    try {
      const chats = await listInstalledChat();
      setChatOptions(
        chats.map((c) => ({
          slug: c.slug,
          kind: c.kind,
          name: cardForSlug(c.slug)?.name ?? c.slug,
        })),
      );
      if (!chats.length) {
        setChatModel(null);
        setChatPref(CHAT_PREF_AUTO);
        return;
      }
      const pref = await resolveChatPref();
      setChatPref(pref);
      if (pref === CHAT_PREF_AUTO) {
        setChatModel({ slug: CHAT_PREF_AUTO, name: 'Auto' });
        return;
      }
      const card = cardForSlug(pref);
      setChatModel({ slug: pref, name: card?.name ?? pref });
    } catch {
      setChatModel(null);
      setChatOptions([]);
    }
  }, []);

  const reload = useCallback(async () => {
    try {
      setMessages(await listMessages(conversationId));
    } catch {
      setMessages([]);
    }
  }, [conversationId]);

  useEffect(() => {
    void reload();
    void refreshModel();
    scheduleRagBackfill();
    setDraft('');
    setToolHits([]);
    setLiveWidgets([]);
    setLiveThink([]);
    setBusy(false);
    setPendingImages([]);
    setPendingFiles([]);
    setLastDuration(undefined);
    pinUserId.current = null;
    lockMaxY.current = null;
    pinnedScrollId.current = null;
    setPinActive(false);
  }, [reload, refreshModel]);

  useEffect(() => {
    if (busy) setOpen(false);
  }, [busy, setOpen]);

  useFocusEffect(
    useCallback(() => {
      setOpen(false);
      void refreshModel();
      void getChatToolsEnabled().then(setToolsEnabled);
    }, [refreshModel, setOpen]),
  );

  useEffect(() => {
    setApprovalHandler(async (req) => {
      return new Promise((resolve) => {
        approvalResolve.current = resolve;
        setApprovalReq(req);
      });
    });
    return () => {
      setApprovalHandler(async () => ({ approved: true, message: 'Allowed.' }));
    };
  }, []);

  const refreshLockMax = useCallback(() => {
    if (pinUserId.current == null) return;
    const pin = Math.max(0, pinUserY.current);
    const bottom = turnBottomY.current;
    lockMaxY.current = listH > 0 ? Math.max(pin, bottom - listH) : pin;
  }, [listH]);

  const scrollPinnedUserToTop = useCallback(
    (animated = true) => {
      if (pinUserId.current == null) return;
      refreshLockMax();
      listRef.current?.scrollTo({ y: Math.max(0, pinUserY.current), animated });
    },
    [refreshLockMax],
  );

  useEffect(() => {
    refreshLockMax();
  }, [refreshLockMax, draft, busy, messages.length]);

  useEffect(() => {
    const q = text.trim();
    if (!q || q.length < 4 || busy) {
      setCapHint(null);
      return;
    }
    const timer = setTimeout(() => {
      void pickMatchingFlowMedium(q).then((hint) => setCapHint(hint));
    }, 350);
    return () => clearTimeout(timer);
  }, [text, busy]);

  function needModelAlert(err: ChatModelNeedError) {
    Alert.alert('Need a model', err.message, [
      { text: 'Not now', style: 'cancel' },
      {
        text: `Get ${err.suggestName}`,
        onPress: () => router.push('/(app)/models'),
      },
    ]);
  }

  const hasModel = chatModel != null;

  const voice = useVoiceSession({
    recorder,
    hasModel,
    voiceAvailable: isVoiceNativeAvailable(),
    getPending: () => pendingRef.current,
    send: (...args) => sendRef.current(...args),
    needModelAlert,
    setOrb,
    paused: voicePaused,
  });

  useEffect(() => {
    void voice.stopVoiceSession();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset voice when switching chats
  }, [conversationId]);

  async function send(
    content: string,
    imagePaths?: string[],
    echoUser = true,
    historyBase?: StoredMessage[],
    files?: { uri: string; name?: string; mime?: string }[],
    forceFlowId?: string,
    opts?: SendOpts,
  ): Promise<string | undefined> {
    const trimmed0 =
      content.trim() ||
      (imagePaths?.length
        ? "What's in this image?"
        : files?.length || pendingFiles.length
          ? 'Read this file.'
          : '');
    if (!trimmed0 || busy || !hasModel) {
      logChat('send skipped', {
        empty: !trimmed0,
        busy,
        hasModel,
        conversationId,
      });
      return;
    }
    let replyText: string | undefined;
    let trimmed = trimmed0;
    let images = imagePaths;
    const fileList = files?.length ? files : pendingFiles;
    const prior = historyBase ?? messages;
    const started = Date.now();

    // Show the user message and clear the composer immediately — routing/RAG run after.
    setOpen(false);
    impact();
    Keyboard.dismiss();
    logChatMessage('you', trimmed0);
    const optimisticUserId = Date.now();
    if (echoUser) {
      const userMsg: Omit<StoredMessage, 'id'> = {
        conversationId,
        role: 'user',
        content: trimmed0,
        images,
        createdAt: optimisticUserId,
      };
      pinUserId.current = optimisticUserId;
      pinnedScrollId.current = null;
      setPinActive(true);
      setMessages((m) => [...m, { ...userMsg, id: optimisticUserId }]);
      void insertMessage(userMsg)
        .then((id) => {
          ingestChatTurn({
            conversationId,
            messageId: id,
            role: 'user',
            content: trimmed0,
            createdAt: userMsg.createdAt,
          });
          if (id !== optimisticUserId) {
            setMessages((m) => m.map((msg) => (msg.id === optimisticUserId ? { ...msg, id } : msg)));
            if (pinUserId.current === optimisticUserId) pinUserId.current = id;
          }
        })
        .catch(() => {
          /* db may not be open on web */
        });
    } else {
      const lastUser = [...prior].reverse().find((m) => m.role === 'user');
      if (lastUser) {
        pinUserId.current = lastUser.id;
        pinnedScrollId.current = null;
        setPinActive(true);
      }
    }
    setText('');
    setPendingImages([]);
    setPendingFiles([]);
    setCapHint(null);
    setNetworkPending(null);
    setBusy(true);
    setDraft('');
    setToolHits([]);
    setLiveWidgets([]);
    setLiveThink([]);
    setOrb('working');
    pauseRagIngest();

    let routed: ChatRoute | null = null;
    const draftBuf = { text: '' };
    const hitsBuf: ToolHit[] = [];
    const widgetBuf: WidgetPayload[] = [];
    const thinkBuf: ThinkNote[] = [];
    let firstToken = true;
    let draftFlush: ReturnType<typeof setTimeout> | null = null;
    try {
      const [catalogRaw, flowCatalogRaw] = await Promise.all([
        listTools().catch(() => [] as Awaited<ReturnType<typeof listTools>>),
        listFlows().catch(() => [] as Awaited<ReturnType<typeof listFlows>>),
      ]);
      const catalog = catalogRaw.filter((t) => t.enabled !== false);
      const flowCatalog = flowCatalogRaw.filter((f) => f.enabled && f.name.trim());
      const [similar, similarFlows] = await Promise.all([
        retrieveSimilarTools(trimmed, catalog, TOOL_PASS_CAP),
        retrieveSimilarFlows(trimmed, flowCatalog, 3),
      ]);
      const hintTools = similar.length ? similar.map((r) => r.tool) : keywordTopTools(trimmed, catalog);
      const hints = hintTools.map((t) => ({ name: t.name, description: t.description }));
      const toolMatchScore = similar[0]?.score;
      const flowHints = similarFlows.map((r) => ({ name: r.flow.name, description: r.flow.description }));
      const flowMatchScore = similarFlows[0]?.score;
      routed = await ensureChatModelLoaded({
        hasImages: Boolean(images?.length),
        text: trimmed,
        files: fileList,
        toolHints: hints,
        toolMatchScore,
        flowHints,
        flowMatchScore,
      });
      if (routed.prepass) {
        const pre = await runTurnPrepass(routed, {
          files: fileList,
          images,
          audio: fileList.filter((f) => /audio/i.test(`${f.mime ?? ''} ${f.name ?? ''} ${f.uri}`)).map((f) => f.uri),
        });
        if (pre.textPrefix) trimmed = `${pre.textPrefix}${trimmed}`;
        images = pre.images;
        routed = await ensureChatModelLoaded({
          hasImages: Boolean(images?.length),
          text: trimmed,
          files: fileList,
          toolHints: hints,
          toolMatchScore,
          flowHints,
          flowMatchScore,
        });
      }
      setLiveRoute(routed);
      const engine = getInferenceEngine();
      logChat('send', {
        conversationId,
        echoUser,
        images: images?.length ?? 0,
        llmLoaded: engine.isLoaded('llm'),
        vlmLoaded: engine.isLoaded('vlm'),
        model: routed.slug,
        lastInitError: engine.lastInitError,
      });
      const longFormTurn = wantsLongForm(trimmed, routed.intent);
      const tinyClamp =
        isUnreliableChatModel(routed.slug) && !longFormTurn
          ? { oneSentence: true as const, maxLen: 160 }
          : { maxLen: 8000 };
      const flushDraft = () => {
        setDraft(
          polishLongFormReply(
            sanitizeChatReply(visibleChatReply(draftBuf.text, { allowThinkFallback: longFormTurn }), tinyClamp),
          ),
        );
      };
      let ragPrefix = '';
      let ragHits: RagHit[] = [];
      const turnPolicy = compileTurn({ text: trimmed, images: images?.length ? ['1'] : [] });
      const hideStream =
        !opts?.voiceTurn &&
        (opts?.hideTextStream ||
          shouldHideStream(routed.slug, {
            knowledge: turnPolicy.knowledge,
            intent: routed.intent,
          }));
      const verifiedBubble =
        !opts?.voiceTurn &&
        (hideStream ||
          needsVerifiedBubble(routed.slug, { memoryTurn: routed.intent === 'memory' }));
      try {
        if (
          looksLikeMemoryAsk(trimmed) ||
          (!wantsLiveLookup(trimmed, []) && !looksLikeLiveFact(trimmed))
        ) {
          ragHits = await retrieve(trimmed, 5, conversationId);
          ragPrefix = formatRagPrefix(ragHits);
        }
      } catch {
        /* rag optional */
      }
      const history = echoUser
        ? [
            ...prior.map((m) => ({ role: m.role, content: m.content, images: m.images })),
            { role: 'user' as const, content: ragPrefix + trimmed, images },
          ]
        : prior.map((m) =>
            m.role === 'user' && m.content === trimmed
              ? { role: m.role, content: ragPrefix + trimmed, images: m.images }
              : { role: m.role, content: m.content, images: m.images },
          );
      const turnKeys = await getTurnSkillKeys();
      // Tools toggle hidden in composer — skills stay enabled.
      const allowedSkillKeys = turnKeys;
      const loopResult = await runAgentLoop({
        messages: history,
        files: fileList,
        allowedSkillKeys,
        forceFlowId,
        prefetchedRoute: routed,
        ragHits: ragHits.map((h) => ({ content: h.content, score: h.score })),
        onEvent: (e) => {
          if (e.type === 'needs_network') {
            setNetworkPending({ query: e.retryQuery, message: e.message });
          }
          if (e.type === 'capability_hint') {
            setCapHint({
              kind: e.kind,
              id: e.id,
              name: e.name,
              label: e.label,
            });
          }
          if (e.type === 'status') {
            logChat('status', { state: e.state });
            setOrb(e.state);
          }
          if (e.type === 'clear') {
            draftBuf.text = '';
            setDraft('');
            firstToken = true;
          }
          if (e.type === 'token') {
            if (verifiedBubble) return;
            setOrb((s) => (s === 'searching' || s === 'listening' ? s : 'composing'));
            if (firstToken) {
              firstToken = false;
              logChat('first token', { ms: Date.now() - started });
            }
            draftBuf.text += e.text;
            const shown = sanitizeChatReply(
              visibleChatReply(draftBuf.text, { allowThinkFallback: longFormTurn }),
              tinyClamp,
            );
            if (shown && (isToolJunk(shown) || !shown.trim())) {
              draftBuf.text = '';
              setDraft('');
              return;
            }
            if (!draftFlush) {
              draftFlush = setTimeout(() => {
                draftFlush = null;
                flushDraft();
              }, opts?.voiceTurn ? 16 : 80);
            }
          }
          if (e.type === 'tool') {
            logChat('tool', { name: e.name, output: e.output.slice(0, 200) });
            hitsBuf.push({
              name: e.name,
              output: e.output,
              steps: e.steps,
              summary: e.summary,
              params: e.params,
              icon: e.icon,
            });
            setToolHits([...hitsBuf]);
          }
          if (e.type === 'widget') {
            widgetBuf.push(e.payload);
            setLiveWidgets([...widgetBuf]);
          }
          if (e.type === 'think') {
            thinkBuf.push({ title: e.title, detail: e.detail });
            setLiveThink([...thinkBuf]);
          }
        },
      });
      if (loopResult.pendingNetwork) {
        setNetworkPending(loopResult.pendingNetwork);
        return undefined;
      }
      const reply = polishLongFormReply(
        sanitizeChatReply(
          visibleChatReply(loopResult.text, { allowThinkFallback: longFormTurn }),
          tinyClamp,
        ),
      );
      if (draftFlush) clearTimeout(draftFlush);
      flushDraft();
      const assistant: Omit<StoredMessage, 'id'> = {
        conversationId,
        role: 'assistant',
        content: reply,
        model: routed
          ? {
              slug: routed.slug,
              name: routed.name,
              kind: routed.kind,
              auto: routed.auto,
              reason: routed.reason,
            }
          : undefined,
        tools: hitsBuf.length ? hitsBuf : undefined,
        widgets: widgetBuf.length ? widgetBuf : undefined,
        think: thinkBuf.length ? thinkBuf : undefined,
        createdAt: Date.now(),
      };
      try {
        const id = await insertMessage(assistant);
        ingestChatTurn({
          conversationId,
          messageId: id,
          role: 'assistant',
          content: reply,
          createdAt: assistant.createdAt,
        });
        setMessages((m) => [...m, { ...assistant, id }]);
      } catch {
        setMessages((m) => [...m, { ...assistant, id: Date.now() + 1 }]);
      }
      const ms = Date.now() - started;
      setLastDuration(ms / 1000);
      logChatMessage('wingman', reply);
      logChat('done', { ms, chars: reply.length });
      replyText = reply;
      return replyText;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      logChat('FAILED', { error: msg, ms: Date.now() - started });
      if (e instanceof ChatModelNeedError) needModelAlert(e);
      else Alert.alert('Chat failed', msg);
      return undefined;
    } finally {
      if (draftFlush) clearTimeout(draftFlush);
      setDraft('');
      setLiveRoute(null);
      setBusy(false);
      pinUserId.current = null;
      pinnedScrollId.current = null;
      lockMaxY.current = null;
      setPinActive(false);
      if (!opts?.voiceTurn) setOrb('breathing');
      setToolHits([]);
      setLiveWidgets([]);
      setLiveThink([]);
      logChat('idle');
      resumeRagIngest();
    }
  }

  sendRef.current = send;

  function patchWidgets(messageId: number, widgets: WidgetPayload[]) {
    setMessages((list) => list.map((m) => (m.id === messageId ? { ...m, widgets } : m)));
    void updateMessage(messageId, { widgets });
  }

  async function fillToolParam(messageId: number, a: WidgetAction) {
    const msg = messages.find((m) => m.id === messageId);
    const widgets = msg?.widgets ?? [];
    const target = widgets.find((w) => w.id === a.id && w.kind === 'optionList');
    if (!target || target.kind !== 'optionList') return;
    const toolId = target.data.toolId;
    const param = target.data.param;
    const value = String(a.extra?.value ?? a.extra?.label ?? '').trim();
    if (!toolId || !param || !value) return;
    const next = widgets.map((w) =>
      w.id === a.id && w.kind === 'optionList' ? { ...w, data: { ...w.data, choice: value } } : w,
    );
    patchWidgets(messageId, next);
    const pending = next.filter((w): w is Extract<WidgetPayload, { kind: 'optionList' }> => w.kind === 'optionList' && w.data.toolId === toolId);
    if (pending.some((w) => !w.data.choice)) return;
    const tool = await getTool(toolId);
    if (!tool) return;
    const vals: Record<string, string> = {};
    for (const w of pending) {
      if (w.data.param && w.data.choice) vals[w.data.param] = w.data.choice;
    }
    setBusy(true);
    setOrb('searching');
    try {
      const ran = await sendToolRequest(tool, vals);
      const snippet = ran.body.replace(/\s+/g, ' ').trim().slice(0, 280);
      const content = ran.ok
        ? toolResultCaption(tool)
        : `That request failed (${ran.status || 'error'}).`;
      const leftover = next.filter((w) => w.kind !== 'optionList');
      const widgets = ran.ok ? [...leftover, ...resultWidgetsForBody(tool, ran.body)] : next;
      const tools: ToolHit[] = [
        ...(msg?.tools ?? []),
        {
          name: tool.name,
          output: ran.body.slice(0, 4000),
          summary: snippet.slice(0, 160),
          icon: 'http',
          params: vals,
        },
      ];
      setMessages((list) => list.map((m) => (m.id === messageId ? { ...m, content, tools, widgets } : m)));
      await updateMessage(messageId, { content, tools, widgets });
    } catch (e) {
      Alert.alert('Tool failed', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      setOrb('breathing');
    }
  }

  function handleWidgetAction(messageId: number, a: WidgetAction) {
    const msg = messages.find((m) => m.id === messageId);
    const widgets = msg?.widgets ?? [];
    if (a.kind === 'questionFlow' && a.action === 'select') {
      const label = String(a.extra?.label ?? a.extra?.optionId ?? '');
      const next = widgets.map((w) =>
        w.id === a.id && w.kind === 'questionFlow'
          ? {
              ...w,
              data: {
                ...w.data,
                choice: { title: 'Chose', summary: [{ label: 'City', value: label }] },
                options: w.data.options,
              },
            }
          : w,
      );
      patchWidgets(messageId, next);
      if (label) void send(`What's the weather in ${label}?`);
      return;
    }
    if (a.kind === 'optionList' && a.action === 'select') {
      const current = widgets.find((w) => w.id === a.id && w.kind === 'optionList');
      if (current?.kind === 'optionList' && current.data.toolId && current.data.param) {
        void fillToolParam(messageId, a);
        return;
      }
      const label = String(a.extra?.label ?? '');
      const follow = String(a.extra?.value ?? label);
      const next = widgets.map((w) =>
        w.id === a.id && w.kind === 'optionList' ? { ...w, data: { ...w.data, choice: label } } : w,
      );
      patchWidgets(messageId, next);
      if (follow) void send(follow);
      return;
    }
    if (a.kind === 'plan' && a.action === 'approve') {
      const next = widgets.map((w) =>
        w.id === a.id && w.kind === 'plan'
          ? {
              ...w,
              data: {
                ...w.data,
                outcome: 'approved' as const,
                todos: w.data.todos.map((t) => ({ ...t, status: 'completed' as const })),
              },
            }
          : w,
      );
      patchWidgets(messageId, next);
      void send('Approved this plan. Continue.');
      return;
    }
    if (a.kind === 'messageDraft' && (a.action === 'send' || a.action === 'cancel')) {
      const outcome: 'sent' | 'cancelled' = a.action === 'send' ? 'sent' : 'cancelled';
      const next = widgets.map((w) =>
        w.id === a.id && w.kind === 'messageDraft'
          ? { ...w, data: { ...w.data, outcome } }
          : w,
      );
      patchWidgets(messageId, next);
    }
  }

  async function afterAttachSheetCloses() {
    Keyboard.dismiss();
    // The attach UI is a Modal. Presenting Photos/Camera while it is still
    // dismissing is a no-op on iOS.
    await new Promise((r) => setTimeout(r, 400));
  }

  async function pickDoc() {
    setAttach(false);
    await afterAttachSheetCloses();
    try {
      const DocumentPicker = await import('expo-document-picker');
      const res = await DocumentPicker.getDocumentAsync({
        type: ['text/plain', 'application/pdf', 'audio/*'],
      });
      if (res.canceled || !res.assets[0]) return;
      const asset = res.assets[0];
      setPendingFiles((prev) => [
        ...prev,
        { uri: asset.uri, name: asset.name, mime: asset.mimeType },
      ]);
      try {
        const body = await new File(asset.uri).text();
        await ingestText(asset.name, body.slice(0, 20000));
      } catch {
        /* audio / PDF */
      }
    } catch (e) {
      Alert.alert('File', e instanceof Error ? e.message : String(e));
    }
  }

  async function pickImage(fromCamera: boolean) {
    setAttach(false);
    await afterAttachSheetCloses();
    try {
      const vision =
        chatPref === CHAT_PREF_AUTO || cardForSlug(chatPref)?.kind === 'vlm';
      const max = vision ? VLM_MAX_IMAGES : 1;
      const ImagePicker = await import('expo-image-picker');
      if (fromCamera) {
        const cam = await ImagePicker.requestCameraPermissionsAsync();
        if (!cam.granted) {
          Alert.alert('Camera', 'Allow the camera in iOS Settings for Wingman Research.');
          return;
        }
      }
      const opts: import('expo-image-picker').ImagePickerOptions = {
        mediaTypes: ['images'],
        quality: 0.85,
        preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
        allowsMultipleSelection: !fromCamera && max > 1,
        selectionLimit: max,
      };
      const res = fromCamera
        ? await ImagePicker.launchCameraAsync(opts)
        : await ImagePicker.launchImageLibraryAsync(opts);
      if (res.canceled || !res.assets.length) return;
      const locals: string[] = [];
      for (const asset of res.assets) {
        try {
          locals.push(await prepareEtImage(asset.uri));
        } catch (e) {
          Alert.alert('Photo', e instanceof Error ? e.message : String(e));
        }
      }
      if (!locals.length) return;
      setPendingImages((prev) => {
        if (max <= 1) return locals.slice(0, 1);
        return [...prev, ...locals].slice(-max);
      });
      for (const [i, local] of locals.entries()) {
        try {
          const { ingestImage } = await import('@/lib/rag');
          await ingestImage(res.assets[i]?.fileName ?? 'photo', local);
        } catch {
          /* CLIP optional */
        }
      }
    } catch (e) {
      Alert.alert('Photo', e instanceof Error ? e.message : String(e));
    }
  }

  const armed = useRef(false);

  async function holdMic() {
    if (!hasModel || voice.voiceSessionActive) return;
    const ok = await ensureMic();
    if (!ok) {
      Alert.alert('Microphone', 'Allow the mic in Settings to talk.');
      return;
    }
    try {
      await ensureSttForVoice();
      const engine = getInferenceEngine();
      setListening(true);
      setOrb('listening');
      await recorder.prepareToRecordAsync();
      recorder.record();
      armed.current = true;
    } catch (e) {
      armed.current = false;
      setListening(false);
      if (e instanceof ChatModelNeedError) needModelAlert(e);
      else Alert.alert('Microphone', e instanceof Error ? e.message : String(e));
    }
  }

  async function releaseMic() {
    setListening(false);
    if (!armed.current) return;
    armed.current = false;
    try {
      await recorder.stop();
    } catch {
      return;
    }
    const uri = recorder.uri;
    if (!uri) return;
    const engine = getInferenceEngine();
    const stt = await engine.transcribe({ audioPath: uri });
    if (stt.response) {
      setText((prev) => (prev.trim() ? `${prev.trim()} ${stt.response}` : stt.response));
    } else Alert.alert('Dictation', stt.error ?? 'No speech detected.');
  }

  async function regenerate() {
    if (busy) return;
    const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant');
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    if (!lastUser) return;
    const next = lastAssistant ? messages.filter((x) => x.id !== lastAssistant.id) : messages;
    if (lastAssistant) {
      try {
        await deleteMessage(lastAssistant.id);
      } catch {
        /* ignore */
      }
      setMessages(next);
    }
    await send(lastUser.content, lastUser.images, false, next);
  }

  const empty = messages.length === 0 && !busy;
  const modelLabel = chatModel?.name ?? 'No model';
  const shareText = messages.map((m) => `${m.role === 'user' ? 'You' : 'Wingman'}: ${m.content}`).join('\n\n');

  function openModelPicker() {
    if (chatOptions.length > 1) setModelSheet(true);
    else router.push('/(app)/models');
  }

  return (
    <Screen>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ChatHeader shareText={shareText} menuDisabled={busy} />
        <View style={{ paddingHorizontal: 16 }}>
          <CqLeftoverBanner />
        </View>
        {empty ? (
          <View style={styles.empty}>
            <ThemedText type="display" style={styles.greet}>
              How can I help you today?
            </ThemedText>
          </View>
        ) : (
          <ScrollView
            ref={listRef}
            style={[styles.flex, voice.voiceSessionActive && styles.listHidden]}
            contentContainerStyle={styles.list}
            keyboardDismissMode="interactive"
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            scrollEventThrottle={16}
            onScroll={(e) => {
              if (pinUserId.current == null) return;
              const max = lockMaxY.current;
              if (max == null) return;
              if (e.nativeEvent.contentOffset.y > max) {
                listRef.current?.scrollTo({ y: max, animated: false });
              }
            }}
            onLayout={(e) => setListH(e.nativeEvent.layout.height)}>
            {messages.map((m, i) => {
              if (m.role === 'user') {
                return (
                  <View
                    key={m.id}
                    onLayout={(e) => {
                      if (pinUserId.current !== m.id) return;
                      pinUserY.current = e.nativeEvent.layout.y;
                      if (pinnedScrollId.current === m.id) return;
                      pinnedScrollId.current = m.id;
                      requestAnimationFrame(() => scrollPinnedUserToTop(true));
                    }}>
                    <UserBubble text={m.content} images={m.images} createdAt={m.createdAt} />
                  </View>
                );
              }
              const prev = messages[i - 1];
              const dur =
                i === messages.length - 1 && lastDuration != null
                  ? lastDuration
                  : prev?.role === 'user'
                    ? Math.max(0, (m.createdAt - prev.createdAt) / 1000)
                    : undefined;
              const isLast = i === messages.length - 1;
              return (
                <AssistantMessage
                  key={m.id}
                  text={m.content}
                  createdAt={m.createdAt}
                  durationSec={dur}
                  model={m.model}
                  tools={m.tools}
                  widgets={m.widgets}
                  think={m.think}
                  onWidgetAction={isLast ? (a) => handleWidgetAction(m.id, a) : undefined}
                  onRegenerate={isLast ? () => void regenerate() : undefined}
                />
              );
            })}
            {busy && !voice.voiceSessionActive ? (
              <View style={styles.live}>
                <AgentStatus
                  state={listening ? 'listening' : orb}
                  using={liveRoute ? { name: liveRoute.name, reason: liveRoute.reason } : undefined}
                />
                <AssistantMessage
                  text={draft && !isToolJunk(draft) ? draft : ''}
                  streaming
                  tools={toolHits}
                  widgets={liveWidgets}
                  think={liveThink}
                  model={liveRoute ?? undefined}
                />
              </View>
            ) : null}
            {networkPending && !busy ? (
              <NetworkPrompt
                message={networkPending.message}
                onRetry={() => {
                  const q = networkPending.query;
                  setNetworkPending(null);
                  void send(q, undefined, false);
                }}
              />
            ) : null}
            <View
              style={{ height: 1 }}
              onLayout={(e) => {
                turnBottomY.current = e.nativeEvent.layout.y + e.nativeEvent.layout.height;
                refreshLockMax();
              }}
            />
            {pinActive && listH > 0 ? <View style={{ height: listH }} pointerEvents="none" /> : null}
          </ScrollView>
        )}

        {voice.voiceSessionActive ? (
          <VoiceSessionOverlay
            phase={voice.phase}
            liveTranscript={voice.liveTranscript}
            lockedTranscript={voice.lockedTranscript}
            sessionReply={voice.sessionReply}
            sessionKey={voice.sessionKey}
            orb={orb}
            busy={busy}
            draft={draft}
            toolHits={toolHits}
            liveThink={liveThink}
            liveWidgets={liveWidgets}
            liveRoute={liveRoute ? { name: liveRoute.name, reason: liveRoute.reason } : null}
            onStopSession={() => void voice.stopVoiceSession()}
          />
        ) : null}
        <View style={[styles.dock, { paddingBottom: Math.max(insets.bottom, 12), zIndex: voice.voiceSessionActive ? 50 : 0 }]}>
          {empty || capHint ? (
            <View style={styles.pills}>
              <SuggestionPills
                onPick={(prompt) => (hasModel ? void send(prompt) : setText(prompt))}
                extra={
                  capHint
                    ? [
                        {
                          title: capHint.label,
                          icon: 'flash-outline',
                          onPress: () => {
                            const q = text.trim();
                            if (hasModel && q) void send(q, undefined, true, undefined, undefined, capHint.id);
                          },
                        },
                      ]
                    : undefined
                }
              />
            </View>
          ) : null}
          {pendingFiles.length ? (
            <ThemedText type="meta" themeColor="textSecondary" style={{ paddingHorizontal: 8, paddingBottom: 6 }}>
              File: {pendingFiles.map((f) => f.name ?? 'attachment').join(', ')}
            </ThemedText>
          ) : null}
          {/* Tools toggle hidden — restore toolsEnabled + onToolsToggle props to re-enable */}
          <Composer
            value={text}
            onChange={setText}
            listening={listening}
            disabled={!hasModel}
            voiceAvailable={isVoiceNativeAvailable()}
            voiceSessionActive={voice.voiceSessionActive}
            micDisabled={voice.voiceSessionActive}
            placeholder={hasModel ? 'Send a message...' : 'Download a model to chat'}
            modelLabel={modelLabel}
            pendingImages={pendingImages}
            hasFile={pendingFiles.length > 0}
            onRemoveImage={(i) => setPendingImages((imgs) => imgs.filter((_, idx) => idx !== i))}
            onAttach={() => setAttach(true)}
            onModel={openModelPicker}
            onSend={() => {
              const imgs = pendingImages;
              const files = pendingFiles;
              const caption = text;
              const inVoice = voice.voiceSessionActive;
              setText('');
              setPendingImages([]);
              setPendingFiles([]);
              void (async () => {
                if (inVoice) await voice.interruptForTextSend();
                const reply = await send(
                  caption,
                  imgs.length ? imgs : undefined,
                  true,
                  undefined,
                  files,
                  undefined,
                  inVoice ? { voiceTurn: true } : undefined,
                );
                if (reply && inVoice) await voice.deliverReply(reply);
              })();
            }}
            onVoiceStart={() => void voice.startVoiceSession()}
            onVoiceStop={() => void voice.stopVoiceSession()}
            onMicIn={holdMic}
            onMicOut={releaseMic}
          />
        </View>
      </KeyboardAvoidingView>
      <AttachSheet
        visible={attach}
        onClose={() => setAttach(false)}
        onPhoto={() => void pickImage(false)}
        onCamera={() => void pickImage(true)}
        onFile={() => void pickDoc()}
      />
      <ModelSheet
        visible={modelSheet}
        selected={chatPref}
        options={chatOptions}
        onClose={() => setModelSheet(false)}
        onPick={(slug) => {
          setModelSheet(false);
          void (async () => {
            await setChatModelPref(slug);
            await refreshModel();
          })();
        }}
        onGetMore={() => {
          setModelSheet(false);
          router.push('/(app)/models');
        }}
      />
      <SkillApprovalSheet
        request={approvalReq}
        onResolve={(r) => {
          approvalResolve.current?.(r);
          approvalResolve.current = null;
          setApprovalReq(null);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  listHidden: { opacity: 0 },
  empty: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  greet: { textAlign: 'center' },
  list: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 48,
    gap: 16,
    alignItems: 'stretch',
  },
  live: { gap: 8 },
  dock: { paddingHorizontal: 12, gap: 10 },
  pills: { paddingBottom: 2 },
});
