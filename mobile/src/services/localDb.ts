import AsyncStorage from "@react-native-async-storage/async-storage";
import type * as SQLite from "expo-sqlite";
import { Platform } from "react-native";

import { ConversionJob, FavoriteItem } from "@/types/api";

const DB_NAME = "convertx_local.db";
const WEB_HISTORY_KEY = "convertx_web_history";
const WEB_FAVORITES_KEY = "convertx_web_favorites";

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      // The browser uses AsyncStorage below; load SQLite only on native devices.
      const SQLite: typeof import("expo-sqlite") = require("expo-sqlite");
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS local_history (
          id TEXT PRIMARY KEY NOT NULL,
          operation TEXT NOT NULL,
          source_filename TEXT NOT NULL,
          source_format TEXT NOT NULL,
          target_format TEXT NOT NULL,
          output_filename TEXT,
          output_size_bytes INTEGER,
          output_uri TEXT,
          preset TEXT,
          status TEXT NOT NULL,
          progress REAL NOT NULL DEFAULT 0,
          message TEXT,
          error_message TEXT,
          limitation_notice TEXT,
          created_at TEXT NOT NULL,
          completed_at TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_history_created ON local_history(created_at DESC);

        CREATE TABLE IF NOT EXISTS local_favorites (
          favorite_key TEXT PRIMARY KEY NOT NULL,
          label TEXT NOT NULL,
          category TEXT NOT NULL,
          source_format TEXT,
          target_format TEXT,
          created_at TEXT NOT NULL
        );
      `);
      return db;
    })().catch((err) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

interface HistoryRow {
  id: string;
  operation: string;
  source_filename: string;
  source_format: string;
  target_format: string;
  output_filename: string | null;
  output_size_bytes: number | null;
  output_uri: string | null;
  preset: string | null;
  status: string;
  progress: number;
  message: string | null;
  error_message: string | null;
  limitation_notice: string | null;
  created_at: string;
  completed_at: string | null;
}

function rowToJob(row: HistoryRow): ConversionJob {
  return {
    id: row.id,
    operation: row.operation,
    source_filename: row.source_filename,
    source_format: row.source_format,
    target_format: row.target_format,
    output_filename: row.output_filename,
    output_size_bytes: row.output_size_bytes,
    output_file_id: row.output_uri,
    preset: row.preset,
    status: row.status as ConversionJob["status"],
    progress: row.progress,
    message: row.message,
    error_message: row.error_message,
    limitation_notice: row.limitation_notice,
    preview_url: row.output_uri,
    download_url: row.output_uri,
    created_at: row.created_at,
    completed_at: row.completed_at,
  };
}

export async function saveLocalJob(job: ConversionJob): Promise<void> {
  if (Platform.OS === "web") {
    const existing = await listLocalHistory();
    const filtered = [job, ...existing.filter((j) => j.id !== job.id)].slice(0, 100);
    await AsyncStorage.setItem(WEB_HISTORY_KEY, JSON.stringify(filtered));
    return;
  }

  const db = await getDb();
  await db.runAsync(
    `INSERT OR REPLACE INTO local_history
      (id, operation, source_filename, source_format, target_format, output_filename,
       output_size_bytes, output_uri, preset, status, progress, message,
       error_message, limitation_notice, created_at, completed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    job.id,
    job.operation,
    job.source_filename,
    job.source_format,
    job.target_format,
    job.output_filename ?? null,
    job.output_size_bytes ?? null,
    job.download_url ?? null,
    job.preset ?? null,
    job.status,
    job.progress ?? 0,
    job.message ?? null,
    job.error_message ?? null,
    job.limitation_notice ?? null,
    job.created_at,
    job.completed_at ?? null
  );
}

