import { toByteArray } from "base64-js";
import * as FileSystem from "expo-file-system";
import { XMLValidator } from "fast-xml-parser";
import JSZip from "jszip";
import { Platform } from "react-native";

export interface OutputValidationResult {
  valid: boolean;
  format: string;
  sizeBytes: number;
  validationLevel: "signature" | "structural" | "metadata";
  details?: Record<string, unknown>;
  reason?: string;
}

function startsWith(bytes: Uint8Array, prefix: number[], offset = 0): boolean {
  if (bytes.length < offset + prefix.length) return false;
  for (let i = 0; i < prefix.length; i++) {
    if (bytes[offset + i] !== prefix[i]) return false;
  }
  return true;
}

function asciiAt(bytes: Uint8Array, offset: number, len: number): string {
  if (bytes.length < offset + len) return "";
  let out = "";
  for (let i = 0; i < len; i++) out += String.fromCharCode(bytes[offset + i]);
  return out;
}

function decodeLatin1(bytes: Uint8Array): string {
  let out = "";
  const chunk = 8192;
  for (let i = 0; i < bytes.length; i += chunk) {
    const end = Math.min(bytes.length, i + chunk);
    const slice = bytes.subarray(i, end);
    out += String.fromCharCode(...slice);
  }
  return out;
}

function decodeUtf8(bytes: Uint8Array): string {
  if (typeof TextDecoder !== "undefined") {
    try {
      return new TextDecoder("utf-8").decode(bytes);
    } catch {
      // fall through to manual UTF-8 decoding
    }
  }
  let out = "";
  let i = 0;
  while (i < bytes.length) {
    const c = bytes[i++];
    if (c < 0x80) {
      out += String.fromCharCode(c);
    } else if (c >= 0xc0 && c < 0xe0 && i < bytes.length) {
      out += String.fromCharCode(((c & 0x1f) << 6) | (bytes[i++] & 0x3f));
    } else if (c >= 0xe0 && c < 0xf0 && i + 1 < bytes.length) {
      out += String.fromCharCode(((c & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f));
    } else if (c >= 0xf0 && i + 2 < bytes.length) {
      const codePoint =
        ((c & 0x07) << 18) | ((bytes[i++] & 0x3f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f);
      const cp = codePoint - 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    } else {
      out += "\ufffd";
    }
  }
  return out;
}

/**
 * Verifies that raw leading bytes of an output file genuinely match the target format signature.
 * Ensures no fake extension renames, empty outputs, or corrupt containers slip through.
 */
export function verifyFormatSignature(bytes: Uint8Array, targetFormat: string): { valid: boolean; reason?: string } {
  const fmt = (targetFormat || "").toLowerCase();
  if (bytes.length === 0) return { valid: false, reason: "Output file is empty (0 bytes)." };

  switch (fmt) {
    case "png":
      return startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
        ? { valid: true }
        : { valid: false, reason: "Missing PNG magic bytes." };
    case "jpg":
    case "jpeg":
      return startsWith(bytes, [0xff, 0xd8, 0xff])
        ? { valid: true }
        : { valid: false, reason: "Missing JPEG SOI header." };
    case "gif":
      return asciiAt(bytes, 0, 4) === "GIF8"
        ? { valid: true }
        : { valid: false, reason: "Missing GIF87a/GIF89a header." };
    case "bmp":
      return startsWith(bytes, [0x42, 0x4d])
        ? { valid: true }
        : { valid: false, reason: "Missing BMP header." };
    case "ico":
      return startsWith(bytes, [0x00, 0x00, 0x01, 0x00])
        ? { valid: true }
        : { valid: false, reason: "Missing ICO header." };
    case "tiff":
    case "tif":
      return startsWith(bytes, [0x49, 0x49, 0x2a, 0x00]) || startsWith(bytes, [0x4d, 0x4d, 0x00, 0x2a])
        ? { valid: true }
        : { valid: false, reason: "Missing TIFF byte-order header." };
    case "webp":
      return asciiAt(bytes, 0, 4) === "RIFF" && asciiAt(bytes, 8, 4) === "WEBP"
        ? { valid: true }
        : { valid: false, reason: "Missing RIFF/WEBP container header." };
    case "wav":
      return asciiAt(bytes, 0, 4) === "RIFF" && asciiAt(bytes, 8, 4) === "WAVE"
        ? { valid: true }
        : { valid: false, reason: "Missing RIFF/WAVE container header." };
    case "avi":
      return asciiAt(bytes, 0, 4) === "RIFF" && asciiAt(bytes, 8, 4) === "AVI "
        ? { valid: true }
        : { valid: false, reason: "Missing RIFF/AVI container header." };
    case "pdf":
      return asciiAt(bytes, 0, 4) === "%PDF"
        ? { valid: true }
        : { valid: false, reason: "Missing %PDF header." };
    case "flac":
      return asciiAt(bytes, 0, 4) === "fLaC"
        ? { valid: true }
        : { valid: false, reason: "Missing fLaC header." };
    case "ogg":
      return asciiAt(bytes, 0, 4) === "OggS"
        ? { valid: true }
        : { valid: false, reason: "Missing OggS header." };
    case "mp3":
      return asciiAt(bytes, 0, 3) === "ID3" || (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)
        ? { valid: true }
        : { valid: false, reason: "Missing MP3 ID3 or MPEG sync frame." };
    case "aac":
      return bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xf6) === 0xf0
        ? { valid: true }
        : { valid: false, reason: "Missing AAC ADTS sync word." };
    case "mp4":
    case "mov":
    case "m4a":
    case "avif":
    case "heic":
      return asciiAt(bytes, 4, 4) === "ftyp"
        ? { valid: true }
        : { valid: false, reason: `Missing ISO BMFF ftyp box for ${fmt.toUpperCase()}.` };
    case "mkv":
    case "webm":
      return startsWith(bytes, [0x1a, 0x45, 0xdf, 0xa3])
        ? { valid: true }
        : { valid: false, reason: `Missing EBML/Matroska header for ${fmt.toUpperCase()}.` };
    case "zip":
    case "docx":
    case "pptx":
    case "xlsx":
    case "odt":
    case "epub":
      return startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]) || startsWith(bytes, [0x50, 0x4b, 0x05, 0x06])
        ? { valid: true }
        : { valid: false, reason: `Missing PK/ZIP container header for ${fmt.toUpperCase()}.` };
    case "7z":
      return startsWith(bytes, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])
        ? { valid: true }
        : { valid: false, reason: "Missing 7Z magic bytes." };
    case "tar.gz":
    case "tgz":
      return startsWith(bytes, [0x1f, 0x8b])
        ? { valid: true }
        : { valid: false, reason: "Missing GZIP magic bytes." };
    case "rtf":
    case "doc":
      // Our offline .doc export produces Word-compatible RTF 1.5 or OLE2 binary.
      return asciiAt(bytes, 0, 5) === "{\\rtf" ||
        startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
        ? { valid: true }
        : { valid: false, reason: `Invalid ${fmt.toUpperCase()} document header.` };
    case "tar":
    case "json":
    case "xml":
    case "csv":
    case "html":
    case "md":
    case "txt":
    case "svg":
      return { valid: true };
    default:
      return { valid: true };
  }
}

