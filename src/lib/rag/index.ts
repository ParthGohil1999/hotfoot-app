import { RecursiveCharacterTextSplitter } from 'react-native-rag';
import { cosine } from 'react-native-rag';

import { getInferenceEngine } from '@/lib/inference';
import { logChat } from '@/lib/log';
import { resolveRagEmbedSlug } from '@/lib/models/prefs';
import { isDegenerateText } from '@/lib/inference/guardrails';
import { WingmanEmbeddings } from '@/lib/rag/embeddings';
import { ExpoSqliteVectorStore } from '@/lib/rag/expo-vector-store';
import { maybeSummarizeConversation } from '@/lib/rag/summarize';
import { formatStamp, parseTimeWindow } from '@/lib/rag/time';
import { getDb, getSetting, setSetting } from '@/lib/storage/db';
import { listAllMessages, type StoredMessage } from '@/lib/storage/chats';

const splitter = new RecursiveCharacterTextSplitter({ chunkSize: 700, chunkOverlap: 80 });
const embeddings = new WingmanEmbeddings();
const store = new ExpoSqliteVectorStore(embeddings);

type Job =
  | {
      type: 'text';
      source: string;
      content: string;
      kind: 'chat' | 'file' | 'summary';
      conversationId?: string;
      messageId?: number;
      createdAt: number;
      role?: string;
    }
  | { type: 'backfill' }
  | { type: 'summary'; conversationId: string };

const queue: Job[] = [];
let running = false;
let paused = false;

export function pauseRagIngest(): void {
  paused = true;
}

export function resumeRagIngest(): void {
  paused = false;
  void pump();
}

async function embedReady(): Promise<boolean> {
  const slug = await resolveRagEmbedSlug();
  if (!slug) return false;
  try {
    await embeddings.load();
    return getInferenceEngine().loadedSlug('embed') === slug;
  } catch {
    return false;
  }
}

async function pump(): Promise<void> {
  if (running || paused) return;
  running = true;
  try {
    while (queue.length && !paused) {
      const job = queue.shift();
      if (!job) break;
      try {
        if (job.type === 'backfill') await runBackfill();
        else if (job.type === 'summary') await maybeSummarizeConversation(job.conversationId);
        else await writeChunks(job);
      } catch (e) {
        logChat('rag ingest fail', { type: job.type, error: e instanceof Error ? e.message : String(e) });
      }
    }
  } finally {
    running = false;
    if (queue.length && !paused) void pump();
  }
}

async function writeChunks(job: Extract<Job, { type: 'text' }>): Promise<void> {
  if (!(await embedReady())) return;
  const stamp = formatStamp(job.createdAt);
  const who = job.role === 'assistant' ? 'Wingman' : job.role === 'user' ? 'You' : job.source;
  const headed = `[${stamp}] ${who}: ${job.content}`.slice(0, 20000);
  const parts = job.content.length < 80 ? [headed] : (await splitter.splitText(headed)).map((p, i) => (i === 0 ? p : `[${stamp}] ${p}`));
  for (const part of parts) {
    await store.add({
      document: part,
      metadata: {
        kind: job.kind,
        source: job.source,
        conversationId: job.conversationId ?? '',
        messageId: job.messageId,
        createdAt: job.createdAt,
      },
    });
  }
  if (job.kind === 'chat' && job.conversationId) {
    queue.push({ type: 'summary', conversationId: job.conversationId });
  }
}

export function ingestChatTurn(msg: {
  conversationId: string;
  messageId?: number;
  role: string;
  content: string;
  createdAt: number;
}): void {
  const text = msg.content.trim();
  if (!text || text.length < 2) return;
  // Don't poison memory with collapsed model vomit.
  if (msg.role === 'assistant') {
    if (isDegenerateText(text) || text.length > 4000) return;
    if (
      /^I don't have that information/i.test(text) ||
      /^I can only answer from what I know/i.test(text) ||
      /^I'm not sure — I don't have context/i.test(text)
    ) {
      return;
    }
  }
  queue.push({
    type: 'text',
    kind: 'chat',
    source: `chat:${msg.conversationId}`,
    content: text,
    conversationId: msg.conversationId,
    messageId: msg.messageId,
    createdAt: msg.createdAt,
    role: msg.role,
  });
  void pump();
}

export async function ingestText(source: string, content: string): Promise<void> {
  queue.push({
    type: 'text',
    kind: 'file',
    source,
    content: content.slice(0, 20000),
    createdAt: Date.now(),
  });
  void pump();
}

export async function ingestImage(source: string, imagePath: string): Promise<void> {
  queue.push({
    type: 'text',
    kind: 'file',
    source,
    content: `[image] ${source}`,
    createdAt: Date.now(),
  });
  void pump();
  void imagePath;
}

export function scheduleRagBackfill(): void {
  queue.push({ type: 'backfill' });
  void pump();
}

async function runBackfill(): Promise<void> {
  const done = await getSetting('ragBackfillV1').catch(() => null);
  if (done === '1') return;
  if (!(await embedReady())) return;
  const db = await getDb();
  const existing = await db.getAllAsync<{ message_id: number }>('SELECT DISTINCT message_id FROM rag_chunks WHERE message_id IS NOT NULL');
  const have = new Set(existing.map((r) => r.message_id));
  let rows: StoredMessage[] = [];
  try {
    rows = await listAllMessages();
  } catch {
    return;
  }
  for (const m of rows) {
    if (have.has(m.id) || m.role === 'system') continue;
    await writeChunks({
      type: 'text',
      kind: 'chat',
      source: `chat:${m.conversationId}`,
      content: m.content,
      conversationId: m.conversationId,
      messageId: m.id,
      createdAt: m.createdAt,
      role: m.role,
    });
  }
  await setSetting('ragBackfillV1', '1').catch(() => {});
  logChat('rag backfill ok', { messages: rows.length });
}

export type RagHit = { source: string; content: string; score: number };

export async function retrieve(query: string, topK = 5, conversationId?: string): Promise<RagHit[]> {
  if (!(await embedReady())) return [];
  const q = query.trim();
  if (!q) return [];
  // Tiny / greeting queries match garbage and prime template vomit on small LLMs.
  if (q.length < 16 || /^(yo+|yoo+|hi+|hey+|hello|sup|ok|okay|thanks|thank you|cool|sure)[.!?]*$/i.test(q)) {
    return [];
  }
  const window = parseTimeWindow(q);
  const vec = await embeddings.embed(q);
  if (!vec.length) return [];
  const candidates = await store.scan(window ?? undefined, window ? 200 : 400);
  const scored = candidates
    .filter((r) => {
      if (!conversationId) return true;
      return String(r.metadata?.conversationId ?? '') === conversationId;
    })
    .map((r) => {
      const sim = r.embedding.length === vec.length ? cosine(vec, r.embedding) : 0;
      const created = Number(r.metadata?.createdAt ?? 0);
      const recency = created ? Math.min(0.08, (Date.now() - created) < 86_400_000 ? 0.08 : 0) : 0;
      return {
        source: String(r.metadata?.source ?? ''),
        content: r.document ?? '',
        score: sim + recency,
      };
    })
    .filter((r) => r.content.length > 8 && r.score >= 0.28)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
  logChat('rag', { hits: scored.length, window: window?.label ?? null, q: q.slice(0, 80) });
  return scored;
}

export function formatRagPrefix(hits: RagHit[]): string {
  if (!hits.length) return '';
  return `Earlier notes (use only if clearly relevant):\n${hits.map((h) => h.content).join('\n---\n')}\n\n`;
}
