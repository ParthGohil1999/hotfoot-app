import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';
import { Platform } from 'react-native';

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

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

export async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (Platform.OS === 'web') {
    throw new Error('On-device SQLite is iOS/Android only.');
  }
  if (!dbPromise) {
    dbPromise = (async () => {
      const key = await getOrCreateKey();
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      await db.execAsync(`PRAGMA key = "x'${key}'"`);
      await db.execAsync('PRAGMA journal_mode = WAL');
      await db.execAsync('PRAGMA foreign_keys = ON');
      const vec = SQLite.bundledExtensions['sqlite-vec'];
      if (vec?.libPath) {
        try {
          await db.loadExtensionAsync(vec.libPath, vec.entryPoint);
        } catch {
          /* sqlite-vec ships after a native rebuild with withSQLiteVecExtension */
        }
      }
      await migrate(db);
      return db;
    })();
  }
  return dbPromise;
}

async function migrate(db: SQLite.SQLiteDatabase) {
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY NOT NULL,
      conversation_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      images_json TEXT,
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
    await db.execAsync(
      'CREATE VIRTUAL TABLE IF NOT EXISTS rag_vec USING vec0(embedding float[768])',
    );
  } catch {
    /* cosine fallback in src/lib/rag still works */
  }
  const maps = await db.getFirstAsync<{ id: string }>('SELECT id FROM tools WHERE id = ?', 'builtin-maps');
  if (!maps) {
    await db.runAsync(
      'INSERT INTO tools (id, name, description, definition_json, needs_network, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      'builtin-maps',
      'show_map',
      'Show the user where they are on a map. Needs location permission. Needs internet for map tiles.',
      JSON.stringify({ action: 'location', params: {} }),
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