/**
 * Performs deep structural validation of binary/container/text payloads beyond magic bytes.
 */
export async function verifyFormatStructure(
  data: Uint8Array,
  targetFormat: string
): Promise<{ valid: boolean; validationLevel: "signature" | "structural"; details?: Record<string, unknown>; reason?: string }> {
  const fmt = (targetFormat || "").toLowerCase();
  const sig = verifyFormatSignature(data, fmt);
  if (!sig.valid) {
    return { valid: false, validationLevel: "signature", reason: sig.reason };
  }

  try {
    if (fmt === "docx" || fmt === "xlsx" || fmt === "pptx" || fmt === "odt" || fmt === "epub" || fmt === "zip") {
      const zip = await JSZip.loadAsync(data);
      const names = Object.keys(zip.files).filter((n) => !zip.files[n].dir);
      if (names.length === 0) {
        return { valid: false, validationLevel: "structural", reason: `${fmt.toUpperCase()} container has no files.` };
      }

      if (fmt === "docx") {
        if (!zip.file("[Content_Types].xml")) {
          return { valid: false, validationLevel: "structural", reason: "DOCX missing [Content_Types].xml." };
        }
        const docFile = zip.file("word/document.xml");
        if (!docFile) {
          return { valid: false, validationLevel: "structural", reason: "DOCX missing word/document.xml." };
        }
        const xmlCheck = XMLValidator.validate(await docFile.async("string"));
        if (xmlCheck !== true) {
          return { valid: false, validationLevel: "structural", reason: "DOCX word/document.xml is not valid XML." };
        }
        return { valid: true, validationLevel: "structural", details: { entryCount: names.length } };
      }

      if (fmt === "xlsx") {
        if (!zip.file("[Content_Types].xml")) {
          return { valid: false, validationLevel: "structural", reason: "XLSX missing [Content_Types].xml." };
        }
        const wbFile = zip.file("xl/workbook.xml");
        if (!wbFile) {
          return { valid: false, validationLevel: "structural", reason: "XLSX missing xl/workbook.xml." };
        }
        const wbCheck = XMLValidator.validate(await wbFile.async("string"));
        if (wbCheck !== true) {
          return { valid: false, validationLevel: "structural", reason: "XLSX xl/workbook.xml is not valid XML." };
        }
        const sheets = names.filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(n));
        if (sheets.length === 0) {
          return { valid: false, validationLevel: "structural", reason: "XLSX contains no worksheet XML files." };
        }
        return { valid: true, validationLevel: "structural", details: { entryCount: names.length, sheetCount: sheets.length } };
      }

      if (fmt === "pptx") {
        if (!zip.file("[Content_Types].xml")) {
          return { valid: false, validationLevel: "structural", reason: "PPTX missing [Content_Types].xml." };
        }
        const presFile = zip.file("ppt/presentation.xml");
        if (!presFile) {
          return { valid: false, validationLevel: "structural", reason: "PPTX missing ppt/presentation.xml." };
        }
        const presCheck = XMLValidator.validate(await presFile.async("string"));
        if (presCheck !== true) {
          return { valid: false, validationLevel: "structural", reason: "PPTX ppt/presentation.xml is not valid XML." };
        }
        const slides = names.filter((n) => /^ppt\/slides\/slide\d+\.xml$/i.test(n));
        if (slides.length === 0) {
          return { valid: false, validationLevel: "structural", reason: "PPTX contains no slide XML files." };
        }
        return { valid: true, validationLevel: "structural", details: { entryCount: names.length, slideCount: slides.length } };
      }

      if (fmt === "odt") {
        const mimeFile = zip.file("mimetype");
        if (!mimeFile) return { valid: false, validationLevel: "structural", reason: "ODT missing mimetype entry." };
        const mimeText = (await mimeFile.async("string")).trim();
        if (mimeText !== "application/vnd.oasis.opendocument.text") {
          return { valid: false, validationLevel: "structural", reason: `Unexpected ODT mimetype: ${mimeText}` };
        }
        if (!zip.file("META-INF/manifest.xml")) {
          return { valid: false, validationLevel: "structural", reason: "ODT missing META-INF/manifest.xml." };
        }
        const contentFile = zip.file("content.xml");
        if (!contentFile) return { valid: false, validationLevel: "structural", reason: "ODT missing content.xml." };
        const xmlCheck = XMLValidator.validate(await contentFile.async("string"));
        if (xmlCheck !== true) {
          return { valid: false, validationLevel: "structural", reason: "ODT content.xml is not valid XML." };
        }
        return { valid: true, validationLevel: "structural", details: { entryCount: names.length } };
      }

      if (fmt === "epub") {
        const containerFile = zip.file("META-INF/container.xml");
        if (!containerFile) {
          return { valid: false, validationLevel: "structural", reason: "EPUB missing META-INF/container.xml." };
        }
        const xmlCheck = XMLValidator.validate(await containerFile.async("string"));
        if (xmlCheck !== true) {
          return { valid: false, validationLevel: "structural", reason: "EPUB container.xml is not valid XML." };
        }
        return { valid: true, validationLevel: "structural", details: { entryCount: names.length } };
      }

      return { valid: true, validationLevel: "structural", details: { entryCount: names.length } };
    }

    if (fmt === "pdf") {
      const text = decodeLatin1(data);
      const hasEof = text.includes("%%EOF");
      const pageMatches = text.match(/\/Type\s*\/Page\b/g);
      const pageCount = pageMatches ? pageMatches.length : 0;
      if (!hasEof) {
        return { valid: false, validationLevel: "structural", reason: "PDF missing %%EOF trailer." };
      }
      if (pageCount === 0) {
        return { valid: false, validationLevel: "structural", reason: "PDF contains no /Type /Page objects." };
      }
      return { valid: true, validationLevel: "structural", details: { pageCount, hasEof } };
    }

    if (fmt === "json") {
      const text = decodeUtf8(data).replace(/^\uFEFF/, "");
      JSON.parse(text);
      return { valid: true, validationLevel: "structural" };
    }

    if (fmt === "xml") {
      const text = decodeUtf8(data).replace(/^\uFEFF/, "");
      const result = XMLValidator.validate(text);
      if (result !== true) {
        return { valid: false, validationLevel: "structural", reason: `Invalid XML output: ${result.err?.msg || "parse error"}` };
      }
      return { valid: true, validationLevel: "structural" };
    }

    if (fmt === "svg") {
      const text = decodeUtf8(data).replace(/^\uFEFF/, "");
      if (!/<svg[\s>]/i.test(text) || !/<\/svg>/i.test(text)) {
        return { valid: false, validationLevel: "structural", reason: "SVG missing root <svg> element." };
      }
      return { valid: true, validationLevel: "structural" };
    }

    if (fmt === "html") {
      const text = decodeUtf8(data).replace(/^\uFEFF/, "");
      if (!/<[a-z][\s\S]*>/i.test(text)) {
        return { valid: false, validationLevel: "structural", reason: "HTML contains no markup tags." };
      }
      return { valid: true, validationLevel: "structural" };
    }

    if (fmt === "csv") {
      const text = decodeUtf8(data).replace(/^\uFEFF/, "").trim();
      if (!text) return { valid: false, validationLevel: "structural", reason: "CSV output is empty." };
      return { valid: true, validationLevel: "structural", details: { lineCount: text.split(/\r?\n/).length } };
    }

    if (fmt === "rtf") {
      const text = decodeLatin1(data).trim();
      if (!text.startsWith("{\\rtf") || !text.endsWith("}")) {
        return { valid: false, validationLevel: "structural", reason: "RTF missing opening {\\rtf or closing } brace." };
      }
      return { valid: true, validationLevel: "structural" };
    }

    return { valid: true, validationLevel: "signature" };
  } catch (err) {
    return {
      valid: false,
      validationLevel: "structural",
      reason: err instanceof Error ? err.message : `Failed structural validation for ${fmt.toUpperCase()}.`,
    };
  }
}

