import { toByteArray } from "base64-js";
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

export const MAX_LOCAL_FILE_BYTES = 250 * 1024 * 1024; // 250 MB safety cap for mobile media

function extractExtension(filename: string): string {
  const lower = (filename || "").toLowerCase();
  if (lower.endsWith(".tar.gz") || lower.endsWith(".tgz")) return "tar.gz";
  const parts = lower.split(".");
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

function detectFromHeaderBytes(bytes: Uint8Array, claimedExt: string): { format: string; method: string } | null {
  if (bytes.length < 4) return null;

  // Block executable binaries (ELF / MZ)
  if (
    (bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46) ||
    (bytes[0] === 0x4d && bytes[1] === 0x5a)
  ) {
    throw new Error("Executable binary files are blocked for security.");
  }

  // PNG
  if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((byte, i) => bytes[i] === byte)) {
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
  // TIFF
  if (
    (bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0x00) ||
    (bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a)
  ) {
    return { format: "tiff", method: "signature" };
  }
  // RIFF (WEBP / WAV / AVI)
  if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) {
    const fourcc = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
    if (fourcc === "WEBP") return { format: "webp", method: "signature" };
    if (fourcc === "WAVE") return { format: "wav", method: "signature" };
    if (fourcc === "AVI ") return { format: "avi", method: "signature" };
  }
  // PDF (%PDF)
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
    return { format: "pdf", method: "signature" };
  }
  // RAR (52 61 72 21 1A 07)
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x52 && bytes[1] === 0x61 && bytes[2] === 0x72 && bytes[3] === 0x21 && bytes[4] === 0x1a && bytes[5] === 0x07
  ) {
    return { format: "rar", method: "signature" };
  }
  // 7Z (37 7A BC AF 27 1C)
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x37 && bytes[1] === 0x7a && bytes[2] === 0xbc && bytes[3] === 0xaf && bytes[4] === 0x27 && bytes[5] === 0x1c
  ) {
    return { format: "7z", method: "signature" };
  }
  // GZIP / TAR.GZ (1F 8B 08)
  if (bytes[0] === 0x1f && bytes[1] === 0x8b && bytes[2] === 0x08) {
    return { format: "tar.gz", method: "signature" };
  }
  // Audio (FLAC / OGG / MP3 ID3)
  if (bytes[0] === 0x66 && bytes[1] === 0x4c && bytes[2] === 0x61 && bytes[3] === 0x43) {
    return { format: "flac", method: "signature" };
  }
  if (bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) {
    return { format: "ogg", method: "signature" };
  }
  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
    return { format: "mp3", method: "signature" };
  }
  // AAC ADTS (FF F1 / FF F9: syncword 0xFFF, layer bits 00)
  if (bytes[0] === 0xff && (bytes[1] & 0xf6) === 0xf0) {
    return { format: "aac", method: "signature" };
  }
  // Raw MP3 without ID3 tag (MPEG frame sync 0xFFE, layer bits != 00)
  if (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0 && (bytes[1] & 0x06) !== 0x00) {
    return { format: "mp3", method: "signature" };
  }
  // Matroska / WebM
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return { format: claimedExt === "webm" ? "webm" : "mkv", method: "signature" };
  }
  // ICO (00 00 01 00)
  if (bytes[0] === 0x00 && bytes[1] === 0x00 && bytes[2] === 0x01 && bytes[3] === 0x00) {
    return { format: "ico", method: "signature" };
  }
  // RTF ({\rtf)
  if (bytes[0] === 0x7b && bytes[1] === 0x5c && bytes[2] === 0x72 && bytes[3] === 0x74) {
    return { format: "rtf", method: "signature" };
  }
  // OLE2 Compound File Binary (.doc, .ppt, .xls)
  if (
    bytes.length >= 8 &&
    bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0 &&
    bytes[4] === 0xa1 && bytes[5] === 0xb1 && bytes[6] === 0x1a && bytes[7] === 0xe1
  ) {
    if (claimedExt === "ppt") return { format: "ppt", method: "ole2+extension" };
    if (claimedExt === "xls" || claimedExt === "xlsx") return { format: "xlsx", method: "ole2+extension" };
    return { format: "doc", method: "ole2+extension" };
  }
  // ZIP / XLSX / DOCX / PPTX / ODT / EPUB container (PK..)
  if (
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) || (bytes[2] === 0x05 && bytes[3] === 0x06))
  ) {
    if (claimedExt === "xlsx") return { format: "xlsx", method: "zip+extension" };
    if (claimedExt === "docx") return { format: "docx", method: "zip+extension" };
    if (claimedExt === "pptx") return { format: "pptx", method: "zip+extension" };
    if (claimedExt === "odt") return { format: "odt", method: "zip+extension" };
    if (claimedExt === "epub") return { format: "epub", method: "zip+extension" };
    return { format: "zip", method: "signature" };
  }
  // ISO BMFF (HEIC / AVIF / M4A / MOV / MP4)
  if (bytes.length >= 12 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]).toLowerCase();
    if (["heic", "heix", "hevc", "mif1", "msf1"].includes(brand)) return { format: "heic", method: "signature" };
    if (["avif", "avis"].includes(brand)) return { format: "avif", method: "signature" };
    if (["m4a ", "m4b "].includes(brand) || claimedExt === "m4a") return { format: "m4a", method: "signature" };
    if (brand === "qt  " || claimedExt === "mov") return { format: "mov", method: "signature" };
    return { format: "mp4", method: "signature" };
  }

  return null;
}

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
  let checkedHeader = false;

  try {
    const info = await FileSystem.getInfoAsync(file.uri);
    if (info.exists && typeof info.size === "number") {
      sizeBytes = info.size;
    }
    if (sizeBytes > MAX_LOCAL_FILE_BYTES) {
      throw new Error("File exceeds the 250 MB on-device safety limit.");
    }
    if (file.uri.startsWith("file://") || file.uri.startsWith("content://")) {
      const headB64 = await FileSystem.readAsStringAsync(file.uri, {
        encoding: FileSystem.EncodingType.Base64,
        length: 64,
        position: 0,
      });
      const bytes = toByteArray(headB64.replace(/\s+/g, ""));
      checkedHeader = true;
      const sig = detectFromHeaderBytes(bytes, claimedExt);
      if (sig) {
        if (claimedExt && claimedExt !== sig.format && !["zip", "xlsx", "docx", "pptx", "odt", "epub"].includes(sig.format)) {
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
  }

  if (checkedHeader && claimedExt === "png" && detectionMethod === "extension") {
    throw new Error("This file does not have a valid PNG header.");
  }

  if (!claimedExt && file.mimeType) {
    if (file.mimeType.includes("video")) detectedFormat = "mp4";
    else if (file.mimeType.includes("mpeg")) detectedFormat = "mp3";
    else if (file.mimeType.includes("wav")) detectedFormat = "wav";
    else if (file.mimeType.includes("pdf")) detectedFormat = "pdf";
    else if (file.mimeType.includes("png")) detectedFormat = "png";
    else if (file.mimeType.includes("jpeg")) detectedFormat = "jpg";
    else if (file.mimeType.includes("webp")) detectedFormat = "webp";
    else if (file.mimeType.includes("json")) detectedFormat = "json";
    else if (file.mimeType.includes("csv")) detectedFormat = "csv";
    else if (file.mimeType.includes("svg")) detectedFormat = "svg";
    else if (file.mimeType.includes("rar")) detectedFormat = "rar";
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
