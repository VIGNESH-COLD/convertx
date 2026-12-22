import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { Platform } from "react-native";

import {
  BatchResponse,
  CapabilitiesResponse,
  ConversionJob,
  EstimateResponse,
  FavoriteItem,
  PickedLocalFile,
  UploadedFile,
  UserProfile,
} from "@/types/api";

const STORAGE_API_URL_KEY = "convertx_api_url";
const STORAGE_TOKEN_KEY = "convertx_auth_token";
const STORAGE_DEVICE_ID_KEY = "convertx_device_id";

function getDefaultBaseUrl(): string {
  const configured = Constants.expoConfig?.extra?.apiBaseUrl as string | undefined;
  if (Platform.OS === "android") {
    return configured?.replace("localhost", "10.0.2.2") || "http://10.0.2.2:8000";
  }
  if (Platform.OS === "web" && typeof window !== "undefined") {
    const host = window.location.hostname;
    if (host && host !== "localhost" && host !== "127.0.0.1") {
      return `${window.location.protocol}//${host}:8000`;
    }
  }
  return configured || "http://localhost:8000";
}

let cachedBaseUrl: string | null = null;
let cachedToken: string | null = null;
let cachedDeviceId: string | null = null;

export async function getApiBaseUrl(): Promise<string> {
  if (cachedBaseUrl) return cachedBaseUrl;
  const saved = await AsyncStorage.getItem(STORAGE_API_URL_KEY);
  cachedBaseUrl = (saved || getDefaultBaseUrl()).replace(/\/+$/, "");
  return cachedBaseUrl;
}

export async function setApiBaseUrl(url: string): Promise<string> {
  const normalized = url.trim().replace(/\/+$/, "");
  cachedBaseUrl = normalized;
  await AsyncStorage.setItem(STORAGE_API_URL_KEY, normalized);
  return normalized;
}

export async function getAuthToken(): Promise<string | null> {
  if (cachedToken) return cachedToken;
  cachedToken = await AsyncStorage.getItem(STORAGE_TOKEN_KEY);
  return cachedToken;
}

export async function setAuthToken(token: string | null): Promise<void> {
  cachedToken = token;
  if (token) {
    await AsyncStorage.setItem(STORAGE_TOKEN_KEY, token);
  } else {
    await AsyncStorage.removeItem(STORAGE_TOKEN_KEY);
  }
}

export async function getDeviceId(): Promise<string> {
  if (cachedDeviceId) return cachedDeviceId;
  let id = await AsyncStorage.getItem(STORAGE_DEVICE_ID_KEY);
  if (!id) {
    id = `cx_${Math.random().toString(36).slice(2, 12)}_${Date.now().toString(36)}`;
    await AsyncStorage.setItem(STORAGE_DEVICE_ID_KEY, id);
  }
  cachedDeviceId = id;
  return id;
}

async function buildHeaders(extra: Record<string, string> = {}): Promise<Record<string, string>> {
  const token = await getAuthToken();
  const deviceId = await getDeviceId();
  const headers: Record<string, string> = {
    "X-Device-Id": deviceId,
    ...extra,
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const baseUrl = await getApiBaseUrl();
  const headers = await buildHeaders(init.headers as Record<string, string> | undefined);
  const res = await fetch(`${baseUrl}${path}`, { ...init, headers });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      msg = body.detail || body.message || msg;
    } catch {
      // ignore non-JSON body
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export async function checkHealth(): Promise<{ status: string; engines: Record<string, boolean>; storage_backend: string }> {
  return apiFetch("/health");
}

export async function getCapabilities(): Promise<CapabilitiesResponse> {
  return apiFetch("/api/formats/capabilities");
}

export async function createGuestSession(): Promise<{ access_token: string; user: UserProfile }> {
  const device_id = await getDeviceId();
  const data = await apiFetch<{ access_token: string; user: UserProfile }>("/api/auth/guest", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ device_id }),
  });
  await setAuthToken(data.access_token);
  return data;
}

export async function getCurrentUser(): Promise<UserProfile> {
  return apiFetch("/api/auth/me");
}

