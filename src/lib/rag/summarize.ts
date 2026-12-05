import { getInferenceEngine } from '@/lib/inference';
import { logChat } from '@/lib/log';
import { getDb } from '@/lib/storage/db';
import { listMessages } from '@/lib/storage/chats';
import { formatStamp } from '@/lib/rag/time';
import { WingmanEmbeddings } from '@/lib/rag/embeddings';
import { ExpoSqliteVectorStore } from '@/lib/rag/expo-vector-store';

const NEW_TURNS = 40;

export async function maybeSummarizeConversation(conversationId: string): Promise<void> {
  const db = await getDb();
  const last = await db.getFirstAsync<{ created_at: number }>(
    `SELECT MAX(created_at) AS created_at FROM rag_chunks WHERE kind = 'summary' AND conversation_id = ?`,
    conversationId,
  );
  const since = last?.created_at ?? 0;
  const count = await db.getFirstAsync<{ n: number }>(
    `SELECT COUNT(*) AS n FROM rag_chunks WHERE kind = 'chat' AND conversation_id = ? AND created_at > ?`,
    conversationId,
    since,
  );
  if ((count?.n ?? 0) < NEW_TURNS) return;

  const engine = getInferenceEngine();
  if (!engine.isLoaded('llm') && !engine.isLoaded('vlm')) return;

  const msgs = await listMessages(conversationId);
  const recent = msgs.filter((m) => m.createdAt > since && m.role !== 'system').slice(-60);
  if (recent.length < 8) return;

  const body = recent.map((m) => `${m.role}: ${m.content}`).join('\n').slice(0, 6000);
  const result = await engine.complete({
    messages: [
      {
        role: 'system',
        content: 'Write 6 short bullet lines summarizing this chat. Keep names, dates, and decisions. No fluff.',
      },
      { role: 'user', content: body },
    ],
    options: { temperature: 0.2, maxTokens: 256 },
  });
  if (!result.success || !result.response.trim()) return;

  const embeddings = new WingmanEmbeddings();
  const store = new ExpoSqliteVectorStore(embeddings);
  const now = Date.now();
  await store.add({
    document: `[${formatStamp(now)} day summary] ${result.response.trim()}`,
    metadata: {
      kind: 'summary',
      source: `chat:${conversationId}`,
      conversationId,
      createdAt: now,
    },
  });
  logChat('rag summary', { conversationId, chars: result.response.length });
}
