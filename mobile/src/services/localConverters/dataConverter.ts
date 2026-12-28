import { XMLBuilder, XMLParser } from "fast-xml-parser";
import * as FileSystem from "expo-file-system";
import * as Print from "expo-print";
import { Platform } from "react-native";
import * as XLSX from "xlsx";

import { ensureLocalDirs, uniqueOutputUri } from "@/services/localStorage";
import { LocalConvertResult } from "@/services/localConverters/imageConverter";

function escapeHtml(s: string): string {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] || c));
}

function stemOf(filename: string): string {
  return (filename || "data").replace(/\.[^.]+$/, "") || "data";
}

function stripBom(str: string): string {
  return str.charCodeAt(0) === 0xfeff ? str.slice(1) : str;
}

function bytesOfUtf8(str: string): number {
  let bytes = 0;
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i += 1;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

export async function writeTextOutput(
  content: string,
  filename: string,
  mimeType: string,
  format: string
): Promise<LocalConvertResult> {
  await ensureLocalDirs();
  if (Platform.OS === "web") {
    const blob = new Blob([content], { type: mimeType });
    const uri = URL.createObjectURL(blob);
    return { uri, filename, sizeBytes: blob.size, format };
  }
  const dest = uniqueOutputUri(filename);
  await FileSystem.writeAsStringAsync(dest, content, { encoding: FileSystem.EncodingType.UTF8 });
  const info = await FileSystem.getInfoAsync(dest);
  const sizeBytes = info.exists && typeof info.size === "number" ? info.size : bytesOfUtf8(content);
  return { uri: dest, filename, sizeBytes, format };
}

function rowsToStyledHtml(rows: unknown[][], title: string): string {
  const capped = rows.slice(0, 500);
  const header = capped[0] || [];
  const body = capped.slice(1);
  const colCount = capped.reduce((max, row) => Math.max(max, Array.isArray(row) ? row.length : 0), header.length);
  const cols = Array.from({ length: colCount }, (_, i) => i);
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>
  body { font-family: -apple-system, system-ui, sans-serif; color: #242521; padding: 20px; font-size: 12px; background: #FAF9F5; }
  h2 { margin: 0 0 12px 0; color: #16865B; }
  table { border-collapse: collapse; width: 100%; }
  th, td { border: 1px solid #DDD8CC; padding: 6px 8px; text-align: left; word-break: break-word; }
  th { background: #16865B; color: #FFFFFF; font-weight: 700; }
  tr:nth-child(even) td { background: #F5F3ED; }
</style></head><body><h2>${escapeHtml(title)}</h2><table><thead><tr>
${cols.map((i) => `<th>${escapeHtml(String(header[i] ?? ""))}</th>`).join("")}
</tr></thead><tbody>
${body.map((r) => `<tr>${cols.map((i) => `<td>${escapeHtml(String(r[i] ?? ""))}</td>`).join("")}</tr>`).join("")}
</tbody></table></body></html>`;
}

async function htmlToPdfFile(html: string, outName: string): Promise<LocalConvertResult> {
  await ensureLocalDirs();
  const printed = await Print.printToFileAsync({ html });
  if (Platform.OS === "web") {
    return { uri: printed.uri, filename: outName, sizeBytes: 0, format: "pdf" };
  }
  const dest = uniqueOutputUri(outName);
  await FileSystem.copyAsync({ from: printed.uri, to: dest });
  await FileSystem.deleteAsync(printed.uri, { idempotent: true });
  const info = await FileSystem.getInfoAsync(dest);
  return {
    uri: dest,
    filename: outName,
    sizeBytes: info.exists && typeof info.size === "number" ? info.size : 0,
    format: "pdf",
  };
}

/**
 * Parses JSON (with optional UTF-8 BOM or JSONL/NDJSON fallback).
 */
function parseJsonSafely(rawText: string): unknown {
  const cleaned = rawText.replace(/^\uFEFF/, "").trim();
  if (!cleaned) {
    throw new Error("Input JSON file is empty.");
  }
  try {
    return JSON.parse(cleaned);
  } catch (err) {
    // Try JSONL / NDJSON (one JSON object per line)
    const lines = cleaned.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length > 1) {
      try {
        return lines.map((line) => JSON.parse(line));
      } catch {
        // fall through to original error
      }
    }
    throw new Error(`Invalid JSON: ${err instanceof Error ? err.message : "could not parse file"}`);
  }
}

/**
 * Recursively flattens a nested JSON value into dot-notation key/value pairs so
 * XLSX.utils.json_to_sheet never silently drops objects or arrays.
 */
function flattenRecord(obj: Record<string, unknown>, prefix = "", out: Record<string, unknown> = {}): Record<string, unknown> {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v === null || v === undefined) {
      out[key] = "";
    } else if (Array.isArray(v)) {
      if (v.length === 0) {
        out[key] = "";
      } else if (v.every((item) => item === null || typeof item !== "object")) {
        out[key] = v.map((item) => String(item ?? "")).join("; ");
      } else {
        out[key] = JSON.stringify(v);
      }
    } else if (typeof v === "object") {
      flattenRecord(v as Record<string, unknown>, key, out);
    } else {
      out[key] = v;
    }
  }
  return out;
}

/**
 * Normalizes any valid JSON structure into a flat array of tabular row records.
 * Handles:
 *  - Array of objects: [{a:1}, {a:2}]
 *  - Wrapped array object: {data: [{a:1}, {a:2}]}
 *  - Single object (flat or nested): {user: {name: "Alice"}}
 *  - Array of primitives: ["apple", "banana"]
 *  - Empty array / primitive scalar
 */
function normalizeJsonToRecords(parsed: unknown): Record<string, unknown>[] {
  if (parsed === null || parsed === undefined) return [];
  if (Array.isArray(parsed)) {
    if (parsed.length === 0) return [];
    return parsed.map((item) => {
      if (item !== null && typeof item === "object" && !Array.isArray(item)) {
        return flattenRecord(item as Record<string, unknown>);
      }
      return { value: item === null || item === undefined ? "" : Array.isArray(item) ? JSON.stringify(item) : item };
    });
  }
  if (typeof parsed === "object") {
    const obj = parsed as Record<string, unknown>;
    const entries = Object.entries(obj);
    // If the top-level object wraps a single array of objects (common API export shape), unwrap it.
    if (entries.length === 1 && Array.isArray(entries[0][1])) {
      return normalizeJsonToRecords(entries[0][1]);
    }
    const arrayEntries = entries.filter(
      ([, v]) => Array.isArray(v) && v.length > 0 && v.every((x) => x !== null && typeof x === "object" && !Array.isArray(x))
    );
    if (arrayEntries.length === 1 && entries.length <= 3) {
      return normalizeJsonToRecords(arrayEntries[0][1]);
    }
    return [flattenRecord(obj)];
  }
  return [{ value: parsed }];
}

function escapeCsvCell(value: unknown): string {
  const s = value === null || value === undefined ? "" : String(value);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function recordsToCsv(records: Record<string, unknown>[]): string {
  if (records.length === 0) return "";
  const headers: string[] = [];
  const seen = new Set<string>();
  for (const row of records) {
    for (const key of Object.keys(row)) {
      if (!seen.has(key)) {
        seen.add(key);
        headers.push(key);
      }
    }
  }
  if (headers.length === 0) return "";
  const lines = [headers.map(escapeCsvCell).join(",")];
  for (const row of records) {
    lines.push(headers.map((h) => escapeCsvCell(row[h])).join(","));
  }
  return lines.join("\n");
}

function unwrapXmlToRecords(parsed: unknown): Record<string, unknown>[] {
  const unwrap = (obj: unknown): Record<string, unknown>[] => {
    if (Array.isArray(obj)) {
      return obj.map((x) =>
        x && typeof x === "object" && !Array.isArray(x)
          ? flattenRecord(x as Record<string, unknown>)
          : { value: x === null || x === undefined ? "" : Array.isArray(x) ? JSON.stringify(x) : x }
      );
    }
    if (obj && typeof obj === "object") {
      const entries = Object.entries(obj as Record<string, unknown>).filter(([k]) => !k.startsWith("?"));
      for (const [, val] of entries) {
        if (Array.isArray(val)) return unwrap(val);
      }
      if (entries.length === 1 && entries[0][1] && typeof entries[0][1] === "object") {
        return unwrap(entries[0][1]);
      }
      return [flattenRecord(Object.fromEntries(entries))];
    }
    return [{ value: obj === null || obj === undefined ? "" : obj }];
  };
  return unwrap(parsed);
}

export function convertStructuredDataString(
  rawText: string,
  sourceFormat: string,
  targetFormat: string
): { output: string; mime: string } {
  const src = sourceFormat.toLowerCase();
  const tgt = targetFormat.toLowerCase();

  if (src === "json") {
    const parsed = parseJsonSafely(rawText);
    if (tgt === "csv") {
      const records = normalizeJsonToRecords(parsed);
      return { output: recordsToCsv(records), mime: "text/csv" };
    }
    if (tgt === "xml") {
      const builder = new XMLBuilder({ ignoreAttributes: false, format: true, indentBy: "  " });
      const xmlBody = builder.build({ root: { item: parsed } });
      return { output: `<?xml version="1.0" encoding="UTF-8"?>\n${xmlBody}`, mime: "application/xml" };
    }
    if (tgt === "txt") {
      return { output: JSON.stringify(parsed, null, 2), mime: "text/plain" };
    }
  }

  if (src === "xml") {
    const parser = new XMLParser({ ignoreAttributes: false, parseAttributeValue: true });
    const parsed = parser.parse(stripBom(rawText));
    if (tgt === "json") {
      return { output: JSON.stringify(parsed, null, 2), mime: "application/json" };
    }
    if (tgt === "csv") {
      const records = unwrapXmlToRecords(parsed);
      return { output: recordsToCsv(records), mime: "text/csv" };
    }
    if (tgt === "txt") {
      return { output: JSON.stringify(parsed, null, 2), mime: "text/plain" };
    }
  }

  if (src === "csv") {
    const wb = XLSX.read(stripBom(rawText), { type: "string" });
    const ws = wb.Sheets[wb.SheetNames[0]];
    if (!ws) {
      return tgt === "json"
        ? { output: "[]", mime: "application/json" }
        : tgt === "xml"
          ? { output: `<?xml version="1.0" encoding="UTF-8"?>\n<rows></rows>`, mime: "application/xml" }
          : { output: "", mime: "text/plain" };
    }
    if (tgt === "json") {
      return { output: JSON.stringify(XLSX.utils.sheet_to_json(ws, { defval: "" }), null, 2), mime: "application/json" };
    }
    if (tgt === "xml") {
      const records = XLSX.utils.sheet_to_json(ws, { defval: "" });
      const builder = new XMLBuilder({ ignoreAttributes: false, format: true, indentBy: "  " });
      return { output: `<?xml version="1.0" encoding="UTF-8"?>\n${builder.build({ rows: { row: records } })}`, mime: "application/xml" };
    }
    if (tgt === "txt") {
      const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1 });
      return { output: rows.map((r) => r.map((c) => String(c ?? "")).join("\t")).join("\n"), mime: "text/plain" };
    }
  }

  throw new Error(`Unsupported local data conversion: ${src.toUpperCase()} → ${tgt.toUpperCase()}`);
}

export async function convertDataOrSpreadsheetLocally(
  inputUri: string,
  originalFilename: string,
  sourceFormat: string,
  targetFormat: string,
  onProgress?: (pct: number, msg: string) => void
): Promise<LocalConvertResult> {
  await ensureLocalDirs();
  const src = sourceFormat.toLowerCase();
  const tgt = targetFormat.toLowerCase();
  const stem = stemOf(originalFilename);
  const outName = `${stem}.${tgt}`;

  onProgress?.(20, `Reading ${src.toUpperCase()} file...`);

  // Binary XLSX input
  if (src === "xlsx") {
    const b64 = await FileSystem.readAsStringAsync(inputUri, { encoding: FileSystem.EncodingType.Base64 });
    const wb = XLSX.read(b64, { type: "base64" });
    const sheetNames = wb.SheetNames;
    if (!sheetNames.length || !wb.Sheets[sheetNames[0]]) {
      throw new Error("XLSX file contains no readable worksheets.");
    }
    const firstWs = wb.Sheets[sheetNames[0]];
    onProgress?.(60, `Converting ${sheetNames.length} worksheet(s) to ${tgt.toUpperCase()}...`);
    if (tgt === "csv") {
      return writeTextOutput(XLSX.utils.sheet_to_csv(firstWs), outName, "text/csv", "csv");
    }
    if (tgt === "json") {
      const jsonPayload =
        sheetNames.length > 1
          ? Object.fromEntries(
              sheetNames.map((name) => [name, XLSX.utils.sheet_to_json(wb.Sheets[name], { defval: "" })])
            )
          : XLSX.utils.sheet_to_json(firstWs, { defval: "" });
      return writeTextOutput(
        JSON.stringify(jsonPayload, null, 2),
        outName,
        "application/json",
        "json"
      );
    }
    if (tgt === "txt") {
      const sections = sheetNames.map((name) => {
        const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1 });
        const body = rows.map((r) => r.map((c) => String(c ?? "")).join("\t")).join("\n");
        return sheetNames.length > 1 ? `=== ${name} ===\n${body}` : body;
      });
      return writeTextOutput(sections.join("\n\n"), outName, "text/plain", "txt");
    }
    const htmlSections = sheetNames.map((name) => {
      const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1 });
      const title = sheetNames.length > 1 ? `${stem} — ${name}` : stem;
      return rowsToStyledHtml(rows, title);
    });
    const html =
      htmlSections.length === 1
        ? htmlSections[0]
        : htmlSections
            .map((h) => {
              const m = h.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
              return m ? m[1] : h;
            })
            .join("\n<hr style='margin:24px 0;border:none;border-top:1px solid #DDD8CC'/>\n");
    const finalHtml =
      htmlSections.length === 1
        ? html
        : htmlSections[0].replace(/<body[^>]*>[\s\S]*?<\/body>/i, () => `<body>${html}</body>`);
    if (tgt === "html") return writeTextOutput(finalHtml, outName, "text/html", "html");
    if (tgt === "pdf") return htmlToPdfFile(finalHtml, outName);
  }

  // Text-based JSON / XML / CSV input
  const rawText = await FileSystem.readAsStringAsync(inputUri, { encoding: FileSystem.EncodingType.UTF8 });
  onProgress?.(55, `Transforming ${src.toUpperCase()} to ${tgt.toUpperCase()}...`);

  if (tgt === "xlsx") {
    let ws: XLSX.WorkSheet;
    if (src === "json") {
      const parsed = parseJsonSafely(rawText);
      const records = normalizeJsonToRecords(parsed);
      ws = XLSX.utils.json_to_sheet(records);
    } else if (src === "xml") {
      const parser = new XMLParser({ ignoreAttributes: false, parseAttributeValue: true });
      const parsed = parser.parse(stripBom(rawText));
      const records = unwrapXmlToRecords(parsed);
      ws = XLSX.utils.json_to_sheet(records);
    } else {
      const wbIn = XLSX.read(stripBom(rawText), { type: "string" });
      ws = wbIn.Sheets[wbIn.SheetNames[0]] || XLSX.utils.aoa_to_sheet([]);
    }
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
    const outB64 = XLSX.write(wb, { type: "base64", bookType: "xlsx" });
    if (Platform.OS === "web") {
      const arr = XLSX.write(wb, { type: "array", bookType: "xlsx" });
      const blob = new Blob([arr], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      return { uri: URL.createObjectURL(blob), filename: outName, sizeBytes: blob.size, format: "xlsx" };
    }
    const dest = uniqueOutputUri(outName);
    await FileSystem.writeAsStringAsync(dest, outB64, { encoding: FileSystem.EncodingType.Base64 });
    const info = await FileSystem.getInfoAsync(dest);
    return {
      uri: dest,
      filename: outName,
      sizeBytes: info.exists && typeof info.size === "number" ? info.size : Math.round((outB64.length * 3) / 4),
      format: "xlsx",
    };
  }

  if (src === "csv" && (tgt === "html" || tgt === "pdf")) {
    const wb = XLSX.read(stripBom(rawText), { type: "string" });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = ws ? XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1 }) : [];
    const html = rowsToStyledHtml(rows, stem);
    if (tgt === "html") return writeTextOutput(html, outName, "text/html", "html");
    return htmlToPdfFile(html, outName);
  }

  const { output, mime } = convertStructuredDataString(rawText, src, tgt);
  return writeTextOutput(output, outName, mime, tgt);
}
