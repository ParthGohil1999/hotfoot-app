import { getInferenceEngine } from '@/lib/inference';
import type { ChatMessage, ToolDefinition } from '@/lib/inference/types';
import {
  WINGMAN_SYSTEM,
  WINGMAN_SYSTEM_TINY,
  WINGMAN_SYSTEM_TINY_CREATIVE,
  WINGMAN_SYSTEM_CREATIVE,
  WINGMAN_SYSTEM_QWEN_TOOLS,
  isDegenerateText,
  isTrainingLeak,
  sanitizeChatReply,
  isEmptyToolPayload,
  isToolJunk,
  looksLikeCapabilityRefusal,
  phraseGroundedInFact,
  firstChatSentence,
  stripBareToolJson,
  stripThink,
  hideModelPayload,
  extractThink,
  visibleChatReply,
  isWeakLongFormReply,
  polishLongFormReply,
} from '@/lib/inference/guardrails';
import {
  applyGrounding,
  buildGroundingContext,
  topRagChunks,
  type GroundingContext,
  type RagChunk,
} from '@/lib/inference/grounding';
import {
  detectSocialKind,
  formatMemoryQuote,
  pickMetaTemplate,
  pickSocialTemplate,
  safeRefusal,
} from '@/lib/inference/templates';
import { compileTurn } from '@/lib/agent/turn-policy';
import { gatherEvidence, evidenceTexts as packEvidenceTexts, isWeakRagChunk, stripChatStamp } from '@/lib/agent/evidence';
import { completeFromEvidence } from '@/lib/agent/evidence-reply';
import { type GenSettings } from '@/lib/agent/generation';
import { isOnline, NETWORK_PROMPT_MESSAGE, toolNeedsNetwork, isWebSetupOutput } from '@/lib/agent/network';
import { verifyReply } from '@/lib/agent/verify';
import { parseLeakedToolCalls, toolParseTargets, hasToolCallMarkup } from '@/lib/inference/tool-calls';
import { looksLikeEmptySearchDump, userQuery, wantsLiveLookup } from '@/lib/tools/web-search';
import { priorUserQueries, resolveLiveTurn } from '@/lib/tools/live-slots';
import { tryGps, wttrGpsCity } from '@/lib/tools/gps';
import { parseLiveEnvelope, weatherFromOutput, weatherFromLiveText, widgetsFromTool, widgetsFromTurn, withHitSteps, type LocHow, wantsEmailDraft, emailDraftWidget } from '@/lib/widgets/adapt';
import type { WidgetPayload } from '@/lib/widgets/kinds';
import { isReliableToolModel, isToolCapable, isUnreliableChatModel, modelTier } from '@/lib/models/capabilities';
import { looksLikeLiveFact, looksLikeWeatherAsk, wantsLongForm } from '@/lib/intent/detect';
import { ensureChatModelLoaded } from '@/lib/models/load';
import type { ChatRoute } from '@/lib/models/route';
import { getSetting } from '@/lib/storage/db';
import { runDeclarativeTool } from '@/lib/tools/runner';
import { retrieveSimilarTools } from '@/lib/tools/embed';
import type { ToolRunResult } from '@/lib/tools/types';
import { fillToolArgs, isCustomHttpTool, isJsonToolResult, missingFields, paramPickWidgets, toolResultCaption } from '@/lib/tools/fill';
import { selectSkillsForTurn, TOOL_PASS_CAP, keywordTopTools, scoreTool } from '@/lib/tools/select';
import { catalogToLlmTools, resolveSkillByName, type CatalogSkill } from '@/lib/skills/catalog';
import { executeSkillByName } from '@/lib/skills/execute';
import { scoreFlow } from '@/lib/flows/match';
import { fillFlowArgs, routeCapability } from '@/lib/capabilities/router';
import { runFlow } from '@/lib/flows/run';
import { listTools } from '@/lib/tools/store';
import type { DeclarativeTool, ToolHit } from '@/lib/tools/types';
import { logChat } from '@/lib/log';
import { pendingFromTool, pendingFromWidget, pendingFromWidgets, type JobPendingInput } from '@/lib/schedule/pending';
import { missingFlowFields, pendingFromFlow } from '@/lib/schedule/flow-pending';

const MAX_STEPS = 6;

function userFacts(messages: ChatMessage[]): string {
  const names: string[] = [];
  for (const m of messages) {
    if (m.role !== 'user') continue;
    const hit = m.content.match(/\b(?:my name is|i am|i['’]m)\s+([A-Za-z][A-Za-z'-]{1,30})/i);
    if (hit?.[1] && !/^(an|the|not|just|here|going|trying)$/i.test(hit[1])) {
      names.push(hit[1]);
    }
  }
  if (!names.length) return '';
  return `The user's name is ${names[names.length - 1]}. Address them by that name. Do not say you do not know it.`;
}

function lastMessages(messages: ChatMessage[], n = 20): ChatMessage[] {
  const system = messages.filter((m) => m.role === 'system');
  const rest = messages.filter((m) => m.role !== 'system');
  return [...system, ...rest.slice(-n)];
}

function assistantHistory(messages: ChatMessage[]): string[] {
  return messages.filter((m) => m.role === 'assistant').map((m) => m.content);
}

function finishGrounded(
  text: string,
  ctx: GroundingContext,
  onEvent: (e: AgentEvent) => void,
  opts?: { skipVerify?: boolean; oneSentence?: boolean; maxLen?: number },
): string {
  let candidate = text;
  if (!opts?.skipVerify) {
    const checked = verifyReply({
      userText: ctx.userText,
      reply: candidate,
      factualTurn: ctx.factualTurn,
      evidenceTexts: ctx.evidenceTexts,
    });
    if (!checked.ok) {
      logChat('verify fail', { reason: checked.reason, intent: ctx.intent });
      const ev = ctx.evidenceTexts?.find((t) => t.trim() && !isWeakRagChunk(t, ctx.userText))?.trim();
      if (ev) {
        candidate = stripChatStamp(ev).slice(0, 400);
      } else if (ctx.toolFact?.trim()) {
        candidate = ctx.toolFact.trim();
      } else {
        candidate = safeRefusal('no_context');
      }
    }
  }
  candidate = stripChatStamp(candidate);
  const result = applyGrounding(candidate, { ...ctx, skipVerify: opts?.skipVerify ?? ctx.skipVerify }, {
    oneSentence: opts?.oneSentence ?? (ctx.tiny && !ctx.wantsLongForm),
    maxLen: opts?.maxLen ?? (ctx.tiny && !ctx.wantsLongForm ? 120 : undefined),
  });
  if (result.ok) {
    logChat('grounding pass', { path: result.path, tiny: ctx.tiny, chars: result.text.length, intent: ctx.intent });
  } else {
    logChat('grounding fail', {
      reason: result.reason,
      fallbackKind: result.fallbackKind,
      intent: ctx.intent,
      tiny: ctx.tiny,
    });
  }
  const out = hideModelPayload(result.text) || result.text;
  onEvent({ type: 'status', state: 'composing' });
  onEvent({ type: 'final', text: out });
  return out;
}

export type AgentEvent =
  | { type: 'token'; text: string }
  | { type: 'clear' }
  | { type: 'status'; state: 'working' | 'solving' | 'searching' | 'composing' | 'listening' | 'shaping' | 'breathing' | 'connecting' | 'weaving' }
  | { type: 'tool' } & ToolHit
  | { type: 'think'; title: string; detail?: string }
  | { type: 'widget'; payload: WidgetPayload }
  | { type: 'map'; places: { latitude: number; longitude: number; title: string }[] }
  | { type: 'final'; text: string }
  | { type: 'needs_network'; message: string; retryQuery: string }
  | { type: 'capability_hint'; kind: 'flow' | 'recipe'; id: string; name: string; label: string };

