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

function bytesOfUtf8(str: string): number {
  try {
    return new TextEncoder().encode(str).length;
  } catch {
    return str.length;
  }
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
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>
  body { font-family: -apple-system, system-ui, sans-serif; color: #242521; padding: 20px; font-size: 12px; background: #FAF9F5; }
  h2 { margin: 0 0 12px 0; color: #16865B; }
  table { border-collapse: collapse; width: 100%; }
  th, td { border: 1px solid #DDD8CC; padding: 6px 8px; text-align: left; word-break: break-word; }
  th { background: #16865B; color: #FFFFFF; font-weight: 700; }
  tr:nth-child(even) td { background: #F5F3ED; }
</style></head><body><h2>${escapeHtml(title)}</h2><table><thead><tr>
${header.map((h) => `<th>${escapeHtml(String(h ?? ""))}</th>`).join("")}
</tr></thead><tbody>
${body.map((r) => `<tr>${header.map((_, i) => `<td>${escapeHtml(String(r[i] ?? ""))}</td>`).join("")}</tr>`).join("")}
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

export function convertStructuredDataString(
  rawText: string,
  sourceFormat: string,
  targetFormat: string
): { output: string; mime: string } {
  const src = sourceFormat.toLowerCase();
  const tgt = targetFormat.toLowerCase();

  if (src === "json") {
    const parsed = JSON.parse(rawText);
    const records = Array.isArray(parsed) ? parsed : [parsed];
    if (tgt === "csv") {
      const ws = XLSX.utils.json_to_sheet(records);
      return { output: XLSX.utils.sheet_to_csv(ws), mime: "text/csv" };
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
    const parsed = parser.parse(rawText);
    if (tgt === "json") {
      return { output: JSON.stringify(parsed, null, 2), mime: "application/json" };
    }
    if (tgt === "csv") {
      // Flatten first nested array or object collection
      const findRows = (obj: unknown): Record<string, unknown>[] => {
        if (Array.isArray(obj)) return obj.filter((x) => x && typeof x === "object") as Record<string, unknown>[];
        if (obj && typeof obj === "object") {
          for (const val of Object.values(obj as Record<string, unknown>)) {
            if (Array.isArray(val)) return val.map((x) => (typeof x === "object" && x ? (x as Record<string, unknown>) : { value: x }));
          }
          for (const val of Object.values(obj as Record<string, unknown>)) {
            const nested = findRows(val);
            if (nested.length) return nested;
          }
          return [obj as Record<string, unknown>];
        }
        return [{ value: obj }];
      };
      const ws = XLSX.utils.json_to_sheet(findRows(parsed));
      return { output: XLSX.utils.sheet_to_csv(ws), mime: "text/csv" };
    }
    if (tgt === "txt") {
      return { output: JSON.stringify(parsed, null, 2), mime: "text/plain" };
    }
  }

  if (src === "csv") {
    const wb = XLSX.read(rawText, { type: "string" });
    const ws = wb.Sheets[wb.SheetNames[0]];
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
    const ws = wb.Sheets[wb.SheetNames[0]];
    onProgress?.(60, `Converting worksheet to ${tgt.toUpperCase()}...`);
    if (tgt === "csv") {
      return writeTextOutput(XLSX.utils.sheet_to_csv(ws), outName, "text/csv", "csv");
    }
    if (tgt === "json") {
      return writeTextOutput(
        JSON.stringify(XLSX.utils.sheet_to_json(ws, { defval: "" }), null, 2),
        outName,
        "application/json",
        "json"
      );
    }
    if (tgt === "txt") {
      const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1 });
      return writeTextOutput(
        rows.map((r) => r.map((c) => String(c ?? "")).join("\t")).join("\n"),
        outName,
        "text/plain",
        "txt"
      );
    }
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1 });
    const html = rowsToStyledHtml(rows, stem);
    if (tgt === "html") return writeTextOutput(html, outName, "text/html", "html");
    if (tgt === "pdf") return htmlToPdfFile(html, outName);
  }

  // Text-based JSON / XML / CSV input
  const rawText = await FileSystem.readAsStringAsync(inputUri, { encoding: FileSystem.EncodingType.UTF8 });
  onProgress?.(55, `Transforming ${src.toUpperCase()} to ${tgt.toUpperCase()}...`);

  if (tgt === "xlsx") {
    let ws: XLSX.WorkSheet;
    if (src === "json") {
      const parsed = JSON.parse(rawText);
      const records = Array.isArray(parsed) ? parsed : [parsed];
      ws = XLSX.utils.json_to_sheet(records);
    } else {
      const wbIn = XLSX.read(rawText, { type: "string" });
      ws = wbIn.Sheets[wbIn.SheetNames[0]];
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
    const wb = XLSX.read(rawText, { type: "string" });
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]], { header: 1 });
    const html = rowsToStyledHtml(rows, stem);
    if (tgt === "html") return writeTextOutput(html, outName, "text/html", "html");
    return htmlToPdfFile(html, outName);
  }

  const { output, mime } = convertStructuredDataString(rawText, src, tgt);
  return writeTextOutput(output, outName, mime, tgt);
}
