import { GEMINI_CAPABILITY_DRAFT_SCHEMA, buildCloudSystemPrompt, normalizeGeminiDraft, type DraftRequest } from './capability-schema.js';

const PRIMARY_MODEL = 'gemini-3.6-flash';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const MODELS = [PRIMARY_MODEL, FALLBACK_MODEL] as const;

function buildUserContent(req: DraftRequest): string {
  const catalog = req.blockCatalog.map((b) => `- ${b.kind}: ${b.blurb}`).join('\n');
  let research = '';
  if (req.research?.snippets?.length || req.research?.answer) {
    const parts: string[] = ['Web research (use this for current URLs/APIs):'];
    if (req.research.answer) parts.push(`Summary: ${req.research.answer}`);
    for (const s of req.research.snippets ?? []) {
      parts.push(`- ${s.title}\n  ${s.url}\n  ${s.text}`);
    }
    research = `${parts.join('\n\n')}\n\n`;
  }
  return `${research}User request: ${req.prompt.trim()}

Block catalog:
${catalog}

Design a capability JSON matching the schema.`;
}

export async function callGeminiDraft(apiKey: string, req: DraftRequest): Promise<{ draft: Record<string, unknown>; model: string }> {
  const body = {
    systemInstruction: { parts: [{ text: buildCloudSystemPrompt() }] },
    contents: [{ role: 'user', parts: [{ text: buildUserContent(req) }] }],
    generationConfig: {
      maxOutputTokens: 2048,
      responseMimeType: 'application/json',
      responseSchema: GEMINI_CAPABILITY_DRAFT_SCHEMA,
    },
  };

  let lastError = 'Gemini request failed';

  for (let i = 0; i < MODELS.length; i++) {
    const model = MODELS[i];
    const res = await fetch(`${GEMINI_URL}/${model}:generateContent?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const raw = await res.text();
    if (!res.ok) {
      lastError = `Gemini ${model} HTTP ${res.status}: ${raw.slice(0, 200)}`;
      const hasFallback = i < MODELS.length - 1;
      if (hasFallback && (res.status === 429 || res.status === 404)) continue;
      throw new Error(lastError);
    }
    const json = JSON.parse(raw) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error('Empty Gemini response');
    const draft = normalizeGeminiDraft(JSON.parse(text) as Record<string, unknown>);
    return { draft, model };
  }
  throw new Error(lastError);
}