export type AgentLoopResult = {
  text: string;
  pendingInput?: JobPendingInput;
  pendingNetwork?: { query: string; message: string };
};

export async function runAgentLoop(params: {
  messages: ChatMessage[];
  onEvent: (e: AgentEvent) => void;
  files?: { uri: string; name?: string; mime?: string }[];
  /** Restrict which catalog skills are offered (catalogKey set). Omit = all enabled. */
  allowedSkillKeys?: Set<string>;
  /** Skip approval prompts (scheduled jobs). */
  unattended?: boolean;
  /** RAG hits for memory grounding (from chat.tsx retrieve). */
  ragHits?: RagChunk[];
  /** Run this flow directly (from composer chip). */
  forceFlowId?: string;
  /** When chat.tsx already routed + loaded the model, skip duplicate embedding routing. */
  prefetchedRoute?: ChatRoute;
}): Promise<AgentLoopResult> {
  const engine = getInferenceEngine();
  logChat('agent start', {
    turns: params.messages.length,
    native: engine.isNativeAvailable,
    llm: engine.isLoaded('llm'),
    vlm: engine.isLoaded('vlm'),
    lastInitError: engine.lastInitError,
  });
  const lastUserMsg = [...params.messages].reverse().find((m) => m.role === 'user');
  const q0raw = lastUserMsg?.content ?? '';
  const q0 = userQuery(q0raw);
  const priorUser = priorUserQueries(params.messages, q0);
  const toolExtra = {
    imagePath: lastUserMsg?.images?.[0],
    filePath: params.files?.[0]?.uri,
    userText: q0,
    priorUser,
  };
  const hasImages = Boolean(lastUserMsg?.images?.length);
  const allTools = await listTools().catch(() => [] as DeclarativeTool[]);
  const enabledForChat = allTools.filter((t) => t.enabled !== false);
  let route: ChatRoute;
  if (params.prefetchedRoute) {
    route = params.prefetchedRoute;
  } else {
    const similar = await retrieveSimilarTools(q0, enabledForChat, TOOL_PASS_CAP);
    const hintRecipes = similar.length ? similar.map((r) => r.tool) : keywordTopTools(q0, enabledForChat);
    route = await ensureChatModelLoaded({
      hasImages,
      text: q0,
      files: params.files,
      toolHints: hintRecipes.map((t) => ({ name: t.name, description: t.description })),
      toolMatchScore: similar[0]?.score,
    });
  }
  const { skills: selectedSkills } =
    isToolCapable(route.slug) && params.allowedSkillKeys !== undefined && params.allowedSkillKeys.size === 0
      ? { skills: [] as CatalogSkill[] }
      : isToolCapable(route.slug)
        ? await selectSkillsForTurn(route.intent, q0, params.allowedSkillKeys)
        : { skills: [] as CatalogSkill[] };
  logChat('agent models', {
    llm: engine.isLoaded('llm'),
    vlm: engine.isLoaded('vlm'),
    slug: route.slug,
    intent: route.intent,
    lastInitError: engine.lastInitError,
  });
  const tools = isToolCapable(route.slug) ? enabledForChat : [];
  const llmTools: ToolDefinition[] = isToolCapable(route.slug)
    ? await catalogToLlmTools(selectedSkills, route.slug)
    : [];
  const parseTargets = toolParseTargets(tools, llmTools);
  const facts = userFacts(params.messages);
  const custom = await getSetting('systemPrompt').catch(() => null);
  const strictFacts = (await getSetting('strictFacts').catch(() => null)) !== '0';
  const slug = route.slug;
  const tiny = isUnreliableChatModel(slug);
  const ragChunks = topRagChunks(params.ragHits);
  const wantsLongFormTurn = wantsLongForm(q0, route.intent);
  const groundCtx = buildGroundingContext({
    userText: q0,
    priorUser,
    assistantHistory: assistantHistory(params.messages),
    facts,
    ragChunks,
    slug,
    tiny,
    intent: route.intent,
    memoryTurn: route.intent === 'memory',
    wantsLongForm: wantsLongFormTurn,
  });
  const baseSystem =
    custom?.trim() ||
    (wantsLongFormTurn
      ? tiny
        ? WINGMAN_SYSTEM_TINY_CREATIVE
        : WINGMAN_SYSTEM_CREATIVE
      : tiny
        ? WINGMAN_SYSTEM_TINY
        : llmTools.length && /qwen3/i.test(route.slug) && !/hammer/i.test(route.slug)
          ? WINGMAN_SYSTEM_QWEN_TOOLS
          : WINGMAN_SYSTEM);
  const system = [baseSystem, facts].filter(Boolean).join('\n');
  const history = lastMessages(
    [{ role: 'system', content: system }, ...params.messages.filter((m) => m.role !== 'system')],
    tiny ? 4 : 20,
  );
  const last = history[history.length - 1];
  if (last?.role === 'user' && facts) {
    last.content = `${facts}\n\nUser: ${last.content}`;
  }
  logChat('prompt', {
    turns: history.length,
    facts: facts || null,
    tools: tools.map((t) => t.name),
    skills: selectedSkills.map((s) => s.name),
    lastUser: last?.content?.slice(0, 120) ?? null,
  });
  let final = '';
  const temperature = Number((await getSetting('temperature').catch(() => null)) ?? '0.6');
  const topP = Number((await getSetting('topP').catch(() => null)) ?? '0.9');
  const maxTokensSetting = Number((await getSetting('maxTokens').catch(() => null)) ?? '256');
  const maxTokens = wantsLongFormTurn
    ? Math.max(maxTokensSetting, tiny ? 512 : 768)
    : maxTokensSetting;
  const repetitionPenalty = Number((await getSetting('repetitionPenalty').catch(() => null)) ?? '1.18');
  const contextStrategy = ((await getSetting('contextStrategy').catch(() => null)) ?? 'sliding') as
    | 'sliding'
    | 'count'
    | 'noop';
  let finalSkipVerify = false;
  let usedTool = false;
  const collected: WidgetPayload[] = [];
  let pendingInput: JobPendingInput | undefined;

  const policy = compileTurn({ text: q0, images: hasImages ? ['1'] : [] });
  const hideStream = policy.hideStream || modelTier(slug) !== 'capable';
  const genSettings: GenSettings = {
    temperature,
    topP,
    maxTokens,
    repetitionPenalty,
    contextStrategy,
  };

  function loopFinish(text: string, opts?: { skipVerify?: boolean }): AgentLoopResult {
    const out = finishGrounded(text, groundCtx, params.onEvent, opts);
    if (params.unattended && !pendingInput) {
      pendingInput = pendingFromWidgets(collected);
    }
    return { text: out, pendingInput };
  }

  function loopFinishNetwork(): AgentLoopResult {
    const message = NETWORK_PROMPT_MESSAGE;
    params.onEvent({ type: 'needs_network', message, retryQuery: q0 });
    params.onEvent({ type: 'clear' });
    return { text: '', pendingNetwork: { query: q0, message } };
  }

  /** Offline tool result → Retry card (not a chat bubble with "needs the internet"). */
  function finishIfToolOffline(ran: Pick<ToolRunResult, 'output' | 'needsNetwork'>): AgentLoopResult | null {
    if (!toolNeedsNetwork(ran)) return null;
    if (params.unattended) {
      return loopFinish('This job needs the internet. Connect and run again.', { skipVerify: true });
    }
    return loopFinishNetwork();
  }

  function factualMissReply(pack: Awaited<ReturnType<typeof gatherEvidence>>): string {
    if (pack.missReason === 'tools_off') {
      return 'Turn on Tools to look this up online.';
    }
    if (pack.missReason === 'no_web_tool') {
      return 'Web search isn’t available right now.';
    }
    if (pack.missReason === 'setup' && pack.setupHint) {
      return pack.setupHint;
    }
    return safeRefusal('no_context');
  }

  function notePending(def: DeclarativeTool, args: Record<string, unknown>) {
    if (!params.unattended) return;
    const p = pendingFromTool(def, args, q0);
    if (p.fields.length) pendingInput = p;
  }
  const enabledTools = allTools.filter((t) => t.enabled !== false);
  const webTool = enabledTools.find((t) => t.name === 'web_search' || t.steps.some((s) => s.action === 'web_search'));
  const wxTool = enabledTools.find(
    (t) => t.name === 'get_weather' || t.id === 'builtin-weather' || /weather/i.test(t.name),
  );
  const toolsOff = params.allowedSkillKeys != null && params.allowedSkillKeys.size === 0;
  const llmToolsOff = toolsOff;
  const weatherKey = wxTool ? `recipe:${wxTool.id}` : '';
  const weatherAllowed =
    Boolean(wxTool) &&
    (params.allowedSkillKeys == null ||
      params.allowedSkillKeys.has(weatherKey) ||
      [...params.allowedSkillKeys].some((k) => /weather/i.test(k)));
  const live = resolveLiveTurn(q0, priorUser);

  if (!hasImages && route.intent === 'social') {
    const kind = detectSocialKind(q0);
    if (kind === 'meta') {
      logChat('meta template', { q: q0.slice(0, 40) });
      params.onEvent({ type: 'clear' });
      return loopFinish(pickMetaTemplate(), { skipVerify: true });
    }
    if (kind) {
      logChat('social template', { kind, q: q0.slice(0, 40) });
      params.onEvent({ type: 'clear' });
      return loopFinish(pickSocialTemplate(kind, q0), { skipVerify: true });
    }
  }

  if (!hasImages && !params.forceFlowId && route.intent === 'meta') {
    logChat('meta template', { q: q0.slice(0, 40) });
    params.onEvent({ type: 'clear' });
    return loopFinish(pickMetaTemplate(), { skipVerify: true });
  }

  // Live / web turns with Tools disabled — explain instead of guessing.
  // Weather uses its own direct path and is excluded here.
  if (
    !hasImages &&
    !params.forceFlowId &&
    llmToolsOff &&
    !looksLikeWeatherAsk(q0) &&
    (route.intent === 'web_search' || route.intent === 'tools' || wantsLiveLookup(q0, priorUser))
  ) {
    params.onEvent({ type: 'clear' });
    return loopFinish('Turn on Tools to look this up online.', { skipVerify: true });
  }

  if (!hasImages && !params.forceFlowId && route.intent === 'factual' && strictFacts) {
    params.onEvent({ type: 'status', state: 'searching' });
    const pack = await gatherEvidence({
      query: q0,
      ragHits: params.ragHits,
      webTool,
      toolsEnabled: !llmToolsOff,
      priorUser,
      requireWeb: true,
      unattended: params.unattended,
      runWebSearch: webTool
        ? async (query) => {
            const ranPack = await runFallback(webTool, query, toolExtra);
            if (toolNeedsNetwork(ranPack.ran) || isWebSetupOutput(ranPack.ran.output)) {
              return ranPack.ran.output;
            }
            emitToolUi(params.onEvent, webTool, ranPack.args, ranPack.ran, query, ranPack.how, collected);
            usedTool = true;
            return (
              hideModelPayload(
                speakFromTool(webTool.name, ranPack.ran.output, ranPack.how) ?? formatRawTool(ranPack.ran.output),
              ) ||
              parseLiveEnvelope(ranPack.ran.output)?.text ||
              null
            );
          }
        : undefined,
    });
    if (pack.needsNetwork) {
      if (params.unattended) {
        return loopFinish('This job needs the internet. Connect and run again.', { skipVerify: true });
      }
      return loopFinishNetwork();
    }
    if (!pack.hasAnswer) {
      params.onEvent({ type: 'clear' });
      return loopFinish(factualMissReply(pack), { skipVerify: true });
    }
    groundCtx.factualTurn = true;
    groundCtx.evidenceTexts = packEvidenceTexts(pack).filter((t) => !isWeakRagChunk(t, q0));
    const evReply = (
      await completeFromEvidence({
        profile: 'factual',
        question: q0,
        pack,
        slug,
        settings: genSettings,
        customCreative: custom,
        qwenTools: Boolean(llmTools.length && /qwen3/i.test(slug) && !/hammer/i.test(slug)),
        hideStream,
        onToken: (t) => params.onEvent({ type: 'token', text: t }),
      })
    ).trim();
    params.onEvent({ type: 'clear' });
    return loopFinish(evReply || safeRefusal('no_context'), { skipVerify: !evReply });
  }

  if (!hasImages && !params.forceFlowId && route.intent === 'memory' && !ragChunks.length) {
    logChat('social template', { kind: 'refusal_no_memory', q: q0.slice(0, 40) });
    params.onEvent({ type: 'clear' });
    return loopFinish(safeRefusal('no_memory'), { skipVerify: true });
  }

  if (!hasImages && !params.forceFlowId && wantsEmailDraft(q0)) {
    const draft = emailDraftWidget(q0);
    if (draft?.kind === 'messageDraft') {
      logChat('email draft', { q: q0.slice(0, 80), unattended: Boolean(params.unattended) });
      collected.push(draft);
      if (params.unattended) {
        pendingInput = pendingFromWidget(draft);
        params.onEvent({ type: 'clear' });
        return loopFinish('Open Scheduler to finish this step.', { skipVerify: true });
      }
      params.onEvent({ type: 'widget', payload: draft });
      params.onEvent({ type: 'clear' });
      return loopFinish(
        'Here\'s a draft — edit it below, then tap Send to open your mail app.',
        { skipVerify: true },
      );
    }
  }

  // Photos: VLM reads the picture first, then search uses that name — never the typed caption alone.
  if (hasImages && lastUserMsg?.images?.length) {
    logChat('photo then search', { q: q0.slice(0, 80) });
    const seen = await readPhoto({
      engine,
      images: lastUserMsg.images,
      q0,
      onEvent: params.onEvent,
      temperature,
      topP,
      maxTokens,
      repetitionPenalty,
      contextStrategy,
    });
    if (webTool && seen) {
      params.onEvent({ type: 'status', state: 'searching' });
      if (!(await isOnline())) {
        if (params.unattended) {
          return loopFinish('This job needs the internet. Connect and run again.', { skipVerify: true });
        }
        return loopFinishNetwork();
      }
      const look = searchQueryFromPhoto(seen, q0);
      const ran = await runDeclarativeTool(webTool, { query: look }, { ...toolExtra, searchQuery: look });
      const offline = finishIfToolOffline(ran);
      if (offline) return offline;
      if (isWebSetupOutput(ran.output)) {
        params.onEvent({ type: 'clear' });
        return loopFinish(ran.output, { skipVerify: true });
      }
      emitToolUi(params.onEvent, webTool, { query: look }, ran, look, 'tool', collected);
      usedTool = true;
      const liveText =
        hideModelPayload(speakFromTool(webTool.name, ran.output, 'tool') ?? formatRawTool(ran.output)) ||
        parseLiveEnvelope(ran.output)?.text ||
        '';
      groundCtx.toolFact = composePhotoReply(seen, liveText);
      final = await phraseLiveFact({
        engine,
        system,
        q0,
        fact: composePhotoReply(seen, liveText),
        onEvent: params.onEvent,
        temperature,
        topP,
        maxTokens,
        repetitionPenalty,
        contextStrategy,
        tiny,
        slug,
      });
    } else {
      final = seen || 'I could not identify that photo. Try a clearer picture.';
    }
  }
  const capRoute =
    !hasImages && !final
      ? await routeCapability(q0, { forceFlowId: params.forceFlowId })
      : { direct: null, hint: null };
  if (capRoute.hint && !params.forceFlowId) {
    params.onEvent({
      type: 'capability_hint',
      kind: capRoute.hint.kind,
      id: capRoute.hint.id,
      name: capRoute.hint.name,
      label: capRoute.hint.label,
    });
  }
  const matchedFlow =
    !hasImages && !final && capRoute.direct?.kind === 'flow' ? capRoute.direct.flow : null;
  const flowAllowed =
    matchedFlow != null &&
    (params.forceFlowId === matchedFlow.id ||
      params.allowedSkillKeys == null ||
      params.allowedSkillKeys.size === 0 ||
      params.allowedSkillKeys.has(`flow:${matchedFlow.id}`));
  if (matchedFlow && flowAllowed) {
    logChat('direct flow', { text: q0.slice(0, 80), flow: matchedFlow.name, forced: Boolean(params.forceFlowId) });
    params.onEvent({ type: 'status', state: 'searching' });
    const args = fillFlowArgs(matchedFlow, q0);
    if (params.unattended && missingFlowFields(matchedFlow, args).length) {
      pendingInput = pendingFromFlow(matchedFlow, q0, args);
      params.onEvent({ type: 'clear' });
      return loopFinish(pendingInput.hint ?? 'Open Scheduler to provide values for this run.', { skipVerify: true });
    }
    const out = await runFlow(matchedFlow, args);
    usedTool = true;
    params.onEvent({
      type: 'tool',
      name: matchedFlow.name,
      output: out.output,
      summary: out.output.slice(0, 120),
      icon: 'code',
    });
    final = hideModelPayload(out.output) || (out.ok ? 'Flow finished with no text.' : 'Flow failed.');
    if (params.unattended || tiny) {
      params.onEvent({ type: 'clear' });
      return loopFinish(final, { skipVerify: true });
    }
  }
  if (!hasImages && !final && weatherAllowed && wxTool && looksLikeWeatherAsk(q0)) {
    logChat('direct weather', { text: q0.slice(0, 80), tool: wxTool.name });
    params.onEvent({ type: 'status', state: 'searching' });
    if (!(await isOnline())) {
      if (params.unattended) {
        return loopFinish('This job needs the internet. Connect and run again.', { skipVerify: true });
      }
      return loopFinishNetwork();
    }
    const ranPack = await runFallback(wxTool, q0, toolExtra);
    const offlineWx = finishIfToolOffline(ranPack.ran);
    if (offlineWx) return offlineWx;
    emitToolUi(params.onEvent, wxTool, ranPack.args, ranPack.ran, q0, ranPack.how, collected);
    usedTool = true;
    const spoken = speakFromTool(wxTool.name, ranPack.ran.output, ranPack.how);
    final = hideModelPayload(spoken ?? formatRawTool(ranPack.ran.output));
    groundCtx.toolFact = final;
    finalSkipVerify = true;
  }
  const flowHintActive = Boolean(capRoute.hint?.kind === 'flow');
  const liveTool =
    hasImages || final || live.kind === 'weather' || llmToolsOff || flowHintActive
      ? undefined
      : webTool && (route.intent === 'web_search' || wantsLiveLookup(q0, priorUser))
        ? webTool
        : undefined;
  if (liveTool) {
    logChat('direct live lookup', { text: q0.slice(0, 80), live, tool: liveTool.name });
    params.onEvent({ type: 'status', state: 'searching' });
    if (!(await isOnline())) {
      if (params.unattended) {
        return loopFinish('This job needs the internet. Connect and run again.', { skipVerify: true });
      }
      return loopFinishNetwork();
    }
    const tool = liveTool;
    const ranPack = await runFallback(tool, q0, toolExtra);
    const offlineLive = finishIfToolOffline(ranPack.ran);
    if (offlineLive) return offlineLive;
    if (isWebSetupOutput(ranPack.ran.output)) {
      params.onEvent({ type: 'clear' });
      return loopFinish(ranPack.ran.output, { skipVerify: true });
    }
    emitToolUi(params.onEvent, tool, ranPack.args, ranPack.ran, q0, ranPack.how, collected);
    usedTool = true;
    if (isWebSearchTool(tool)) {
      const fact =
        hideModelPayload(speakFromTool(tool.name, ranPack.ran.output, ranPack.how) ?? formatRawTool(ranPack.ran.output)) ||
        parseLiveEnvelope(ranPack.ran.output)?.text ||
        'Search came back empty. Try a more specific question.';
      groundCtx.toolFact = fact;
      final = await phraseLiveFact({
        engine,
        system,
        q0,
        fact,
        onEvent: params.onEvent,
        temperature,
        topP,
        maxTokens,
        repetitionPenalty,
        contextStrategy,
        tiny,
        slug,
      });
    } else {
      const spoken = speakFromTool(tool.name, ranPack.ran.output, ranPack.how);
      final = hideModelPayload(spoken ?? formatRawTool(ranPack.ran.output));
      groundCtx.toolFact = final;
      finalSkipVerify = true;
    }
  }
  const directCustom =
    !hasImages && !final && !llmToolsOff && route.intent === 'tools'
      ? pickDirectCustomTool(enabledTools, q0)
      : undefined;
  if (directCustom) {
    logChat('direct custom tool', { text: q0.slice(0, 80), tool: directCustom.name });
    params.onEvent({ type: 'status', state: 'searching' });
    const out = await runCustomOrAsk({
      def: directCustom,
      args: {},
      query: q0,
      extra: toolExtra,
      priorUser,
      onEvent: params.onEvent,
      collected,
    });
    usedTool = true;
    params.onEvent({ type: 'clear' });
    if (out.asked) {
      notePending(directCustom, out.args);
      if (params.unattended && pendingInput) {
        return loopFinish(`"${directCustom.name.replace(/_/g, ' ')}" needs a value to continue.`, { skipVerify: true });
      }
      final = 'This needs a value. Pick an option, or type your own.';
      finalSkipVerify = true;
    } else if (out.ran) {
      const offlineCustom = finishIfToolOffline(out.ran);
      if (offlineCustom) return offlineCustom;
      final = toolResultText(directCustom, out.ran.output, out.how);
      groundCtx.toolFact = final;
      finalSkipVerify = true;
    }
  }
  if (!hasImages && !final && route.intent === 'memory' && ragChunks.length) {
    const chunkText = ragChunks.map((c) => c.content).join('\n---\n');
    groundCtx.ragChunks = ragChunks;
    if (tiny) {
      final = formatMemoryQuote(ragChunks[0]!.content);
      finalSkipVerify = true;
    } else {
      params.onEvent({ type: 'status', state: 'working' });
      const memResult = await engine.complete({
        messages: [
          { role: 'system', content: system },
          {
            role: 'user',
            content: `The user asked: ${q0}\n\nEarlier in this chat:\n${chunkText}\n\nAnswer using only that text. One or two short sentences.`,
          },
        ],
        options: {
          temperature: Math.min(temperature, 0.55),
          topP,
          maxTokens: Math.min(maxTokens, 120),
          repetitionPenalty,
          contextStrategy,
        },
        onToken: (t) => params.onEvent({ type: 'token', text: t }),
      });
      if (memResult.success && stripThink(memResult.response ?? '').trim()) {
        final = stripThink(memResult.response ?? '');
      } else {
        final = formatMemoryQuote(ragChunks[0]!.content);
        finalSkipVerify = true;
      }
    }
  }
  for (let step = 0; step < MAX_STEPS; step++) {
    if (final) break;
    params.onEvent({ type: 'status', state: step === 0 ? 'working' : 'solving' });
    logChat('complete step', { step, tools: llmTools.length, slug, usedTool });
    const offeringTools = Boolean(llmTools.length && !usedTool && !wantsLongFormTurn);
    const skipLlmTools = offeringTools && !isReliableToolModel(slug);
    const result = await engine.complete({
      messages: history,
      options: {
        temperature: wantsLongFormTurn
          ? Math.min(temperature, 0.58)
          : tiny && !wantsLongFormTurn
            ? Math.min(temperature, 0.55)
            : temperature,
        topP: wantsLongFormTurn ? Math.min(topP, 0.88) : topP,
        maxTokens: wantsLongFormTurn
          ? maxTokens
          : tiny || usedTool
            ? Math.min(maxTokens, usedTool ? 80 : 128)
            : offeringTools
              ? Math.max(maxTokens, 256)
              : maxTokens,
        repetitionPenalty: wantsLongFormTurn
          ? Math.max(repetitionPenalty, 1.3)
          : tiny || /hammer/i.test(slug)
            ? Math.max(repetitionPenalty, 1.22)
            : repetitionPenalty,
        contextStrategy,
        longForm: wantsLongFormTurn,
      },
      // After a successful tool, stop offering more tools so Hammer writes a sentence.
      // Unreliable small models skip tool JSON and rely on direct routing instead.
      tools: offeringTools && !skipLlmTools ? llmTools : undefined,
      onToken: (t) => {
        // Don't flash tool-call JSON / latex soup while Hammer is picking a tool.
        if (offeringTools) return;
        params.onEvent({ type: 'token', text: t });
      },
      imagePaths: lastUserMsg?.images,
    });

    if (!result.success) {
      const err = result.error ?? 'The brain could not answer.';
      logChat('complete failed', { step, error: err });
      throw new Error(err);
    }

    const leaked = parseLeakedToolCalls(result.response ?? '', parseTargets);
    const calls = leaked.length ? leaked : (result.functionCalls ?? []);
    logChat('complete ok', {
      step,
      chars: result.response?.length ?? 0,
      toolCalls: calls.length,
      ttft: result.timeToFirstTokenMs,
      ms: result.totalTimeMs,
    });
    emitModelThink(params.onEvent, result.response, result.thinking);
    if (!calls.length) {
      const cleaned = visibleChatReply(result.response ?? '', { allowThinkFallback: wantsLongFormTurn });
      const dumped =
        isToolJunk(cleaned) ||
        (!cleaned && /(?:<think\b|<redacted_thinking\b)/i.test(result.response ?? ''));
      const failedToolPick =
        !wantsLongFormTurn &&
        route.intent !== 'heavy' &&
        (offeringTools || hasToolCallMarkup(result.response ?? '')) &&
        !usedTool;
      const needsLive =
        !usedTool &&
        (route.intent === 'web_search' || looksLikeLiveFact(q0) || looksLikeWeatherAsk(q0));
      if ((dumped || needsLive || failedToolPick) && step < MAX_STEPS - 1) {
        params.onEvent({ type: 'clear' });
        const q = q0;
        const pool = tools.length
          ? tools
          : allTools.filter((t) => t.enabled !== false);
        const fallback =
          !usedTool
            ? pickDirectCustomTool(pool, q) ?? pickFallbackTool(pool, q, route.intent)
            : undefined;
        if (fallback) {
          logChat('empty [] — running fallback tool', { name: fallback.name });
          params.onEvent({ type: 'status', state: 'searching' });
          if (isCustomHttpTool(fallback)) {
            const out = await runCustomOrAsk({
              def: fallback,
              args: {},
              query: q,
              extra: toolExtra,
              priorUser,
              onEvent: params.onEvent,
              collected,
            });
            usedTool = true;
            params.onEvent({ type: 'clear' });
            if (out.asked) {
              notePending(fallback, out.args);
              if (params.unattended && pendingInput) {
                return loopFinish(`"${fallback.name.replace(/_/g, ' ')}" needs a value to continue.`, { skipVerify: true });
              }
              final = 'This needs a value. Pick an option, or type your own.';
              break;
            }
            if (out.ran) {
              const offlineHttp = finishIfToolOffline(out.ran);
              if (offlineHttp) return offlineHttp;
              final = toolResultText(fallback, out.ran.output, out.how);
              groundCtx.toolFact = final;
              finalSkipVerify = true;
              break;
            }
          } else {
          const ranPack = await runFallback(fallback, q, toolExtra);
          const offlineFb = finishIfToolOffline(ranPack.ran);
          if (offlineFb) return offlineFb;
          if (isWebSetupOutput(ranPack.ran.output)) {
            params.onEvent({ type: 'clear' });
            final = ranPack.ran.output;
            finalSkipVerify = true;
            break;
          }
          emitToolUi(params.onEvent, fallback, ranPack.args, ranPack.ran, q, ranPack.how, collected);
          usedTool = true;
          const spoken = speakFromTool(fallback.name, ranPack.ran.output, ranPack.how);
          params.onEvent({ type: 'clear' });
          if (isWebSearchTool(fallback)) {
            const fact =
              hideModelPayload(spoken ?? formatRawTool(ranPack.ran.output)) || formatRawTool(ranPack.ran.output);
            groundCtx.toolFact = fact;
            final = await phraseLiveFact({
              engine,
              system,
              q0,
              fact,
              onEvent: params.onEvent,
              temperature,
              topP,
              maxTokens,
              repetitionPenalty,
              contextStrategy,
              tiny,
              slug,
            });
            break;
          }
          if (spoken) {
            final = spoken;
            break;
          }
          if (tiny || /hammer/i.test(slug)) {
            final = toolResultText(fallback, ranPack.ran.output, ranPack.how);
            groundCtx.toolFact = final;
            finalSkipVerify = true;
            break;
          }
          history.push({ role: 'assistant', content: `Calling ${fallback.name}` });
          history.push({
            role: 'user',
            content: `Tool ${fallback.name} result: ${ranPack.ran.output}\n\nReply in one short sentence. No JSON, no [].`,
          });
          continue;
          }
        }
        final = usedTool
          ? 'Got the tool result, but the model couldn’t phrase it. Check the tool card above.'
          : 'I could not complete that. Try again.';
        break;
      }
      final = sanitizeChatReply(stripBareToolJson(cleaned) || cleaned, {
        oneSentence: tiny && !wantsLongFormTurn,
        maxLen: tiny && !wantsLongFormTurn ? 120 : undefined,
      });
      if (wantsLongFormTurn) final = polishLongFormReply(final);
      if (!final && cleaned?.trim()) {
        final = wantsLongFormTurn ? polishLongFormReply(cleaned) : firstChatSentence(cleaned);
      }
      if (
        wantsLongFormTurn &&
        isWeakLongFormReply(final) &&
        step < MAX_STEPS - 1
      ) {
        params.onEvent({ type: 'clear' });
        history.push({ role: 'assistant', content: final || cleaned });
        history.push({
          role: 'user',
          content: `That was too short. Write the piece now in normal sentences, about 50 words. Do not say only "Sure" or "Okay". Do not list buzzwords.\n\nUser request: ${q0}`,
        });
        continue;
      }
      if (!final || isToolJunk(final) || isEmptyToolPayload(final) || isDegenerateText(final)) {
        final = usedTool
          ? 'Got the tool result, but the model couldn’t phrase it. Check the tool card above.'
          : wantsLongFormTurn
            ? 'I couldn’t finish that essay on-device. Try again or ask for a shorter piece.'
            : 'I could not complete that. Try again.';
      } else if (usedTool && looksLikeCapabilityRefusal(final)) {
        // Tool already fetched the answer but the model hallucinated "I cannot provide…".
        final =
          groundCtx.toolFact?.trim() ||
          'Got the tool result, but the model couldn’t phrase it. Check the tool card above.';
      }
      break;
    }

    const unique = dedupeCalls(calls);
    const q = q0;
    for (const call of unique) {
      const resolved = await resolveSkillByName(call.name);
      if (!resolved) {
        const def =
          tools.find((t) => t.name === call.name) ??
          enabledTools.find((t) => t.name === call.name);
        if (!def) continue;
        params.onEvent({ type: 'status', state: 'searching' });
        const out = await runCustomOrAsk({
          def,
          args: call.arguments ?? {},
          query: q,
          extra: toolExtra,
          priorUser,
          onEvent: params.onEvent,
          collected,
        });
        usedTool = true;
        if (out.asked) {
          notePending(def, out.args);
          params.onEvent({ type: 'clear' });
          if (params.unattended && pendingInput) {
            return loopFinish(`"${def.name.replace(/_/g, ' ')}" needs a value to continue.`, { skipVerify: true });
          }
          final = 'This needs a value. Pick an option, or type your own.';
          finalSkipVerify = true;
          break;
        }
        const ran = out.ran;
        if (!ran) continue;
        const offlineCall = finishIfToolOffline(ran);
        if (offlineCall) return offlineCall;
        if (isWebSetupOutput(ran.output)) {
          params.onEvent({ type: 'clear' });
          final = ran.output;
          finalSkipVerify = true;
          break;
        }
        if (unique.length === 1 && isWebSearchTool(def)) {
          params.onEvent({ type: 'clear' });
          const spoken = speakFromTool(def.name, ran.output, out.how);
          const fact = hideModelPayload(spoken ?? formatRawTool(ran.output, def)) || formatRawTool(ran.output, def);
          groundCtx.toolFact = fact;
          final = await phraseLiveFact({
            engine,
            system,
            q0,
            fact,
            onEvent: params.onEvent,
            temperature,
            topP,
            maxTokens,
            repetitionPenalty,
            contextStrategy,
            tiny,
            slug,
          });
          break;
        }
        if (unique.length === 1) {
          params.onEvent({ type: 'clear' });
          final = toolResultText(def, ran.output, out.how);
          groundCtx.toolFact = final;
          finalSkipVerify = true;
          break;
        }
        history.push({ role: 'assistant', content: `Calling ${call.name}` });
        history.push({ role: 'user', content: `Tool ${call.name} result: ${ran.output}\n\nReply in one short sentence. No JSON.` });
        continue;
      }

      params.onEvent({ type: 'status', state: 'searching' });
      const skillOut = await executeSkillByName(call.name, call.arguments ?? {}, {
        query: q,
        extra: toolExtra,
        unattended: params.unattended,
      });
      usedTool = true;
      if (skillOut?.asked) {
        params.onEvent({ type: 'clear' });
        final = 'This needs a value. Pick an option, or type your own.';
        finalSkipVerify = true;
        break;
      }
      if (!skillOut) continue;
      if (toolNeedsNetwork({ output: skillOut.output, needsNetwork: skillOut.ran?.needsNetwork })) {
        const offlineSkill = finishIfToolOffline({
          output: skillOut.output,
          needsNetwork: skillOut.ran?.needsNetwork ?? true,
        });
        if (offlineSkill) return offlineSkill;
      }
      if (resolved.source === 'recipe' || resolved.source === 'builtin') {
        emitToolUi(
          params.onEvent,
          resolved.tool,
          call.arguments ?? {},
          { output: skillOut.output },
          q,
          skillOut.how ?? 'tool',
          collected,
        );
        if (unique.length === 1) {
          params.onEvent({ type: 'clear' });
          final = toolResultText(resolved.tool, skillOut.output, skillOut.how ?? 'tool');
          groundCtx.toolFact = final;
          finalSkipVerify = true;
          break;
        }
      } else {
        params.onEvent({
          type: 'tool',
          name: call.name,
          output: skillOut.output,
          summary: skillOut.output.slice(0, 120),
          icon: resolved.source === 'mcp' ? 'tool' : 'code',
        });
        if (unique.length === 1) {
          params.onEvent({ type: 'clear' });
          final = hideModelPayload(skillOut.output) || skillOut.output.slice(0, 280);
          break;
        }
      }
      history.push({ role: 'assistant', content: `Calling ${call.name}` });
      history.push({ role: 'user', content: `Tool ${call.name} result: ${skillOut.output}\n\nReply in one short sentence. No JSON.` });
    }
    if (final) break;
  }

  const extras = widgetsFromTurn({
    query: q0,
    final,
    already: collected,
  });
  for (const w of extras) params.onEvent({ type: 'widget', payload: w });
  if (!final) final = 'I could not complete that. Try again.';
  return loopFinish(final, { skipVerify: finalSkipVerify });
}

