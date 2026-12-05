import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import type { SQLiteDatabase } from 'expo-sqlite';

const DB_NAME = 'wingman.db';
const KEY_STORE = 'wingman.sqlcipher.key';

async function getOrCreateKey(): Promise<string> {
  const existing = await SecureStore.getItemAsync(KEY_STORE);
  if (existing) return existing;
  const bytes = await Crypto.getRandomBytesAsync(32);
  const key = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  await SecureStore.setItemAsync(KEY_STORE, key, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK });
  return key;
}

let dbPromise: Promise<SQLiteDatabase> | null = null;

export async function getDb(): Promise<SQLiteDatabase> {
  if (Platform.OS === 'web') {
    throw new Error('On-device SQLite is iOS/Android only.');
  }
  if (!dbPromise) {
    dbPromise = (async () => {
      const SQLite = await import('expo-sqlite');
      const key = await getOrCreateKey();
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      await db.execAsync(`PRAGMA key = "x'${key}'"`);
      await db.execAsync('PRAGMA journal_mode = WAL');
      await db.execAsync('PRAGMA foreign_keys = ON');
      await migrate(db);
      return db;
    })();
  }
  return dbPromise;
}

async function migrate(db: SQLiteDatabase) {
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY NOT NULL,
      conversation_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      images_json TEXT,
      model_json TEXT,
      tools_json TEXT,
      widgets_json TEXT,
      think_json TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS tools (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      definition_json TEXT NOT NULL,
      needs_network INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS rag_chunks (
      id INTEGER PRIMARY KEY NOT NULL,
      conversation_id TEXT NOT NULL DEFAULT '',
      message_id INTEGER,
      kind TEXT NOT NULL DEFAULT 'file',
      source TEXT NOT NULL,
      content TEXT NOT NULL,
      embedding BLOB,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS rag_chunks_created ON rag_chunks (created_at);
    CREATE INDEX IF NOT EXISTS rag_chunks_kind ON rag_chunks (kind);
    CREATE TABLE IF NOT EXISTS rag_docs (
      id INTEGER PRIMARY KEY NOT NULL,
      source TEXT NOT NULL,
      content TEXT NOT NULL,
      embedding BLOB,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS installed_models (
      slug TEXT PRIMARY KEY NOT NULL,
      kind TEXT NOT NULL,
      path TEXT NOT NULL,
      size_mb INTEGER,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
  `);
  try {
    await db.execAsync('ALTER TABLE messages ADD COLUMN model_json TEXT');
  } catch {
    /* already on this schema */
  }
  try {
    await db.execAsync('ALTER TABLE messages ADD COLUMN tools_json TEXT');
  } catch {
    /* already on this schema */
  }
  try {
    await db.execAsync('ALTER TABLE messages ADD COLUMN widgets_json TEXT');
  } catch {
    /* already on this schema */
  }
  try {
    await db.execAsync('ALTER TABLE messages ADD COLUMN think_json TEXT');
  } catch {
    /* already on this schema */
  }
  try {
    await db.execAsync(
      'CREATE VIRTUAL TABLE IF NOT EXISTS rag_vec_384 USING vec0(embedding float[384])',
    );
  } catch {
    /* cosine fallback in src/lib/rag still works */
  }
  try {
    await db.execAsync(
      'CREATE VIRTUAL TABLE IF NOT EXISTS rag_vec USING vec0(embedding float[768])',
    );
  } catch {
    /* cosine fallback in src/lib/rag still works */
  }

  try {
    await db.execAsync('ALTER TABLE tools ADD COLUMN archived INTEGER NOT NULL DEFAULT 0');
  } catch {
    /* already on this schema */
  }
  try {
    await db.execAsync('ALTER TABLE tools ADD COLUMN published_id TEXT');
  } catch {
    /* already on this schema */
  }

  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS flows (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      definition_json TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      cloud_id TEXT,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS mcp_servers (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      url TEXT NOT NULL,
      transport TEXT NOT NULL DEFAULT 'streamable',
      headers_json TEXT NOT NULL DEFAULT '{}',
      enabled INTEGER NOT NULL DEFAULT 1,
      last_error TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS mcp_tools (
      id TEXT PRIMARY KEY NOT NULL,
      server_id TEXT NOT NULL,
      name TEXT NOT NULL,
      raw_name TEXT NOT NULL,
      description TEXT NOT NULL,
      schema_json TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      needs_approval INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (server_id) REFERENCES mcp_servers(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS scheduled_jobs (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      prompt TEXT NOT NULL,
      cron TEXT NOT NULL,
      tool_ids_json TEXT NOT NULL DEFAULT '[]',
      enabled INTEGER NOT NULL DEFAULT 1,
      next_run_at INTEGER,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS job_runs (
      id TEXT PRIMARY KEY NOT NULL,
      job_id TEXT NOT NULL,
      status TEXT NOT NULL,
      prompt TEXT NOT NULL,
      trace_json TEXT,
      output TEXT,
      error TEXT,
      started_at INTEGER NOT NULL,
      finished_at INTEGER,
      duration_ms INTEGER,
      FOREIGN KEY (job_id) REFERENCES scheduled_jobs(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS job_runs_job ON job_runs (job_id, started_at DESC);
  `);

  const jobRunCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(job_runs)');
  if (!jobRunCols.some((c) => c.name === 'pending_input_json')) {
    await db.execAsync('ALTER TABLE job_runs ADD COLUMN pending_input_json TEXT');
  }

  const { serializeToolDefinition } = await import('@/lib/tools/types');
  await db.runAsync('DELETE FROM tools WHERE id = ?', 'builtin-maps');
  await db.runAsync("DELETE FROM tools WHERE id LIKE 'et-%'");
  const goneNames = [
    'classify_image',
    'detect_objects',
    'segment_instances',
    'segment_semantics',
    'estimate_pose',
    'style_transfer',
    'ocr_image',
    'ocr_vertical',
    'generate_image',
    'embed_image',
    'redact_pii',
    'share_location',
    'show_map',
  ];
  for (const name of goneNames) {
    await db.runAsync('DELETE FROM tools WHERE name = ? AND id NOT LIKE ?', name, 'builtin-%');
  }
  const webAllow = ['api.tavily.com'];
  const webDef = serializeToolDefinition({
    id: 'builtin-web-search',
    name: 'web_search',
    description: 'Search the live web for current facts, news, scores, or anything after the model cutoff.',
    enabled: true,
    builtin: true,
    needsNetwork: true,
    inputs: [{ name: 'query', type: 'string', description: 'Search query', required: true }],
    steps: [{ action: 'web_search', args: { query: '{{input.query}}' } }],
    domainAllowlist: webAllow,
  });
  const web = await db.getFirstAsync<{ id: string; definition_json: string }>(
    'SELECT id, definition_json FROM tools WHERE id = ?',
    'builtin-web-search',
  );
  if (!web) {
    await db.runAsync(
      'INSERT INTO tools (id, name, description, definition_json, needs_network, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      'builtin-web-search',
      'web_search',
      'Search the live web for current facts, news, scores, or anything after the model cutoff. Pass query.',
      webDef,
      1,
      Date.now(),
    );
  } else if (!web.definition_json.includes('api.tavily.com')) {
    let def: Record<string, unknown> = {};
    try {
      def = JSON.parse(web.definition_json) as Record<string, unknown>;
    } catch {
      def = {};
    }
    def.domainAllowlist = webAllow;
    await db.runAsync('UPDATE tools SET definition_json = ? WHERE id = ?', JSON.stringify(def), 'builtin-web-search');
  }
  const wttrRows = await db.getAllAsync<{ id: string; definition_json: string }>(
    'SELECT id, definition_json FROM tools',
  );
  for (const row of wttrRows) {
    if (row.definition_json.includes('wttr.in') && row.definition_json.includes('format=3')) {
      await db.runAsync(
        'UPDATE tools SET definition_json = ? WHERE id = ?',
        row.definition_json.split('format=3').join('format=j2'),
        row.id,
      );
    }
  }
  const weather = await db.getFirstAsync<{ id: string }>(
    "SELECT id FROM tools WHERE name = 'get_weather' OR id = 'builtin-weather'",
  );
  if (!weather) {
    await db.runAsync(
      'INSERT INTO tools (id, name, description, definition_json, needs_network, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      'builtin-weather',
      'get_weather',
      'Get current weather for a city. Pass city when named. Empty city uses network geolocation.',
      serializeToolDefinition({
        id: 'builtin-weather',
        name: 'get_weather',
        description: 'Get current weather for a city. Pass city when named. Empty city uses network geolocation.',
        enabled: true,
        builtin: true,
        needsNetwork: true,
        inputs: [
          {
            name: 'city',
            type: 'string',
            description: 'City name. Empty uses network geolocation.',
            required: false,
          },
        ],
        steps: [{ action: 'http', args: { url: 'https://wttr.in/{{input.city}}?format=j2', method: 'GET' } }],
        domainAllowlist: ['wttr.in'],
      }),
      1,
      Date.now(),
    );
  }
}

export async function getSetting(key: string): Promise<string | null> {

  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', key);
  return row?.value ?? null;
}

export async function setSetting(key: string, value: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    key,
    value,
  );
}
