import * as FileSystem from "expo-file-system";
import JSZip from "jszip";
import { Platform } from "react-native";

import { sanitizeFilename } from "@/core/fileValidation";
import { writeTextOutput } from "@/services/localConverters/dataConverter";
import { LocalConvertResult } from "@/services/localConverters/imageConverter";
import { ensureLocalDirs, uniqueOutputUri } from "@/services/localStorage";

const MAX_ZIP_ENTRIES = 1000;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 150 * 1024 * 1024; // 150 MB mobile safety cap

export async function createZipArchiveLocally(
  files: Array<{ uri: string; name: string }>,
  archiveName = "convertx_bundle",
  onProgress?: (pct: number, msg: string) => void
): Promise<LocalConvertResult> {
  if (!files.length) {
    throw new Error("Please select at least one file to zip.");
  }
  await ensureLocalDirs();
  const zip = new JSZip();
  const used = new Set<string>();

  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    let safeName = sanitizeFilename(f.name);
    let idx = 1;
    while (used.has(safeName)) {
      const dot = safeName.lastIndexOf(".");
      safeName = dot > 0 ? `${safeName.slice(0, dot)}_${idx}${safeName.slice(dot)}` : `${safeName}_${idx}`;
      idx++;
    }
    used.add(safeName);

    const b64 = await FileSystem.readAsStringAsync(f.uri, { encoding: FileSystem.EncodingType.Base64 });
    zip.file(safeName, b64, { base64: true });
    onProgress?.(10 + Math.round(((i + 1) / files.length) * 60), `Added ${safeName} (${i + 1}/${files.length})`);
  }

  onProgress?.(80, "Compressing ZIP archive...");
  const cleanName = sanitizeFilename(archiveName).replace(/\.zip$/i, "") || "convertx_bundle";
  const outName = `${cleanName}.zip`;

  if (Platform.OS === "web") {
    const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 6 } });
    return { uri: URL.createObjectURL(blob), filename: outName, sizeBytes: blob.size, format: "zip" };
  }

  const outB64 = await zip.generateAsync({ type: "base64", compression: "DEFLATE", compressionOptions: { level: 6 } });
  const dest = uniqueOutputUri(outName);
  await FileSystem.writeAsStringAsync(dest, outB64, { encoding: FileSystem.EncodingType.Base64 });
  const info = await FileSystem.getInfoAsync(dest);
  onProgress?.(98, "ZIP ready!");
  return {
    uri: dest,
    filename: outName,
    sizeBytes: info.exists && typeof info.size === "number" ? info.size : Math.round((outB64.length * 3) / 4),
    format: "zip",
  };
}

function bytesToBase64(bytes: Uint8Array): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triple = (a << 16) | (b << 8) | c;
    out += alphabet[(triple >> 18) & 63];
    out += alphabet[(triple >> 12) & 63];
    out += i + 1 < bytes.length ? alphabet[(triple >> 6) & 63] : "=";
    out += i + 2 < bytes.length ? alphabet[triple & 63] : "=";
  }
  return out;
}

export async function inspectAndExtractZipLocally(
  inputUri: string,
  originalFilename: string,
  onProgress?: (pct: number, msg: string) => void
): Promise<LocalConvertResult> {
  await ensureLocalDirs();
  onProgress?.(20, "Inspecting ZIP entries safely...");
  const b64 = await FileSystem.readAsStringAsync(inputUri, { encoding: FileSystem.EncodingType.Base64 });
  const zip = await JSZip.loadAsync(b64, { base64: true });

  const entries = Object.values(zip.files);
  if (entries.length > MAX_ZIP_ENTRIES) {
    throw new Error(`Archive exceeds safety cap of ${MAX_ZIP_ENTRIES} entries.`);
  }

  let totalBytes = 0;
  const extractDir = `${FileSystem.documentDirectory || ""}convertx_extracted_${Date.now().toString(36)}/`;
  if (Platform.OS !== "web") {
    await FileSystem.makeDirectoryAsync(extractDir, { intermediates: true });
  }

  const reportLines: string[] = [
    `Archive: ${originalFilename}`,
    `Total entries: ${entries.length}`,
    Platform.OS === "web" ? "Mode: Inspection report" : `Extracted to: ${extractDir}`,
    "----------------------------------------",
  ];

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    // Path traversal guard (blocks leading slashes, drive letters, and '..' path segments without blocking 'report..v2.txt')
    if (
      entry.name.startsWith("/") ||
      entry.name.startsWith("\\") ||
      /^[a-zA-Z]:/.test(entry.name) ||
      /(^|[\\/])\.\.([\\/]|$)/.test(entry.name)
    ) {
      throw new Error(`Blocked unsafe path inside ZIP: ${entry.name}`);
    }
    if (entry.dir) {
      reportLines.push(`[DIR]  ${entry.name}`);
      continue;
    }

    const data = await entry.async("uint8array");
    totalBytes += data.byteLength;
    if (totalBytes > MAX_TOTAL_UNCOMPRESSED_BYTES) {
      throw new Error("ZIP extraction aborted: exceeded 150 MB safety limit (possible zip bomb).");
    }

    reportLines.push(`[FILE] ${entry.name} (${data.byteLength} bytes)`);

    if (Platform.OS !== "web") {
      const normalizedName = entry.name.replace(/\\/g, "/");
      const target = `${extractDir}${normalizedName}`;
      const parent = target.slice(0, target.lastIndexOf("/") + 1);
      if (parent) {
        await FileSystem.makeDirectoryAsync(parent, { intermediates: true });
      }
      await FileSystem.writeAsStringAsync(target, bytesToBase64(data), { encoding: FileSystem.EncodingType.Base64 });
    }
    onProgress?.(25 + Math.round(((i + 1) / Math.max(1, entries.length)) * 65), `Unpacked ${i + 1}/${entries.length}`);
  }

  const stem = originalFilename.replace(/\.zip$/i, "") || "archive";
  return writeTextOutput(reportLines.join("\n"), `${stem}_contents.txt`, "text/plain", "txt");
}