function usablePhotoRead(text: string): boolean {
  if (!text || text.length < 8) return false;
  if (isToolJunk(text) || isDegenerateText(text) || isEmptyToolPayload(text)) return false;
  if (
    /don['’]?t have access|cannot see (the |this )?image|no image (is |was )?attached|unable to (view|see|access) (the |this )?image/i.test(
      text,
    )
  ) {
    return false;
  }
  if (/stock images? are available|unsplash|getty images|istock|envato elements/i.test(text)) return false;
  return true;
}

function searchQueryFromPhoto(seen: string, asked: string): string {
  const cleanedAsk = asked
    .replace(/what(?:'s|s| is) (in|on) (this|the) (image|photo|picture|pic)\??/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const seenClip = seen.slice(0, 180);
  if (cleanedAsk.length < 12) return seenClip;
  return `${seenClip}. ${cleanedAsk}`.slice(0, 240);
}

function composePhotoReply(seen: string, live: string): string {
  const a = seen.replace(/\s+/g, ' ').trim();
  const b = live.replace(/\s+/g, ' ').trim();
  if (!b) return a;
  if (!a) return b;
  const head = a.slice(0, Math.min(24, a.length)).toLowerCase();
  if (head.length >= 8 && b.toLowerCase().includes(head)) return b;
  return `${a}\n\n${b}`;
}

async function readPhoto(params: {
  engine: ReturnType<typeof getInferenceEngine>;
  images: string[];
  q0: string;
  onEvent: (e: AgentEvent) => void;
  temperature: number;
  topP: number;
  maxTokens: number;
  repetitionPenalty: number;
  contextStrategy: 'sliding' | 'count' | 'noop';
}): Promise<string | null> {
  params.onEvent({ type: 'status', state: 'working' });
  params.onEvent({ type: 'think', title: 'Looking at the photo' });
  try {
    const result = await params.engine.complete({
      messages: [
        {
          role: 'system',
          content:
            'Identify objects, products, people, characters, and printed text in the photo. Name brands, labels, and titles exactly as written. Do not mention stock prices, tickers, or stock-photo websites unless that text is printed in the photo. Never say you cannot see the image.',
        },
        {
          role: 'user',
          content: `The user asked: ${params.q0}\n\nWhat is in this photo? Name it and quote any readable text. One or two short sentences.`,
        },
      ],
      options: {
        temperature: Math.min(params.temperature, 0.35),
        topP: params.topP,
        maxTokens: Math.min(params.maxTokens, 140),
        repetitionPenalty: Math.max(params.repetitionPenalty, 1.12),
        contextStrategy: params.contextStrategy,
      },
      imagePaths: params.images,
    });
    if (!result.success) return null;
    emitModelThink(params.onEvent, result.response, result.thinking);
    const seen = hideModelPayload(stripThink(result.response)).replace(/\s+/g, ' ').trim();
    if (!usablePhotoRead(seen)) return null;
    params.onEvent({ type: 'think', title: 'In the photo', detail: seen });
    return seen;
  } catch {
    return null;
  }
}

function emitModelThink(
  onEvent: (e: AgentEvent) => void,
  response: string,
  thinking?: string,
) {
  const pulled = extractThink(response).think;
  const blob = [thinking?.trim(), pulled].filter(Boolean).join('\n\n').trim();
  if (blob.length < 12) return;
  if (isToolJunk(blob) || isDegenerateText(blob)) return;
  const line = blob.replace(/\s+/g, ' ');
  const title = (line.split(/(?<=[.!?])\s/)[0] ?? 'Reasoning').slice(0, 56);
  onEvent({ type: 'think', title, detail: blob });
}

function skipLlmPhrase(fact: string): boolean {
  return /Tavily API key|rejected the API key|rate-limited|Paste it in Settings|No live facts for that search|needs the internet|You're offline/i.test(
    fact,
  );
}

async function phraseLiveFact(params: {
  engine: ReturnType<typeof getInferenceEngine>;
  system: string;
  q0: string;
  fact: string;
  onEvent: (e: AgentEvent) => void;
  temperature: number;
  topP: number;
  maxTokens: number;
  repetitionPenalty: number;
  contextStrategy: 'sliding' | 'count' | 'noop';
  tiny: boolean;
  slug: string;
}): Promise<string> {
  const fact = params.fact.replace(/[ \t]+\n/g, '\n').replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (!fact) return 'Search came back empty. Try a more specific question.';
  if (skipLlmPhrase(fact)) return fact;
  if (params.tiny || modelTier(params.slug) !== 'capable') {
    params.onEvent({ type: 'think', title: 'Using the live answer', detail: fact });
    return fact;
  }
  params.onEvent({ type: 'status', state: 'composing' });
  params.onEvent({ type: 'clear' });
  try {
    const result = await params.engine.complete({
      messages: [
        { role: 'system', content: params.system },
        {
          role: 'user',
          content: `The user asked: ${params.q0}\n\nLive fact: ${fact}\n\nReply in 1–3 short sentences using only that fact. No JSON, no think tags.`,
        },
      ],
      options: {
        temperature: params.tiny ? Math.min(params.temperature, 0.55) : params.temperature,
        topP: params.topP,
        maxTokens: Math.min(params.maxTokens, params.tiny ? 80 : 120),
        repetitionPenalty:
          params.tiny || /hammer/i.test(params.slug)
            ? Math.max(params.repetitionPenalty, 1.22)
            : params.repetitionPenalty,
        contextStrategy: params.contextStrategy,
      },
      onToken: (t) => params.onEvent({ type: 'token', text: t }),
    });
    if (!result.success) {
      params.onEvent({ type: 'clear' });
      return fact;
    }
    emitModelThink(params.onEvent, result.response, result.thinking);
    const said = hideModelPayload(stripThink(result.response));
    if (
      !said ||
      isToolJunk(said) ||
      isDegenerateText(said) ||
      isEmptyToolPayload(said) ||
      looksLikeCapabilityRefusal(said) ||
      !phraseGroundedInFact(said, fact)
    ) {
      params.onEvent({ type: 'clear' });
      return fact;
    }
    return said;
  } catch {
    params.onEvent({ type: 'clear' });
    return fact;
  }
}

function isWebSearchTool(tool: DeclarativeTool | string): boolean {
  if (typeof tool === 'string') return tool === 'web_search' || /search/i.test(tool);
  return tool.name === 'web_search' || tool.steps.some((s) => s.action === 'web_search');
}

function pickDirectCustomTool(tools: DeclarativeTool[], text: string): DeclarativeTool | undefined {
  if (wantsEmailDraft(text)) return undefined;
  const custom = tools.filter((t) => isCustomHttpTool(t) && t.enabled !== false);
  if (!custom.length) return undefined;
  const ranked = [...custom].sort((a, b) => scoreTool(b, text) - scoreTool(a, text));
  const top = ranked[0];
  if (!top || scoreTool(top, text) < 2) return undefined;
  return top;
}

function pickFallbackTool(tools: DeclarativeTool[], text: string, _intent: string): DeclarativeTool | undefined {
  const custom = tools.find((t) => isCustomHttpTool(t));
  if (custom) return custom;
  const maps = tools.find((t) => t.name === 'show_map' || t.id === 'builtin-maps');
  if (maps && /\b(map|nearby|near me|where am i|directions|navigate|drop a pin|my location)\b/i.test(text) && !/\bweather|forecast|raining\b/i.test(text)) {
    return maps;
  }
  const weather = tools.find((t) => t.name === 'get_weather' || t.id === 'builtin-weather' || /weather/i.test(t.name));
  if (weather && /\b(weather|forecast|raining|humidity|temperature|uv index)\b/i.test(text)) return weather;
  const web = tools.find((t) => t.name === 'web_search' || t.steps.some((s) => s.action === 'web_search'));
  if (web && (_intent === 'web_search' || looksLikeLiveFact(text) || wantsLiveLookup(text))) return web;
  return undefined;
}

function fallbackArgs(name: string, query: string, priorUser: string[] = []): Record<string, unknown> {
  const original = userQuery(query) || query.trim();
  if (name === 'get_weather') {
    const resolved = resolveLiveTurn(query, priorUser);
    return { city: resolved.city || guessCity(original) };
  }
  if (name === 'web_search') return { query: original };
  if (name === 'show_map') return { title: 'Nearby' };
  return { query: original, input: original };
}

function guessCity(text: string): string {
  const hit = text.match(/\bin\s+([A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+){0,2})\b/);
  if (hit?.[1] && !/^(the|this|nearby)$/i.test(hit[1])) return hit[1];
  return '';
}

function wantsNearby(text: string): boolean {
  return /\b(nearby|near me|around here|around me|where i am|current location|my location|\bhere\b)\b/i.test(text);
}

function sanitizeSearchQuery(arg: string, userText: string): string {
  const q = userQuery(arg);
  const user = userQuery(userText);
  if (!q || /[{}\\<>]|%7[Bb]|int_value/.test(q)) return user || q;
  return q;
}

async function prepareToolArgs(
  name: string,
  args: Record<string, unknown>,
  query: string,
  priorUser: string[] = [],
): Promise<{ args: Record<string, unknown>; how: LocHow }> {
  if (name === 'web_search' || /search/i.test(name)) {
    const original = userQuery(query);
    const q = sanitizeSearchQuery(String(args.query ?? args.q ?? args.input ?? ''), query);
    return { args: { ...args, query: original || q }, how: 'tool' };
  }
  if (name !== 'get_weather' && !/weather/i.test(name)) {
    return { args, how: 'tool' };
  }
  const resolved = resolveLiveTurn(query, priorUser);
  const city = String(args.city ?? args.location ?? resolved.city ?? guessCity(query) ?? '').trim();
  if (city && !wantsNearby(query)) return { args: { ...args, city: city.replace(/\s+/g, '+') }, how: 'named' };
  if (wantsNearby(query) || !city) {
    const gps = await tryGps();
    if (gps) {
      return { args: { ...args, city: wttrGpsCity(gps) }, how: 'gps' };
    }
    return { args: { ...args, city: city.replace(/\s+/g, '+') }, how: 'ip' };
  }
  return { args: { ...args, city: city.replace(/\s+/g, '+') }, how: 'named' };
}

async function runCustomOrAsk(params: {
  def: DeclarativeTool;
  args: Record<string, unknown>;
  query: string;
  extra: { imagePath?: string; filePath?: string; userText?: string; priorUser?: string[] };
  priorUser: string[];
  onEvent: (e: AgentEvent) => void;
  collected: WidgetPayload[];
}): Promise<{
  asked: boolean;
  how: LocHow;
  args: Record<string, unknown>;
  ran?: Awaited<ReturnType<typeof runDeclarativeTool>>;
}> {
  const filled = fillToolArgs(params.def, params.args, params.query);
  const missing = missingFields(params.def, filled);
  if (missing.length) {
    logChat('custom tool needs input', { name: params.def.name, fields: missing.map((f) => f.name) });
    for (const w of paramPickWidgets(params.def, missing)) {
      params.collected.push(w);
      params.onEvent({ type: 'widget', payload: w });
    }
    return { asked: true, how: 'tool', args: filled };
  }
  const packed = await prepareToolArgs(params.def.name, filled, params.query, params.priorUser);
  const ran = await runDeclarativeTool(params.def, packed.args, params.extra);
  emitToolUi(params.onEvent, params.def, packed.args, ran, params.query, packed.how, params.collected);
  return { asked: false, how: packed.how, args: packed.args, ran };
}

async function runFallback(
  fallback: DeclarativeTool,
  query: string,
  extra: { imagePath?: string; filePath?: string; priorUser?: string[]; userText?: string },
): Promise<{ ran: Awaited<ReturnType<typeof runDeclarativeTool>>; how: LocHow; args: Record<string, unknown> }> {
  const prior = extra.priorUser ?? [];
  const packed = await prepareToolArgs(
    fallback.name,
    fallbackArgs(fallback.name, query, prior),
    query,
    prior,
  );
  const ran = await runDeclarativeTool(fallback, packed.args, extra);
  return { ran, how: packed.how, args: packed.args };
}

function extractHttpBody(output: string): string | null {
  try {
    const j = JSON.parse(output) as { body?: unknown };
    if (typeof j.body === 'string' && j.body.trim()) return j.body;
  } catch {
    /* plain */
  }
  return null;
}

function formatRawTool(output: string, tool?: DeclarativeTool): string {
  if (tool && isJsonToolResult(output)) return toolResultCaption(tool);
  const env = parseLiveEnvelope(output);
  if (env?.text) return env.text;
  if (looksLikeEmptySearchDump(output)) {
    return 'Search came back empty. Try a more specific question.';
  }
  const body = extractHttpBody(output);
  if (body && isJsonToolResult(body)) return tool ? toolResultCaption(tool) : 'Got a tool result. See the table above.';
  if (body) return body.replace(/\s+/g, ' ').trim();
  const t = output.replace(/\s+/g, ' ').trim();
  if (/^\s*[\[{]/.test(t)) return tool ? toolResultCaption(tool) : 'Got a tool result. See the table above.';
  return t.slice(0, 280) || 'Tool finished, but I could not phrase a reply.';
}

function toolResultText(tool: DeclarativeTool, output: string, how: LocHow): string {
  if (isJsonToolResult(output)) return toolResultCaption(tool);
  const spoken = speakFromTool(tool.name, output, how);
  return hideModelPayload(spoken ?? formatRawTool(output, tool));
}

function speakFromTool(_name: string, output: string, how: LocHow): string | null {
  const env = parseLiveEnvelope(output);
  if (env?.text) return env.text;
  if (looksLikeEmptySearchDump(output)) {
    return 'Search came back empty. Try a more specific question.';
  }
  const weather = weatherFromOutput(output, how) ?? (env?.text ? weatherFromLiveText(env.text, how) : null);
  if (weather) {
    const u = weather.units.temperature === 'celsius' ? '°C' : '°F';
    const cond = weather.current.conditionCode.replace(/-/g, ' ');
    const core = `It’s ${Math.round(weather.current.temperature)}${u} and ${cond} in ${weather.location.name}.`;
    if (how === 'ip') return `${core}\n\nThat’s from your network address (wttr.in), not phone GPS. Name a city if that’s wrong.`;
    if (how === 'gps') return `Near you: ${core}`;
    return core;
  }
  if (output.length < 280 && !/[\[\]{}]/.test(output.slice(0, 24))) return output.trim();
  return null;
}

function dedupeCalls(calls: { name: string; arguments: Record<string, unknown> }[]) {
  const seen = new Set<string>();
  const out: typeof calls = [];
  for (const c of calls) {
    const k = `${c.name}:${JSON.stringify(c.arguments ?? {})}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(c);
  }
  return out;
}

function emitMapIfLocation(
  onEvent: (e: AgentEvent) => void,
  def: DeclarativeTool,
  output: string,
) {
  if (!def.steps.some((s) => s.action === 'location')) return;
  try {
    const parsed = JSON.parse(output) as { latitude?: number; longitude?: number; title?: string };
    if (parsed.latitude && parsed.longitude) {
      onEvent({
        type: 'map',
        places: [
          {
            latitude: parsed.latitude,
            longitude: parsed.longitude,
            title: parsed.title ?? 'Place',
          },
        ],
      });
    }
  } catch {
    /* ignore */
  }
}

function emitToolUi(
  onEvent: (e: AgentEvent) => void,
  def: DeclarativeTool,
  args: Record<string, unknown>,
  ran: { output: string; steps?: ToolHit['steps'] },
  query: string,
  how: LocHow,
  collected: WidgetPayload[],
) {
  const pack = widgetsFromTool({
    name: def.name,
    output: ran.output,
    args,
    def,
    query,
    how,
  });
  const hit = withHitSteps(pack.hit, ran.steps);
  onEvent({
    type: 'tool',
    name: hit.name,
    output: hit.output,
    steps: hit.steps,
    summary: hit.summary,
    params: hit.params,
    icon: hit.icon,
  });
  emitMapIfLocation(onEvent, def, ran.output);
  for (const w of pack.widgets) {
    collected.push(w);
    onEvent({ type: 'widget', payload: w });
  }
}