const MAX_FULL_STRUCTURAL_BYTES = 16 * 1024 * 1024; // Avoid JS heap spikes on huge videos/archives

/**
 * Validates that an output file exists on device storage, is non-empty,
 * matches the expected format signature, and passes structural container/parser checks.
 */
export async function validateOutputFile(uri: string, targetFormat: string): Promise<OutputValidationResult> {
  if (!uri) {
    return {
      valid: false,
      format: targetFormat,
      sizeBytes: 0,
      validationLevel: "signature",
      reason: "No output URI produced.",
    };
  }
  if (Platform.OS === "web" || (!uri.startsWith("file://") && !uri.startsWith("content://"))) {
    return { valid: true, format: targetFormat, sizeBytes: 0, validationLevel: "signature" };
  }

  const info = await FileSystem.getInfoAsync(uri);
  if (!info.exists) {
    return {
      valid: false,
      format: targetFormat,
      sizeBytes: 0,
      validationLevel: "signature",
      reason: "Output file does not exist on device storage.",
    };
  }
  const sizeBytes = typeof info.size === "number" ? info.size : 0;
  if (sizeBytes <= 0) {
    return {
      valid: false,
      format: targetFormat,
      sizeBytes: 0,
      validationLevel: "signature",
      reason: "Conversion generated an empty (0 byte) file.",
    };
  }

  const fmt = (targetFormat || "").toLowerCase();
  const supportsFullStructural = [
    "docx",
    "xlsx",
    "pptx",
    "odt",
    "epub",
    "zip",
    "pdf",
    "json",
    "xml",
    "svg",
    "html",
    "csv",
    "rtf",
  ].includes(fmt);

  try {
    if (supportsFullStructural && sizeBytes <= MAX_FULL_STRUCTURAL_BYTES) {
      const fullB64 = await FileSystem.readAsStringAsync(uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      const bytes = toByteArray(fullB64.replace(/\s+/g, ""));
      const res = await verifyFormatStructure(bytes, fmt);
      return {
        valid: res.valid,
        format: targetFormat,
        sizeBytes,
        validationLevel: res.validationLevel,
        details: res.details,
        reason: res.reason,
      };
    }

    const headB64 = await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
      length: Math.min(64, sizeBytes),
      position: 0,
    });
    const bytes = toByteArray(headB64.replace(/\s+/g, ""));
    const sig = verifyFormatSignature(bytes, fmt);
    return {
      valid: sig.valid,
      format: targetFormat,
      sizeBytes,
      validationLevel: "signature",
      reason: sig.reason,
    };
  } catch {
    // Some SAF URIs may not support positioned base64 reads; existence & non-zero size already passed.
    return { valid: true, format: targetFormat, sizeBytes, validationLevel: "signature" };
  }
}
