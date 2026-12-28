import AsyncStorage from "@react-native-async-storage/async-storage";

import { getLocalJob, saveLocalJob } from "@/services/localDb";
import { ConversionJob } from "@/types/api";

const STORAGE_DEVICE_ID_KEY = "convertx_device_id";
let cachedDeviceId: string | null = null;

/**
 * Generates and persists a local-only anonymous device identifier.
 * Never transmitted over any network.
 */
export async function getLocalDeviceId(): Promise<string> {
  if (cachedDeviceId) return cachedDeviceId;
  let id = await AsyncStorage.getItem(STORAGE_DEVICE_ID_KEY);
  if (!id) {
    id = `cx_${Math.random().toString(36).slice(2, 12)}_${Date.now().toString(36)}`;
    await AsyncStorage.setItem(STORAGE_DEVICE_ID_KEY, id);
  }
  cachedDeviceId = id;
  return id;
}

export interface LocalProgressUpdate {
  job_id: string;
  status: ConversionJob["status"];
  progress: number;
  message?: string | null;
  eta_seconds?: number | null;
  output_file_id?: string | null;
  output_filename?: string | null;
  output_size_bytes?: number | null;
  error_message?: string | null;
}

type JobListener = (update: LocalProgressUpdate) => void;

const listeners = new Map<string, Set<JobListener>>();
const cancelledJobs = new Set<string>();
const activeJobStates = new Map<string, LocalProgressUpdate>();

const MAX_ACTIVE_STATES = 30;
const CANCEL_TTL_MS = 60_000;

function recordJobState(update: LocalProgressUpdate): void {
  if (activeJobStates.has(update.job_id)) {
    activeJobStates.delete(update.job_id);
  }
  activeJobStates.set(update.job_id, update);
  while (activeJobStates.size > MAX_ACTIVE_STATES) {
    const oldestKey = activeJobStates.keys().next().value;
    if (oldestKey === undefined) break;
    activeJobStates.delete(oldestKey);
  }
}

function scheduleCancelCleanup(jobId: string): void {
  setTimeout(() => {
    cancelledJobs.delete(jobId);
  }, CANCEL_TTL_MS);
}

/**
 * Emits a real-time in-process progress update for a local conversion job.
 */
export function emitLocalJobProgress(update: LocalProgressUpdate): void {
  recordJobState(update);
  const subs = listeners.get(update.job_id);
  if (subs) {
    for (const listener of Array.from(subs)) {
      try {
        listener(update);
      } catch {
        // keep notifying other listeners
      }
    }
  }
  if (["completed", "failed", "cancelled"].includes(update.status)) {
    listeners.delete(update.job_id);
    if (update.status === "cancelled") {
      scheduleCancelCleanup(update.job_id);
    } else {
      cancelledJobs.delete(update.job_id);
    }
  }
}

/**
 * Subscribes to real-time in-process progress updates for a local job.
 * Zero network or WebSocket usage.
 */
export function subscribeLocalJobProgress(jobId: string, onUpdate: JobListener): () => void {
  let set = listeners.get(jobId);
  if (!set) {
    set = new Set();
    listeners.set(jobId, set);
  }
  set.add(onUpdate);
  let unsubscribed = false;

  const cached = activeJobStates.get(jobId);
  if (cached) {
    onUpdate(cached);
  } else {
    void getLocalJob(jobId)
      .then((job) => {
        if (!job || unsubscribed || activeJobStates.has(jobId)) return;
        onUpdate({
          job_id: job.id,
          status: job.status,
          progress: job.progress,
          message: job.message,
          eta_seconds: job.eta_seconds,
          output_file_id: job.output_file_id,
          output_filename: job.output_filename,
          output_size_bytes: job.output_size_bytes,
          error_message: job.error_message,
        });
      })
      .catch(() => {
        // ignore lookup failures
      });
  }

  return () => {
    unsubscribed = true;
    const current = listeners.get(jobId);
    if (!current) return;
    current.delete(onUpdate);
    if (current.size === 0) listeners.delete(jobId);
  };
}

export function isLocalJobCancelled(jobId: string): boolean {
  return cancelledJobs.has(jobId);
}

export async function getLocalJobStatus(jobId: string): Promise<ConversionJob | null> {
  return getLocalJob(jobId);
}

/**
 * Requests cancellation of a running local job and marks it cancelled in local SQLite.
 */
export async function cancelLocalJob(jobId: string): Promise<ConversionJob | null> {
  cancelledJobs.add(jobId);
  const existing = await getLocalJob(jobId);
  const nowIso = new Date().toISOString();
  if (existing && !["completed", "failed", "cancelled"].includes(existing.status)) {
    const cancelled: ConversionJob = {
      ...existing,
      status: "cancelled",
      message: "Conversion cancelled.",
      completed_at: nowIso,
    };
    await saveLocalJob(cancelled);
    emitLocalJobProgress({
      job_id: jobId,
      status: "cancelled",
      progress: existing.progress,
      message: "Conversion cancelled.",
    });
    return cancelled;
  }
  emitLocalJobProgress({
    job_id: jobId,
    status: "cancelled",
    progress: 0,
    message: "Conversion cancelled.",
  });
  return existing;
}