export async function listLocalHistory(status?: string, q?: string): Promise<ConversionJob[]> {
  if (Platform.OS === "web") {
    const raw = await AsyncStorage.getItem(WEB_HISTORY_KEY);
    let items: ConversionJob[] = [];
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) items = parsed;
      } catch {
        items = [];
      }
    }
    if (status && status !== "all") items = items.filter((i) => i.status === status);
    if (q && q.trim()) {
      const needle = q.trim().toLowerCase();
      items = items.filter(
        (i) =>
          i.source_filename.toLowerCase().includes(needle) ||
          (i.output_filename || "").toLowerCase().includes(needle) ||
          i.source_format.toLowerCase().includes(needle) ||
          i.target_format.toLowerCase().includes(needle)
      );
    }
    return items;
  }

  const db = await getDb();
  const clauses: string[] = [];
  const params: (string | number)[] = [];

  if (status && status !== "all") {
    clauses.push("status = ?");
    params.push(status);
  }
  if (q && q.trim()) {
    const like = `%${q.trim().toLowerCase()}%`;
    clauses.push("(LOWER(source_filename) LIKE ? OR LOWER(COALESCE(output_filename,'')) LIKE ? OR LOWER(source_format) LIKE ? OR LOWER(target_format) LIKE ?)");
    params.push(like, like, like, like);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const rows = await db.getAllAsync<HistoryRow>(
    `SELECT * FROM local_history ${where} ORDER BY created_at DESC LIMIT 150`,
    ...params
  );
  return rows.map(rowToJob);
}

export async function getLocalJob(jobId: string): Promise<ConversionJob | null> {
  if (Platform.OS === "web") {
    const list = await listLocalHistory();
    return list.find((j) => j.id === jobId) || null;
  }
  const db = await getDb();
  const row = await db.getFirstAsync<HistoryRow>("SELECT * FROM local_history WHERE id = ?", jobId);
  return row ? rowToJob(row) : null;
}

export async function deleteLocalHistoryItem(jobId: string): Promise<string | null> {
  const existing = await getLocalJob(jobId);
  const outputUri = existing?.download_url ?? null;

  if (Platform.OS === "web") {
    const list = await listLocalHistory();
    await AsyncStorage.setItem(WEB_HISTORY_KEY, JSON.stringify(list.filter((j) => j.id !== jobId)));
    return outputUri;
  }
  const db = await getDb();
  await db.runAsync("DELETE FROM local_history WHERE id = ?", jobId);
  return outputUri;
}

export async function clearLocalHistory(): Promise<(string | null)[]> {
  if (Platform.OS === "web") {
    await AsyncStorage.removeItem(WEB_HISTORY_KEY);
    return [];
  }
  const db = await getDb();
  const rows = await db.getAllAsync<Pick<HistoryRow, "output_uri">>(
    "SELECT output_uri FROM local_history"
  );
  await db.runAsync("DELETE FROM local_history");
  return rows.map((row) => row.output_uri);
}

export async function listLocalFavorites(): Promise<FavoriteItem[]> {
  if (Platform.OS === "web") {
    const raw = await AsyncStorage.getItem(WEB_FAVORITES_KEY);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  const db = await getDb();
  return db.getAllAsync<FavoriteItem>(
    "SELECT favorite_key, label, category, source_format, target_format, created_at FROM local_favorites ORDER BY created_at DESC"
  );
}

export async function addLocalFavorite(item: FavoriteItem): Promise<void> {
  const createdAt = item.created_at || new Date().toISOString();
  if (Platform.OS === "web") {
    const list = await listLocalFavorites();
    const next = [{ ...item, created_at: createdAt }, ...list.filter((f) => f.favorite_key !== item.favorite_key)];
    await AsyncStorage.setItem(WEB_FAVORITES_KEY, JSON.stringify(next));
    return;
  }
  const db = await getDb();
  await db.runAsync(
    `INSERT OR REPLACE INTO local_favorites (favorite_key, label, category, source_format, target_format, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    item.favorite_key,
    item.label,
    item.category,
    item.source_format ?? null,
    item.target_format ?? null,
    createdAt
  );
}

export async function removeLocalFavorite(favoriteKey: string): Promise<void> {
  if (Platform.OS === "web") {
    const list = await listLocalFavorites();
    await AsyncStorage.setItem(
      WEB_FAVORITES_KEY,
      JSON.stringify(list.filter((f) => f.favorite_key !== favoriteKey))
    );
    return;
  }
  const db = await getDb();
  await db.runAsync("DELETE FROM local_favorites WHERE favorite_key = ?", favoriteKey);
}