export async function uploadFile(file: PickedLocalFile): Promise<UploadedFile> {
  const baseUrl = await getApiBaseUrl();
  const headers = await buildHeaders();
  const form = new FormData();

  if (Platform.OS === "web" && file.webFile) {
    form.append("file", file.webFile, file.name);
  } else {
    form.append("file", {
      uri: file.uri,
      name: file.name,
      type: file.mimeType || "application/octet-stream",
    } as unknown as Blob);
  }

  const res = await fetch(`${baseUrl}/api/upload`, {
    method: "POST",
    headers,
    body: form,
  });
  if (!res.ok) {
    let msg = `Upload failed (${res.status})`;
    try {
      const err = await res.json();
      msg = err.detail || msg;
    } catch {
      // noop
    }
    throw new Error(msg);
  }
  const uploaded = (await res.json()) as UploadedFile;
  return { ...uploaded, localUri: file.uri };
}

export async function estimateConversion(params: {
  source_file_id: string;
  target_format: string;
  preset: string;
  options?: Record<string, unknown>;
}): Promise<EstimateResponse> {
  return apiFetch("/api/convert/estimate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
}

export async function startConversion(params: {
  source_file_id: string;
  target_format: string;
  preset: string;
  options?: Record<string, unknown>;
}): Promise<ConversionJob> {
  return apiFetch("/api/convert", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
}

export async function startBatchConversion(params: {
  items: Array<{ source_file_id: string; target_format: string; options?: Record<string, unknown> }>;
  preset: string;
  label?: string;
}): Promise<BatchResponse> {
  return apiFetch("/api/convert/batch", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
}

export async function runSpecialTool(params: {
  tool_id: string;
  file_ids: string[];
  preset?: string;
  options?: Record<string, unknown>;
}): Promise<ConversionJob> {
  return apiFetch("/api/tools/run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
}

export async function getJobStatus(jobId: string): Promise<ConversionJob> {
  return apiFetch(`/api/jobs/${jobId}`);
}

export async function getBatchStatus(batchId: string): Promise<BatchResponse> {
  return apiFetch(`/api/batches/${batchId}`);
}

export async function cancelJob(jobId: string): Promise<ConversionJob> {
  return apiFetch(`/api/jobs/${jobId}/cancel`, { method: "POST" });
}

export async function getHistory(params?: { status?: string; q?: string }): Promise<ConversionJob[]> {
  const qs = new URLSearchParams();
  if (params?.status && params.status !== "all") qs.set("status", params.status);
  if (params?.q) qs.set("q", params.q);
  const query = qs.toString();
  return apiFetch(`/api/history${query ? `?${query}` : ""}`);
}

export async function deleteHistoryItem(jobId: string): Promise<void> {
  await apiFetch(`/api/history/${jobId}?delete_files=true`, { method: "DELETE" });
}

export async function clearHistory(): Promise<void> {
  await apiFetch("/api/history", { method: "DELETE" });
}

export async function deleteUploadedFile(fileId: string): Promise<void> {
  await apiFetch(`/api/upload/files/${fileId}`, { method: "DELETE" });
}

export async function getFavorites(): Promise<FavoriteItem[]> {
  return apiFetch("/api/favorites");
}

export async function addFavorite(item: FavoriteItem): Promise<FavoriteItem> {
  return apiFetch("/api/favorites", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(item),
  });
}

export async function removeFavorite(favoriteKey: string): Promise<void> {
  await apiFetch(`/api/favorites/${encodeURIComponent(favoriteKey)}`, {
    method: "DELETE",
  });
}

export async function resolveAbsoluteUrl(relativePath: string): Promise<string> {
  if (relativePath.startsWith("http://") || relativePath.startsWith("https://")) {
    return relativePath;
  }
  const baseUrl = await getApiBaseUrl();
  return `${baseUrl}${relativePath.startsWith("/") ? "" : "/"}${relativePath}`;
}

export async function buildWsUrl(jobId: string): Promise<string> {
  const baseUrl = await getApiBaseUrl();
  const wsBase = baseUrl.replace(/^http/i, "ws");
  return `${wsBase}/api/ws/jobs/${jobId}`;
}
