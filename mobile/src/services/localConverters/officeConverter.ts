import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import * as FileSystem from "expo-file-system";
import { XMLParser } from "fast-xml-parser";
import JSZip from "jszip";
import mammoth from "mammoth";
import { Platform } from "react-native";
import * as XLSX from "xlsx";

import { writeTextOutput } from "@/services/localConverters/dataConverter";
import { renderHtmlToPdfLocally } from "@/services/localConverters/documentConverter";
import { LocalConvertResult } from "@/services/localConverters/imageConverter";
import { extractSlidesFromPptBytes, extractTextFromDocBytes } from "@/services/localConverters/legacyOfficeConverter";
import {
  buildOdtBase64,
  buildPptxFromImagesBase64,
  buildPptxFromTextSlidesBase64,
  buildRtfDocument,
  htmlToParagraphs,
  ParsedSlide,
  parsePptxBase64,
  slidesToHtml,
  textToParagraphs,
} from "@/services/localConverters/ooXmlBuilders";
import { ensureLocalDirs, uniqueOutputUri } from "@/services/localStorage";
import { pdfToImageNative, pdfToImagesZipNative } from "../../../modules/convertx-pdf";

function stemOf(filename: string): string {
  return (filename || "document").replace(/\.[^.]+$/, "") || "document";
}

function escapeHtml(s: string): string {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] || c));
}

