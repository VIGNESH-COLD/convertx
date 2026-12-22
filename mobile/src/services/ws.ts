import { buildWsUrl, getJobStatus } from "@/services/api";
import { ConversionJob } from "@/types/api";

export interface ProgressUpdate {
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

/**
 * Subscribe to real-time backend job progress via WebSocket,
 * with automatic fallback to polling if WebSocket is blocked or drops.
 */
export function subscribeJobProgress(
  jobId: string,
  onUpdate: (update: ProgressUpdate) => void
): () => void {
  let active = true;
  let ws: WebSocket | null = null;
  let pollTimer: ReturnType<typeof setInterval> | null = null;

  const stopAll = () => {
    active = false;
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    if (ws) {
      try {
        ws.close();
      } catch {
        // ignore
      }
      ws = null;
    }
  };

  const startPolling = () => {
    if (!active || pollTimer) return;
    const poll = async () => {
      if (!active) return;
      try {
        const job = await getJobStatus(jobId);
        if (!active) return;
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
        if (["completed", "failed", "cancelled"].includes(job.status)) {
          stopAll();
        }
      } catch {
        // transient network error; retry on next tick
      }
    };
    poll();
    pollTimer = setInterval(poll, 1000);
  };

  (async () => {
    try {
      const wsUrl = await buildWsUrl(jobId);
      if (!active) return;
      ws = new WebSocket(wsUrl);
      ws.onmessage = (event) => {
        if (!active) return;
        try {
          const payload = JSON.parse(event.data) as ProgressUpdate;
          onUpdate(payload);
          if (["completed", "failed", "cancelled"].includes(payload.status)) {
            stopAll();
          }
        } catch {
          // ignore malformed frame
        }
      };
      ws.onerror = () => {
        if (active) startPolling();
      };
      ws.onclose = () => {
        if (active) startPolling();
      };
    } catch {
      startPolling();
    }
  })();

  return stopAll;
}
