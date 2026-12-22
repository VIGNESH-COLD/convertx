import * as FileSystem from "expo-file-system";

import {
  getLocalCompatibleTargets,
  getLocalFormatInfo,
  normalizeFormat,
} from "@/core/capabilities";
import { PickedLocalFile, UploadedFile } from "@/types/api";

const DISALLOWED_EXTENSIONS = new Set([
  "exe",
  "dll",
  "apk",
  "bat",
  "cmd",
  "sh",
  "ps1",
  "msi",
  "jar",
]);

export const MAX_LOCAL_FILE_BYTES = 100 * 1024 * 1024; // 100 MB safety guard for mid-range phones

function extractExtension(filename: string): string {
  const parts = (filename || "").toLowerCase().split(".");
  if (parts.length < 2) return "";
  return normalizeFormat(parts[parts.length - 1]);
}

export function sanitizeFilename(name: string): string {
  const cleaned = (name || "file")
    .split(/[\\/]/)
    .pop()!
    .replace(/[\x00-\x1f<>:"/\\|?*]+/g, "_")
    .trim();
  return cleaned || "file";
}

function base64ToBytes(b64: string, maxBytes = 64): Uint8Array {
  try {
    const clean = b64.replace(/\s+/g, "");
    const binary = globalThis.atob ? globalThis.atob(clean) : "";
    const len = Math.min(binary.length, maxBytes);
    const out = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return new Uint8Array(0);
  }
}

function detectFromHeaderBytes(bytes: Uint8Array, claimedExt: string): { format: string; method: string } | null {
  if (bytes.length < 4) return null;

  // Block executable binaries (ELF / MZ / Mach-O)
  if (
    (bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46) ||
    (bytes[0] === 0x4d && bytes[1] === 0x5a)
  ) {
    throw new Error("Executable binary files are blocked for security.");
  }

  // PNG
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { format: "png", method: "signature" };
  }
  // JPEG
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { format: "jpg", method: "signature" };
  }
  // GIF
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
    return { format: "gif", method: "signature" };
  }
  // BMP
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) {
    return { format: "bmp", method: "signature" };
  }
  // WEBP (RIFF....WEBP)
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return { format: "webp", method: "signature" };
  }
  // PDF (%PDF)
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
    return { format: "pdf", method: "signature" };
  }
  // ZIP / XLSX / DOCX container (PK..)
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05)) {
    if (claimedExt === "xlsx") return { format: "xlsx", method: "zip+extension" };
    if (claimedExt === "docx") return { format: "docx", method: "zip+extension" };
    return { format: "zip", method: "signature" };
  }
  // ISO BMFF (HEIC / MP4 / MOV)
  if (bytes.length >= 12 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]).toLowerCase();
    if (["heic", "heix", "hevc", "mif1", "msf1"].includes(brand)) {
      return { format: "heic", method: "signature" };
    }
    if (claimedExt === "mp4" || claimedExt === "mov") {
      return { format: claimedExt, method: "signature" };
    }
    return { format: "mp4", method: "signature" };
  }

  return null;
}

/**
 * Inspect a picked local file on-device using magic bytes (when available),
 * MIME type, and extension fallback — without any server round-trip.
 */
export async function validateAndRegisterLocalFile(file: PickedLocalFile): Promise<UploadedFile> {
  const safeName = sanitizeFilename(file.name);
  const claimedExt = extractExtension(safeName);

  if (DISALLOWED_EXTENSIONS.has(claimedExt)) {
    throw new Error(`Executable or installer files (.${claimedExt}) are not supported.`);
  }

  let sizeBytes = file.size ?? 0;
  let detectionMethod = "extension";
  let detectedFormat = claimedExt || "txt";
  let warning: string | null = null;

  // Read file size & magic bytes on native devices
  try {
    const info = await FileSystem.getInfoAsync(file.uri);
    if (info.exists && typeof info.size === "number") {
      sizeBytes = info.size;
    }
    if (sizeBytes > MAX_LOCAL_FILE_BYTES) {
      throw new Error("File exceeds the 100 MB on-device safety limit.");
    }
    if (file.uri.startsWith("file://") || file.uri.startsWith("content://")) {
      const headB64 = await FileSystem.readAsStringAsync(file.uri, {
        encoding: FileSystem.EncodingType.Base64,
        length: 64,
        position: 0,
      });
      const bytes = base64ToBytes(headB64, 64);
      const sig = detectFromHeaderBytes(bytes, claimedExt);
      if (sig) {
        if (claimedExt && claimedExt !== sig.format && !["zip", "xlsx", "docx"].includes(sig.format)) {
          warning = `Extension (.${claimedExt}) differs from file signature (${sig.format.toUpperCase()}). Using ${sig.format.toUpperCase()}.`;
        }
        detectedFormat = sig.format;
        detectionMethod = sig.method;
      }
    }
  } catch (err) {
    if (err instanceof Error && (err.message.includes("blocked") || err.message.includes("limit"))) {
      throw err;
    }
    // Fall back gracefully to extension/MIME on web or restricted URIs
  }

  // Fallback to MIME hint if extension was missing
  if (!claimedExt && file.mimeType) {
    if (file.mimeType.includes("png")) detectedFormat = "png";
    else if (file.mimeType.includes("jpeg")) detectedFormat = "jpg";
    else if (file.mimeType.includes("webp")) detectedFormat = "webp";
    else if (file.mimeType.includes("json")) detectedFormat = "json";
    else if (file.mimeType.includes("csv")) detectedFormat = "csv";
    else if (file.mimeType.includes("xml")) detectedFormat = "xml";
    else if (file.mimeType.includes("html")) detectedFormat = "html";
    else if (file.mimeType.includes("zip")) detectedFormat = "zip";
    detectionMethod = "mime";
  }

  const fmtInfo = getLocalFormatInfo(detectedFormat);
  const compatibleTargets = getLocalCompatibleTargets(detectedFormat);
  const nowIso = new Date().toISOString();
  const id = `loc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

  return {
    id,
    original_filename: safeName,
    detected_format: detectedFormat,
    mime_type: file.mimeType || fmtInfo.mime,
    category: fmtInfo.category,
    size_bytes: sizeBytes,
    detection_method: detectionMethod,
    warning,
    compatible_targets: compatibleTargets,
    preview_url: file.uri,
    download_url: file.uri,
    created_at: nowIso,
    expires_at: nowIso,
    localUri: file.uri,
  };
}
