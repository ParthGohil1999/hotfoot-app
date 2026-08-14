import { getInferenceEngine } from '@/lib/inference';
import type { ChatMessage, ToolDefinition } from '@/lib/inference/types';
import { getSetting } from '@/lib/storage/db';
import { runDeclarativeTool } from '@/lib/tools/runner';
import { listTools } from '@/lib/tools/store';
import type { DeclarativeTool } from '@/lib/tools/types';
import { toLlmTool } from '@/lib/tools/types';

const MAX_STEPS = 6;

export type AgentEvent =
  | { type: 'token'; text: string }
  | { type: 'status'; state: 'working' | 'solving' | 'searching' | 'composing' | 'listening' | 'shaping' }
  | { type: 'tool'; name: string; output: string }
  | { type: 'map'; places: { latitude: number; longitude: number; title: string }[] }
  | { type: 'final'; text: string };

export async function runAgentLoop(params: {
  messages: ChatMessage[];
  onEvent: (e: AgentEvent) => void;
}): Promise<string> {
  const engine = getInferenceEngine();
  const tools = await listTools().catch(() => [] as DeclarativeTool[]);
  const llmTools: ToolDefinition[] = tools.map(toLlmTool);
  const history = [...params.messages];
  const systemPrompt = await getSetting('systemPrompt').catch(() => null);
  if (systemPrompt && !history.some((m) => m.role === 'system')) {
    history.unshift({ role: 'system', content: systemPrompt });
  }
  let final = '';
  const cloudHandoff = (await getSetting('cloudHandoff').catch(() => null)) === '1';
  const temperature = Number((await getSetting('temperature').catch(() => null)) ?? '0.7');
  const topP = Number((await getSetting('topP').catch(() => null)) ?? '0.9');
  const topK = Number((await getSetting('topK').catch(() => null)) ?? '40');
  const maxTokens = Number((await getSetting('maxTokens').catch(() => null)) ?? '512');

  for (let step = 0; step < MAX_STEPS; step++) {
    params.onEvent({ type: 'status', state: step === 0 ? 'working' : 'solving' });
    const result = await engine.complete({
      messages: history,
      options: { cloudHandoff, temperature, topP, topK, maxTokens },
      tools: llmTools.length ? llmTools : undefined,
      onToken: (t) => params.onEvent({ type: 'token', text: t }),
    });

    if (!result.success) {
      final = result.error ?? 'The brain could not answer.';
      break;
    }

    const calls = result.functionCalls ?? [];
    if (!calls.length) {
      final = result.response;
      break;
    }

    for (const call of calls) {
      const def = tools.find((t) => t.name === call.name);
      if (!def) continue;
      params.onEvent({ type: 'status', state: 'searching' });
      const ran = await runDeclarativeTool(def, call.arguments);
      params.onEvent({ type: 'tool', name: def.name, output: ran.output });
      if (def.action === 'location') {
        try {
          const parsed = JSON.parse(ran.output) as { latitude?: number; longitude?: number; title?: string };
          if (parsed.latitude && parsed.longitude) {
            params.onEvent({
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
      history.push({ role: 'assistant', content: result.response || `Calling ${call.name}` });
      history.push({ role: 'user', content: `Tool ${call.name} result: ${ran.output}` });
    }
  }

  params.onEvent({ type: 'status', state: 'composing' });
  params.onEvent({ type: 'final', text: final || 'Stopped after too many tool steps.' });
  return final;
}
