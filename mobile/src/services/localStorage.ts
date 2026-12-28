import * as FileSystem from "expo-file-system";
import { Platform } from "react-native";

const OUTPUT_SUBDIR = "convertx_outputs/";
const TEMP_SUBDIR = "convertx_tmp/";

export function getOutputsDir(): string {
  return `${FileSystem.documentDirectory || ""}${OUTPUT_SUBDIR}`;
}

export function getTempDir(): string {
  return `${FileSystem.cacheDirectory || ""}${TEMP_SUBDIR}`;
}

let uriSeq = 0;

function nextStamp(): string {
  uriSeq = (uriSeq + 1) % 46656;
  return `${Date.now().toString(36)}_${uriSeq.toString(36)}`;
}

export async function ensureLocalDirs(): Promise<void> {
  if (Platform.OS === "web") return;
  const dirs = [
    FileSystem.documentDirectory ? getOutputsDir() : "",
    FileSystem.cacheDirectory ? getTempDir() : "",
  ];
  for (const dir of dirs) {
    if (!dir) continue;
    const info = await FileSystem.getInfoAsync(dir);
    if (!info.exists) {
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    }
  }
}

export function uniqueOutputUri(filename: string): string {
  const clean = filename.replace(/[^a-zA-Z0-9._-]+/g, "_");
  return `${getOutputsDir()}${nextStamp()}_${clean}`;
}

export function uniqueTempUri(name: string): string {
  const clean = name.replace(/[^a-zA-Z0-9._-]+/g, "_");
  return `${getTempDir()}${nextStamp()}_${clean}`;
}

/**
 * Reap stale temporary files older than 2 hours to keep phone storage lean.
 */
export async function cleanupStaleTempFiles(): Promise<number> {
  if (Platform.OS === "web") return 0;
  let removed = 0;
  try {
    const dir = getTempDir();
    const info = await FileSystem.getInfoAsync(dir);
    if (!info.exists) return 0;
    const entries = await FileSystem.readDirectoryAsync(dir);
    const cutoff = Date.now() / 1000 - 7200;
    for (const name of entries) {
      const target = `${dir}${name}`;
      try {
        const meta = await FileSystem.getInfoAsync(target);
        if (meta.exists && (!meta.modificationTime || meta.modificationTime < cutoff)) {
          await FileSystem.deleteAsync(target, { idempotent: true });
          removed += 1;
        }
      } catch {
        // ignore individual entry errors
      }
    }
  } catch {
    // ignore cleanup failures
  }
  return removed;
}

export async function getStorageUsageBytes(): Promise<{
  outputsBytes: number;
  tempBytes: number;
  freeBytes: number;
  totalBytes: number;
}> {
  if (Platform.OS === "web") return { outputsBytes: 0, tempBytes: 0, freeBytes: 0, totalBytes: 0 };

  const sumDir = async (dir: string): Promise<number> => {
    try {
      const info = await FileSystem.getInfoAsync(dir);
      if (!info.exists) return 0;
      const entries = await FileSystem.readDirectoryAsync(dir);
      let total = 0;
      for (const name of entries) {
        try {
          const meta = await FileSystem.getInfoAsync(`${dir}${name}`);
          if (meta.exists && typeof meta.size === "number") {
            total += meta.size;
          }
        } catch {
          // ignore
        }
      }
      return total;
    } catch {
      return 0;
    }
  };

  const [outputsBytes, tempBytes, freeBytes, totalBytes] = await Promise.all([
    sumDir(getOutputsDir()),
    sumDir(getTempDir()),
    FileSystem.getFreeDiskStorageAsync().catch(() => 0),
    FileSystem.getTotalDiskCapacityAsync().catch(() => 0),
  ]);
  return { outputsBytes, tempBytes, freeBytes, totalBytes };
}

export async function clearTempCache(): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    await FileSystem.deleteAsync(getTempDir(), { idempotent: true });
    await ensureLocalDirs();
  } catch {
    // ignore
  }
}

export async function deleteLocalOutputFile(uri?: string | null): Promise<void> {
  if (!uri || Platform.OS === "web") return;
  if (!uri.startsWith("file://")) return;
  try {
    await FileSystem.deleteAsync(uri, { idempotent: true });
  } catch {
    // ignore
  }
}

export async function checkFreeDiskSpace(requiredBytes: number): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    const free = await FileSystem.getFreeDiskStorageAsync();
    if (free > 0 && requiredBytes > free * 0.6) {
      throw new Error("Not enough free storage on device to safely convert this file.");
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes("free storage")) {
      throw err;
    }
  }
}
