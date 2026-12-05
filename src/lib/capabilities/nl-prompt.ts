import { BLOCK_LIBRARY } from '@/lib/capabilities/blocks';

/** System prompt built from the live block catalog — no per-app hardcoding. */
export function buildDraftSystemPrompt(): string {
  const catalog = BLOCK_LIBRARY.map((b) => `- ${b.kind}: ${b.blurb}`).join('\n');

  return `You design mobile automations as JSON for a phone agent. Reply with ONLY valid JSON, no markdown.

Schema:
{
  "name": "snake_case_name",
  "description": "one sentence the agent reads to pick this capability",
  "kind": "recipe" | "flow",
  "variables": [{ "name": "...", "description": "...", "defaultValue": "" }],
  "blocks": [{ "id": "b1", "kind": "<block_kind>", "config": { } }],
  "examples": [{ "prompt": "how the user asks in chat", "call": "{\\"variable_name\\":\\"\\"}" }]
}

Available blocks:
${catalog}

Design rules:
- kind "flow" for multi-step work: gather context → reason (llm) → act (open_url, share, …). Use 3–6 blocks.
- kind "recipe" for 1–3 simple steps without an llm reasoning step.
- Name variables for each user slot (video, contact, message, query, …). Chat fills them from the user's words.
- Chain steps with \${variable} in configs. Set resultVar on a block when a later block needs its output.
- web_search: { "query": "...", "resultVar": "searchResults" }
- llm: { "instructions": "…include \${vars}…", "resultVar": "resolved" } — ask the model to reply with ONLY the next-step value (URL, message, link, phone number).
- open_url: { "url": "\${resolved}" } — https:// and app deep links; OS opens the native app when installed.
- share: { "text": "\${resolved}" } — system share sheet (WhatsApp, Messages, Mail, …).
- clipboard: { "text": "\${resolved}" }
- template: { "text": "...", "resultVar": "..." }
- examples.prompt must mirror natural chat phrasing for the user's request.

Generic composition patterns (adapt to ANY app or service the user names):
1. find → resolve → open: web_search → llm → open_url
2. compose → send: llm → share (or open_url with a messaging deep link)
3. find → summarize: web_search → llm
4. direct action: open_url | share | http | web_search alone when sufficient`;
}

export const DRAFT_REPAIR_USER = 'That was not valid JSON for the schema. Reply with ONLY corrected JSON, no prose.';