const B64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/\s+/g, "");
  if (typeof globalThis.atob === "function") {
    const binary = globalThis.atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
  const stripped = clean.replace(/=+$/, "");
  const out = new Uint8Array(Math.floor((stripped.length * 3) / 4));
  let ptr = 0;
  for (let i = 0; i < stripped.length; i += 4) {
    const c0 = B64_CHARS.indexOf(stripped[i]);
    const c1 = B64_CHARS.indexOf(stripped[i + 1]);
    const c2 = i + 2 < stripped.length ? B64_CHARS.indexOf(stripped[i + 2]) : -1;
    const c3 = i + 3 < stripped.length ? B64_CHARS.indexOf(stripped[i + 3]) : -1;
    if (c0 < 0 || c1 < 0) break;
    out[ptr++] = (c0 << 2) | (c1 >> 4);
    if (c2 >= 0) out[ptr++] = ((c1 & 15) << 4) | (c2 >> 2);
    if (c3 >= 0) out[ptr++] = ((c2 & 3) << 6) | c3;
  }
  return out.subarray(0, ptr);
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const bytes = base64ToBytes(b64);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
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

function wrapOfficeHtml(bodyHtml: string, title: string): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #14201B; background: #F3F6F4; line-height: 1.6; max-width: 780px; margin: 28px auto; padding: 0 20px; font-size: 14px; }
  h1, h2, h3 { color: #0E3B2C; margin-top: 1.2em; }
  table { border-collapse: collapse; width: 100%; margin: 12px 0; background: #FFFFFF; }
  th, td { border: 1px solid #DFE6E2; padding: 6px 8px; text-align: left; }
  th { background: #0F6B4A; color: #FFFFFF; }
  img { max-width: 100%; height: auto; }
  hr { border: none; border-top: 1px solid #E8EDEA; margin: 24px 0; }
</style></head><body>${bodyHtml}</body></html>`;
}

async function writeBinaryBase64Output(
  outB64: string,
  outName: string,
  mime: string,
  format: string
): Promise<LocalConvertResult> {
  await ensureLocalDirs();
  if (Platform.OS === "web") {
    const bytes = base64ToBytes(outB64);
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: mime });
    return { uri: URL.createObjectURL(blob), filename: outName, sizeBytes: blob.size, format };
  }
  const dest = uniqueOutputUri(outName);
  await FileSystem.writeAsStringAsync(dest, outB64, { encoding: FileSystem.EncodingType.Base64 });
  const info = await FileSystem.getInfoAsync(dest);
  return {
    uri: dest,
    filename: outName,
    sizeBytes: info.exists && typeof info.size === "number" ? info.size : Math.round((outB64.length * 3) / 4),
    format,
  };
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

  onProgress?.(50, "Parsing DOCX formatting...");
  const htmlResult = await mammoth.convertToHtml({ arrayBuffer });
  const bodyHtml = htmlResult.value || "<p></p>";
  const fullHtml = wrapOfficeHtml(bodyHtml, stem);

  if (tgt === "html") {
    return writeTextOutput(fullHtml, outName, "text/html", "html");
  }
  if (tgt === "pdf") {
    onProgress?.(80, "Rendering DOCX HTML to PDF...");
    return renderHtmlToPdfLocally(fullHtml, outName);
  }
  if (tgt === "rtf") {
    onProgress?.(75, "Building RTF document...");
    const rtf = buildRtfDocument(htmlToParagraphs(bodyHtml));
    return writeTextOutput(rtf, outName, "application/rtf", "rtf");
  }
  if (tgt === "odt") {
    onProgress?.(75, "Building OpenDocument ODT archive...");
    const odtB64 = await buildOdtBase64(stem, htmlToParagraphs(bodyHtml));
    return writeBinaryBase64Output(odtB64, outName, "application/vnd.oasis.opendocument.text", "odt");
  }

  throw new Error(`Unsupported local DOCX target format: ${tgt.toUpperCase()}`);
}

function parseInlineRuns(line: string, isMarkdown: boolean): TextRun[] {
  if (!isMarkdown) return [new TextRun({ text: line, size: 22 })];
  const runs: TextRun[] = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      runs.push(new TextRun({ text: line.slice(lastIndex, match.index), size: 22 }));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      runs.push(new TextRun({ text: token.slice(2, -2), bold: true, size: 22 }));
    } else if (token.startsWith("*") && token.endsWith("*")) {
      runs.push(new TextRun({ text: token.slice(1, -1), italics: true, size: 22 }));
    } else if (token.startsWith("`") && token.endsWith("`")) {
      runs.push(new TextRun({ text: token.slice(1, -1), font: "Courier New", size: 20 }));
    }
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < line.length) {
    runs.push(new TextRun({ text: line.slice(lastIndex), size: 22 }));
  }
  return runs.length ? runs : [new TextRun({ text: line, size: 22 })];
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

  const isMd = sourceFormat.toLowerCase() === "md";
  const text = sourceFormat.toLowerCase() === "html" ? stripHtmlTags(rawText) : rawText;
  const lines = text.split(/\r?\n/);

  const children: Paragraph[] = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return new Paragraph({ text: "" });
    if (trimmed === "--- Page Break ---") {
      return new Paragraph({ pageBreakBefore: true, text: "" });
    }
    if (isMd) {
      if (trimmed.startsWith("### ")) {
        return new Paragraph({ children: parseInlineRuns(trimmed.slice(4), true), heading: HeadingLevel.HEADING_3 });
      }
      if (trimmed.startsWith("## ")) {
        return new Paragraph({ children: parseInlineRuns(trimmed.slice(3), true), heading: HeadingLevel.HEADING_2 });
      }
      if (trimmed.startsWith("# ")) {
        return new Paragraph({ children: parseInlineRuns(trimmed.slice(2), true), heading: HeadingLevel.HEADING_1 });
      }
      if (/^[-*+]\s+/.test(trimmed)) {
        return new Paragraph({ children: parseInlineRuns(trimmed.replace(/^[-*+]\s+/, ""), true), bullet: { level: 0 } });
      }
      if (trimmed.startsWith("> ")) {
        return new Paragraph({
          children: parseInlineRuns(trimmed.slice(2), true),
          indent: { left: 480 },
          spacing: { after: 100 },
        });
      }
    }
    return new Paragraph({
      children: parseInlineRuns(line, isMd),
      spacing: { after: 100 },
    });
  });

  const doc = new Document({
    sections: [{ properties: {}, children: children.length ? children : [new Paragraph("")] }],
  });

  onProgress?.(75, "Packing DOCX archive...");
  if (Platform.OS === "web") {
    const blob = await Packer.toBlob(doc);
    return { uri: URL.createObjectURL(blob), filename: outName, sizeBytes: blob.size, format: "docx" };
  }

  const outB64 = await Packer.toBase64String(doc);
  return writeBinaryBase64Output(
    outB64,
    outName,
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "docx"
  );
}

export async function textToRtfLocally(
  rawText: string,
  originalFilename: string,
  sourceFormat: string,
  overrideExt = "rtf",
  onProgress?: (pct: number, msg: string) => void
): Promise<LocalConvertResult> {
  const stem = stemOf(originalFilename);
  const outName = `${stem}.${overrideExt}`;
  onProgress?.(50, `Building ${overrideExt.toUpperCase()} document...`);
  const paragraphs =
    sourceFormat.toLowerCase() === "html"
      ? htmlToParagraphs(rawText)
      : textToParagraphs(rawText, sourceFormat.toLowerCase() === "md");
  const rtf = buildRtfDocument(paragraphs);
  const mime = overrideExt === "doc" ? "application/msword" : "application/rtf";
  return writeTextOutput(rtf, outName, mime, overrideExt);
}

export async function textToOdtLocally(
  rawText: string,
  originalFilename: string,
  sourceFormat: string,
  onProgress?: (pct: number, msg: string) => void
): Promise<LocalConvertResult> {
  const stem = stemOf(originalFilename);
  const outName = `${stem}.odt`;
  onProgress?.(50, "Building OpenDocument ODT...");
  const paragraphs =
    sourceFormat.toLowerCase() === "html"
      ? htmlToParagraphs(rawText)
      : textToParagraphs(rawText, sourceFormat.toLowerCase() === "md");
  const odtB64 = await buildOdtBase64(stem, paragraphs);
  return writeBinaryBase64Output(odtB64, outName, "application/vnd.oasis.opendocument.text", "odt");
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

function safeDecodeUriComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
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
  const rawOpfPath: string = Array.isArray(rootfile) ? rootfile[0]?.["@_full-path"] : rootfile?.["@_full-path"];
  const opfPath = rawOpfPath && zip.file(rawOpfPath) ? rawOpfPath : rawOpfPath ? safeDecodeUriComponent(rawOpfPath) : "";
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
    const rawHref = href.split("#")[0];
    const resolvedDecoded = resolveZipPath(opfDir, safeDecodeUriComponent(rawHref));
    const chapterFile = zip.file(resolvedDecoded) || zip.file(resolveZipPath(opfDir, rawHref));
    if (!chapterFile) continue;
    const rawHtml = await chapterFile.async("string");
    const bodyMatch = rawHtml.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    htmlParts.push(bodyMatch ? bodyMatch[1] : rawHtml);
    onProgress?.(25 + Math.round(((i + 1) / Math.max(1, spineRefs.length)) * 55), `Read chapter ${i + 1}/${spineRefs.length}`);
  }

  if (!htmlParts.length) {
    throw new Error("EPUB contained no readable chapters.");
  }

  const bodyHtml = htmlParts.join("\n<hr/>\n");
  const combinedHtml = wrapOfficeHtml(bodyHtml, stem);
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
  if (tgt === "rtf") {
    return textToRtfLocally(bodyHtml, originalFilename, "html", "rtf", onProgress);
  }
  if (tgt === "odt") {
    return textToOdtLocally(bodyHtml, originalFilename, "html", onProgress);
  }
  throw new Error(`Unsupported EPUB target format: ${tgt.toUpperCase()}`);
}

/**
 * Legacy Word 97-2003 (.doc OLE2) -> pdf, docx, txt, html, rtf, odt.
 */
export async function convertLegacyDocLocally(
  inputUri: string,
  originalFilename: string,
  targetFormat: string,
  onProgress?: (pct: number, msg: string) => void
): Promise<LocalConvertResult> {
  const stem = stemOf(originalFilename);
  const tgt = targetFormat.toLowerCase();
  const outName = `${stem}.${tgt}`;
  onProgress?.(20, "Parsing legacy .doc binary...");
  const b64 = await FileSystem.readAsStringAsync(inputUri, { encoding: FileSystem.EncodingType.Base64 });
  const text = extractTextFromDocBytes(base64ToBytes(b64));

  if (tgt === "txt") return writeTextOutput(text, outName, "text/plain", "txt");
  if (tgt === "docx") return textToDocxLocally(text, originalFilename, "txt", onProgress);
  if (tgt === "rtf") return textToRtfLocally(text, originalFilename, "txt", "rtf", onProgress);
  if (tgt === "odt") return textToOdtLocally(text, originalFilename, "txt", onProgress);

  const html = wrapOfficeHtml(
    text
      .split(/\n{2,}/)
      .map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br/>")}</p>`)
      .join("\n"),
    stem
  );
  if (tgt === "html") return writeTextOutput(html, outName, "text/html", "html");
  if (tgt === "pdf") {
    onProgress?.(75, "Rendering .doc to PDF...");
    return renderHtmlToPdfLocally(html, outName);
  }
  throw new Error(`Unsupported legacy .doc target format: ${tgt.toUpperCase()}`);
}

async function renderSlidesToOutput(
  slides: ParsedSlide[],
  originalFilename: string,
  targetFormat: string,
  onProgress?: (pct: number, msg: string) => void
): Promise<LocalConvertResult> {
  const stem = stemOf(originalFilename);
  const tgt = targetFormat.toLowerCase();
  const outName = `${stem}.${tgt}`;

  if (tgt === "txt") {
    const txt = slides
      .map((s) => `=== Slide ${s.index}: ${s.title} ===\n${s.paragraphs.join("\n")}`)
      .join("\n\n");
    return writeTextOutput(txt, outName, "text/plain", "txt");
  }
  if (tgt === "pptx") {
    onProgress?.(65, "Building PPTX deck...");
    const pptxB64 = await buildPptxFromTextSlidesBase64(slides, stem);
    return writeBinaryBase64Output(
      pptxB64,
      outName,
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "pptx"
    );
  }

  const html = slidesToHtml(slides, stem);
  if (tgt === "html") return writeTextOutput(html, outName, "text/html", "html");

  onProgress?.(60, "Rendering slides to PDF...");
  const pdfResult = await renderHtmlToPdfLocally(html, `${stem}_slides_tmp.pdf`);
  if (tgt === "pdf") {
    return { ...pdfResult, filename: outName };
  }
  if (tgt === "jpg" || tgt === "png") {
    onProgress?.(85, `Rendering slide 1 to ${tgt.toUpperCase()}...`);
    const outUri = uniqueOutputUri(outName);
    try {
      const rendered = await pdfToImageNative(pdfResult.uri, outUri, tgt, 0, 150);
      return { uri: rendered.uri, filename: outName, sizeBytes: rendered.sizeBytes, format: tgt };
    } finally {
      await FileSystem.deleteAsync(pdfResult.uri, { idempotent: true });
    }
  }
  throw new Error(`Unsupported presentation target format: ${tgt.toUpperCase()}`);
}

export async function convertPptxLocally(
  inputUri: string,
  originalFilename: string,
  targetFormat: string,
  onProgress?: (pct: number, msg: string) => void
): Promise<LocalConvertResult> {
  onProgress?.(20, "Reading PPTX slides...");
  const b64 = await FileSystem.readAsStringAsync(inputUri, { encoding: FileSystem.EncodingType.Base64 });
  const slides = await parsePptxBase64(b64);
  if (!slides.length) {
    throw new Error("PPTX file contains no readable slides.");
  }
  return renderSlidesToOutput(slides, originalFilename, targetFormat, onProgress);
}

export async function convertLegacyPptLocally(
  inputUri: string,
  originalFilename: string,
  targetFormat: string,
  onProgress?: (pct: number, msg: string) => void
): Promise<LocalConvertResult> {
  onProgress?.(20, "Parsing legacy .ppt binary...");
  const b64 = await FileSystem.readAsStringAsync(inputUri, { encoding: FileSystem.EncodingType.Base64 });
  const slides = extractSlidesFromPptBytes(base64ToBytes(b64));
  return renderSlidesToOutput(slides, originalFilename, targetFormat, onProgress);
}

export async function pdfTextToHtmlLocally(
  extractedText: string,
  originalFilename: string
): Promise<LocalConvertResult> {
  const stem = stemOf(originalFilename);
  const body = extractedText
    .split(/\n{2,}/)
    .map((block) => `<p>${escapeHtml(block.trim()).replace(/\n/g, "<br/>")}</p>`)
    .join("\n");
  return writeTextOutput(wrapOfficeHtml(body || "<p></p>", stem), `${stem}.html`, "text/html", "html");
}

export async function pdfTextToXlsxLocally(
  extractedText: string,
  originalFilename: string,
  onProgress?: (pct: number, msg: string) => void
): Promise<LocalConvertResult> {
  onProgress?.(60, "Extracting tables & rows to Excel...");
  const stem = stemOf(originalFilename);
  const outName = `${stem}.xlsx`;
  const lines = extractedText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const rows: string[][] = lines.map((line) => {
    if (line.includes("\t")) return line.split("\t").map((c) => c.trim());
    if (/\s{2,}/.test(line)) return line.split(/\s{2,}/).map((c) => c.trim());
    return [line.trim()];
  });
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows.length ? rows : [[""]]);
  XLSX.utils.book_append_sheet(wb, ws, "Extracted PDF");
  const outB64 = XLSX.write(wb, { type: "base64", bookType: "xlsx" }) as string;
  return writeBinaryBase64Output(
    outB64,
    outName,
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "xlsx"
  );
}

export async function pdfToPptxLocally(
  pdfUri: string,
  originalFilename: string,
  onProgress?: (pct: number, msg: string) => void
): Promise<LocalConvertResult> {
  const stem = stemOf(originalFilename);
  const outName = `${stem}.pptx`;
  const tmpZip = uniqueOutputUri(`${stem}_pdf_pages.zip`);
  onProgress?.(25, "Rendering PDF pages to slide images...");
  try {
    const zipRes = await pdfToImagesZipNative(pdfUri, tmpZip, "png", 130);
    onProgress?.(65, "Packaging slides into PPTX...");
    const zipB64 = await FileSystem.readAsStringAsync(zipRes.uri, { encoding: FileSystem.EncodingType.Base64 });
    const zip = await JSZip.loadAsync(zipB64, { base64: true });
    const imgNames = Object.keys(zip.files)
      .filter((n) => /\.(png|jpg|jpeg)$/i.test(n))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
    const slideInputs = [];
    for (const name of imgNames) {
      const b64 = await zip.file(name)!.async("base64");
      const ext: "png" | "jpg" = /\.jpe?g$/i.test(name) ? "jpg" : "png";
      slideInputs.push({ base64: b64, ext });
    }
    const pptxB64 = await buildPptxFromImagesBase64(slideInputs, stem);
    return writeBinaryBase64Output(
      pptxB64,
      outName,
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "pptx"
    );
  } finally {
    await FileSystem.deleteAsync(tmpZip, { idempotent: true });
  }
}
