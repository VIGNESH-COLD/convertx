import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import * as FileSystem from "expo-file-system";
import { XMLParser } from "fast-xml-parser";
import JSZip from "jszip";
import mammoth from "mammoth";
import { Platform } from "react-native";

import { writeTextOutput } from "@/services/localConverters/dataConverter";
import { renderHtmlToPdfLocally } from "@/services/localConverters/documentConverter";
import { LocalConvertResult } from "@/services/localConverters/imageConverter";
import { ensureLocalDirs, uniqueOutputUri } from "@/services/localStorage";

function stemOf(filename: string): string {
  return (filename || "document").replace(/\.[^.]+$/, "") || "document";
}

function escapeHtml(s: string): string {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] || c));
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = globalThis.atob(b64.replace(/\s+/g, ""));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function wrapOfficeHtml(bodyHtml: string, title: string): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #242521; background: #FAF9F5; line-height: 1.6; max-width: 780px; margin: 28px auto; padding: 0 20px; font-size: 14px; }
  h1, h2, h3 { color: #242521; margin-top: 1.2em; }
  table { border-collapse: collapse; width: 100%; margin: 12px 0; }
  th, td { border: 1px solid #DDD8CC; padding: 6px 8px; text-align: left; }
  th { background: #16865B; color: #FFFFFF; }
  img { max-width: 100%; height: auto; }
  hr { border: none; border-top: 1px solid #E2DDD0; margin: 24px 0; }
</style></head><body>${bodyHtml}</body></html>`;
}

export async function convertDocxLocally(
  inputUri: string,
  originalFilename: string,
  targetFormat: string,
  onProgress?: (pct: number, msg: string) => void
): Promise<LocalConvertResult> {
  const stem = stemOf(originalFilename);
  const tgt = targetFormat.toLowerCase();
  const outName = `${stem}.${tgt}`;

  onProgress?.(20, "Reading DOCX document...");
  const b64 = await FileSystem.readAsStringAsync(inputUri, { encoding: FileSystem.EncodingType.Base64 });
  const arrayBuffer = base64ToArrayBuffer(b64);

  if (tgt === "txt") {
    onProgress?.(60, "Extracting text from DOCX...");
    const result = await mammoth.extractRawText({ arrayBuffer });
    return writeTextOutput(result.value || "", outName, "text/plain", "txt");
  }

  onProgress?.(55, "Converting DOCX to HTML...");
  const htmlResult = await mammoth.convertToHtml({ arrayBuffer });
  const fullHtml = wrapOfficeHtml(htmlResult.value || "<p></p>", stem);

  if (tgt === "html") {
    return writeTextOutput(fullHtml, outName, "text/html", "html");
  }
  if (tgt === "pdf") {
    onProgress?.(80, "Rendering DOCX HTML to PDF...");
    return renderHtmlToPdfLocally(fullHtml, outName);
  }

  throw new Error(`Unsupported local DOCX target format: ${tgt.toUpperCase()}`);
}

export async function textToDocxLocally(
  rawText: string,
  originalFilename: string,
  sourceFormat: string,
  onProgress?: (pct: number, msg: string) => void
): Promise<LocalConvertResult> {
  await ensureLocalDirs();
  const stem = stemOf(originalFilename);
  const outName = `${stem}.docx`;
  onProgress?.(30, `Building Word document from ${sourceFormat.toUpperCase()}...`);

  const text = sourceFormat.toLowerCase() === "html" ? stripHtmlTags(rawText) : rawText;
  const lines = text.split(/\r?\n/);

  const children: Paragraph[] = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return new Paragraph({ text: "" });
    if (sourceFormat.toLowerCase() === "md") {
      if (trimmed.startsWith("### ")) {
        return new Paragraph({ text: trimmed.slice(4), heading: HeadingLevel.HEADING_3 });
      }
      if (trimmed.startsWith("## ")) {
        return new Paragraph({ text: trimmed.slice(3), heading: HeadingLevel.HEADING_2 });
      }
      if (trimmed.startsWith("# ")) {
        return new Paragraph({ text: trimmed.slice(2), heading: HeadingLevel.HEADING_1 });
      }
      if (/^[-*]\s+/.test(trimmed)) {
        return new Paragraph({ text: trimmed.replace(/^[-*]\s+/, ""), bullet: { level: 0 } });
      }
    }
    return new Paragraph({
      children: [new TextRun({ text: line, size: 22 })],
      spacing: { after: 100 },
    });
  });

  const doc = new Document({
    sections: [{ properties: {}, children: children.length ? children : [new Paragraph("")] }],
  });

  onProgress?.(75, "Packing DOCX archive...");
  const mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

  if (Platform.OS === "web") {
    const blob = await Packer.toBlob(doc);
    return { uri: URL.createObjectURL(blob), filename: outName, sizeBytes: blob.size, format: "docx" };
  }

  const outB64 = await Packer.toBase64String(doc);
  const dest = uniqueOutputUri(outName);
  await FileSystem.writeAsStringAsync(dest, outB64, { encoding: FileSystem.EncodingType.Base64 });
  const info = await FileSystem.getInfoAsync(dest);
  return {
    uri: dest,
    filename: outName,
    sizeBytes: info.exists && typeof info.size === "number" ? info.size : Math.round((outB64.length * 3) / 4),
    format: "docx",
  };
}

function resolveZipPath(baseDir: string, relPath: string): string {
  const combined = baseDir ? `${baseDir}/${relPath}` : relPath;
  const parts: string[] = [];
  for (const part of combined.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return parts.join("/");
}

export async function convertEpubLocally(
  inputUri: string,
  originalFilename: string,
  targetFormat: string,
  onProgress?: (pct: number, msg: string) => void
): Promise<LocalConvertResult> {
  const stem = stemOf(originalFilename);
  const tgt = targetFormat.toLowerCase();
  const outName = `${stem}.${tgt}`;

  onProgress?.(20, "Opening EPUB container...");
  const b64 = await FileSystem.readAsStringAsync(inputUri, { encoding: FileSystem.EncodingType.Base64 });
  const zip = await JSZip.loadAsync(b64, { base64: true });
  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_" });

  const containerFile = zip.file("META-INF/container.xml");
  if (!containerFile) throw new Error("Invalid EPUB: missing META-INF/container.xml.");

  const containerXml = await containerFile.async("string");
  const containerObj = parser.parse(containerXml);
  const rootfile = containerObj?.container?.rootfiles?.rootfile;
  const opfPath: string = Array.isArray(rootfile) ? rootfile[0]?.["@_full-path"] : rootfile?.["@_full-path"];
  if (!opfPath || !zip.file(opfPath)) {
    throw new Error("Invalid EPUB: could not locate OPF package manifest.");
  }

  const opfDir = opfPath.includes("/") ? opfPath.slice(0, opfPath.lastIndexOf("/")) : "";
  const opfXml = await zip.file(opfPath)!.async("string");
  const opfObj = parser.parse(opfXml);
  const manifestRaw = opfObj?.package?.manifest?.item || [];
  const manifestItems = Array.isArray(manifestRaw) ? manifestRaw : [manifestRaw];
  const idToHref = new Map<string, string>();
  for (const item of manifestItems) {
    if (item?.["@_id"] && item?.["@_href"]) {
      idToHref.set(String(item["@_id"]), String(item["@_href"]));
    }
  }

  const spineRaw = opfObj?.package?.spine?.itemref || [];
  const spineRefs = Array.isArray(spineRaw) ? spineRaw : [spineRaw];
  const htmlParts: string[] = [];

  for (let i = 0; i < spineRefs.length; i++) {
    const idref = spineRefs[i]?.["@_idref"];
    const href = idToHref.get(String(idref || ""));
    if (!href) continue;
    const fullHref = resolveZipPath(opfDir, decodeURIComponent(href.split("#")[0]));
    const chapterFile = zip.file(fullHref);
    if (!chapterFile) continue;
    const rawHtml = await chapterFile.async("string");
    const bodyMatch = rawHtml.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    htmlParts.push(bodyMatch ? bodyMatch[1] : rawHtml);
    onProgress?.(25 + Math.round(((i + 1) / Math.max(1, spineRefs.length)) * 55), `Read chapter ${i + 1}/${spineRefs.length}`);
  }

  if (!htmlParts.length) {
    throw new Error("EPUB contained no readable chapters.");
  }

  const combinedHtml = wrapOfficeHtml(htmlParts.join("\n<hr/>\n"), stem);
  if (tgt === "html") {
    return writeTextOutput(combinedHtml, outName, "text/html", "html");
  }
  if (tgt === "txt") {
    return writeTextOutput(stripHtmlTags(combinedHtml), outName, "text/plain", "txt");
  }
  if (tgt === "pdf") {
    onProgress?.(85, "Rendering EPUB to PDF...");
    return renderHtmlToPdfLocally(combinedHtml, outName);
  }
  throw new Error(`Unsupported EPUB target format: ${tgt.toUpperCase()}`);
}
