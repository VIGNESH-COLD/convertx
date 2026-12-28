import * as FileSystem from "expo-file-system";
import * as Print from "expo-print";
import { marked } from "marked";
import { Platform } from "react-native";

import { writeTextOutput } from "@/services/localConverters/dataConverter";
import { LocalConvertResult } from "@/services/localConverters/imageConverter";
import { ensureLocalDirs, uniqueOutputUri } from "@/services/localStorage";

function escapeHtml(s: string): string {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] || c));
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<head[\s\S]*?<\/head>/gi, "")
    .replace(/<title[\s\S]*?<\/title>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(td|th)\s*>\s*<(td|th)[^>]*>/gi, "\t")
    .replace(/<\/(p|div|li|h[1-6]|tr|blockquote|pre)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|nbsp|amp|lt|gt|quot|apos);/gi, (match, entity: string) => {
      const lower = entity.toLowerCase();
      if (lower === "nbsp") return " ";
      if (lower === "amp") return "&";
      if (lower === "lt") return "<";
      if (lower === "gt") return ">";
      if (lower === "quot") return '"';
      if (lower === "apos") return "'";
      if (lower.startsWith("#x")) {
        const code = parseInt(lower.slice(2), 16);
        return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
      }
      if (lower.startsWith("#")) {
        const code = parseInt(lower.slice(1), 10);
        return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
      }
      return match;
    })
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function wrapStyledHtml(bodyHtml: string, title: string): string {
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #242521;
      line-height: 1.65;
      max-width: 780px;
      margin: 28px auto;
      padding: 0 20px;
      font-size: 14px;
      background: #FAF9F5;
    }
    h1, h2, h3 { color: #242521; margin-top: 1.2em; }
    h1 { border-bottom: 2px solid #16865B; padding-bottom: 6px; }
    pre { background: #242521; color: #FAF9F5; padding: 14px; border-radius: 10px; overflow-x: auto; }
    code { background: #EDEAE1; padding: 2px 5px; border-radius: 4px; font-family: monospace; }
    pre code { background: transparent; padding: 0; color: inherit; }
    blockquote { border-left: 4px solid #16865B; margin: 12px 0; padding: 6px 14px; background: #F5F3ED; color: #4A4B44; }
    table { border-collapse: collapse; width: 100%; margin: 14px 0; }
    th, td { border: 1px solid #DDD8CC; padding: 8px; text-align: left; }
    th { background: #16865B; color: #FFFFFF; }
  </style>
</head>
<body>${bodyHtml}</body>
</html>`;
}

export async function renderHtmlToPdfLocally(html: string, outName: string): Promise<LocalConvertResult> {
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

export async function convertTextDocumentLocally(
  rawText: string,
  originalFilename: string,
  sourceFormat: string,
  targetFormat: string,
  onProgress?: (pct: number, msg: string) => void
): Promise<LocalConvertResult> {
  const src = sourceFormat.toLowerCase();
  const tgt = targetFormat.toLowerCase();
  const stem = (originalFilename || "document").replace(/\.[^.]+$/, "") || "document";
  const outName = `${stem}.${tgt}`;

  onProgress?.(30, `Parsing ${src.toUpperCase()} document...`);

  let html = "";
  if (src === "md") {
    const rendered = await marked.parse(rawText);
    html = wrapStyledHtml(rendered, stem);
  } else if (src === "html") {
    html = rawText.toLowerCase().includes("<html") ? rawText : wrapStyledHtml(rawText, stem);
  } else {
    const paras = rawText
      .split(/\r?\n/)
      .map((line) => (line.trim() ? `<p style="margin:0 0 8px 0;">${escapeHtml(line)}</p>` : "<br/>"))
      .join("\n");
    html = wrapStyledHtml(paras, stem);
  }

  onProgress?.(70, `Generating ${tgt.toUpperCase()} on device...`);

  if (tgt === "html") {
    return writeTextOutput(html, outName, "text/html", "html");
  }
  if (tgt === "txt") {
    return writeTextOutput(stripHtmlTags(html), outName, "text/plain", "txt");
  }
  if (tgt === "pdf") {
    return renderHtmlToPdfLocally(html, outName);
  }

  throw new Error(`Unsupported local document conversion: ${src.toUpperCase()} → ${tgt.toUpperCase()}`);
}

export async function convertTextDocFileLocally(
  inputUri: string,
  originalFilename: string,
  sourceFormat: string,
  targetFormat: string,
  onProgress?: (pct: number, msg: string) => void
): Promise<LocalConvertResult> {
  const rawText = await FileSystem.readAsStringAsync(inputUri, { encoding: FileSystem.EncodingType.UTF8 });
  return convertTextDocumentLocally(rawText, originalFilename, sourceFormat, targetFormat, onProgress);
}
