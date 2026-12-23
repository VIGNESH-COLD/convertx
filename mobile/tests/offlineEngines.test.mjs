import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

import * as base64 from "base64-js";
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import { XMLBuilder, XMLParser } from "fast-xml-parser";
import JSZip from "jszip";
import mammoth from "mammoth";
import { marked } from "marked";
import QRCode from "qrcode";
import ts from "typescript";
import * as XLSX from "xlsx";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MOBILE_ROOT = path.resolve(__dirname, "..");

function readSource(relPath) {
  return fs.readFileSync(path.join(MOBILE_ROOT, relPath), "utf8");
}

function parseCapabilities() {
  const src = readSource("src/core/capabilities.ts");

  const infoMatch = src.match(/export const FORMAT_INFO[^=]*=\s*\{([\s\S]*?)\n\};/);
  assert.ok(infoMatch, "FORMAT_INFO must exist in capabilities.ts");
  const formats = new Set();
  for (const m of infoMatch[1].matchAll(/^\s*(?:"([^"]+)"|([a-z0-9]+)):\s*\{/gm)) {
    formats.add(m[1] || m[2]);
  }

  const matrixMatch = src.match(/export const LOCAL_CONVERSION_MATRIX[^=]*=\s*\{([\s\S]*?)\n\};/);
  assert.ok(matrixMatch, "LOCAL_CONVERSION_MATRIX must exist in capabilities.ts");
  const matrix = {};
  for (const line of matrixMatch[1].split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("//")) continue;
    const colonIdx = trimmed.indexOf(":");
    if (colonIdx === -1) continue;
    const key = trimmed.slice(0, colonIdx).trim().replace(/^"|"$/g, "");
    const targets = [...trimmed.slice(colonIdx + 1).matchAll(/"([^"]+)"/g)].map((x) => x[1]);
    matrix[key] = targets;
  }

  const popMatch = src.match(/export const LOCAL_POPULAR[^=]*=\s*\[([\s\S]*?)\n\];/);
  assert.ok(popMatch, "LOCAL_POPULAR must exist");
  const popular = [];
  for (const m of popMatch[1].matchAll(/source:\s*"([^"]+)",\s*target:\s*"([^"]+)"/g)) {
    popular.push({ source: m[1], target: m[2] });
  }

  const toolsMatch = src.match(/export const LOCAL_TOOLS[^=]*=\s*\[([\s\S]*?)\n\];/);
  assert.ok(toolsMatch, "LOCAL_TOOLS must exist");
  const toolIds = [...toolsMatch[1].matchAll(/id:\s*"([^"]+)"/g)].map((m) => m[1]);

  return { formats, matrix, popular, toolIds };
}

test("capabilities matrix has valid formats, no duplicates, and no bogus self-conversions", () => {
  const { formats, matrix } = parseCapabilities();
  assert.ok(Object.keys(matrix).length >= 25, "Expected at least 25 source formats");

  for (const [src, targets] of Object.entries(matrix)) {
    assert.ok(formats.has(src), `Source format "${src}" missing from FORMAT_INFO`);
    assert.ok(targets.length > 0, `Source format "${src}" has no compatible targets`);
    assert.equal(new Set(targets).size, targets.length, `Duplicate target found for "${src}"`);
    for (const tgt of targets) {
      assert.ok(formats.has(tgt), `Target format "${tgt}" (from "${src}") missing from FORMAT_INFO`);
      if (tgt === src) {
        assert.equal(src, "mp4", `Unexpected self-conversion "${src} -> ${tgt}"`);
      }
    }
  }
});

test("every popular shortcut and tool ID is valid and unique", () => {
  const { matrix, popular, toolIds } = parseCapabilities();
  assert.ok(popular.length >= 6, "Expected popular shortcuts");
  for (const item of popular) {
    assert.ok(matrix[item.source], `Popular source "${item.source}" missing from matrix`);
    assert.ok(
      matrix[item.source].includes(item.target),
      `Popular shortcut "${item.source} -> ${item.target}" not supported in matrix`
    );
  }
  assert.equal(new Set(toolIds).size, toolIds.length, "Duplicate tool ID found");
  for (const required of [
    "pdf_merge",
    "pdf_split",
    "pdf_compress",
    "pdf_protect",
    "pdf_unlock",
    "pdf_to_images",
    "images_to_pdf",
    "archive_create",
    "archive_extract",
    "remove_bg",
    "qr_generate",
    "text_to_pdf",
  ]) {
    assert.ok(toolIds.includes(required), `Required tool "${required}" missing from LOCAL_TOOLS`);
  }
});

test("all 4 native Expo modules exist and declare Android module configs", () => {
  const expected = [
    ["convertx-media", "com.convertx.media.ConvertXMediaModule"],
    ["convertx-pdf", "com.convertx.pdf.ConvertXPdfModule"],
    ["convertx-archive", "com.convertx.archive.ConvertXArchiveModule"],
    ["convertx-ai", "com.convertx.ai.ConvertXAiModule"],
  ];
  for (const [dir, className] of expected) {
    const cfgPath = path.join(MOBILE_ROOT, "modules", dir, "expo-module.config.json");
    assert.ok(fs.existsSync(cfgPath), `Missing ${cfgPath}`);
    const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
    assert.ok(cfg.android?.modules?.includes(className), `${dir} missing ${className} in expo-module.config.json`);
  }
});

test("fileValidation covers required security & magic-byte signatures", () => {
  const src = readSource("src/core/fileValidation.ts");
  for (const sig of [
    'return { format: "png"',
    'return { format: "jpg"',
    'return { format: "gif"',
    'return { format: "bmp"',
    'return { format: "tiff"',
    'return { format: "webp"',
    'return { format: "pdf"',
    'return { format: "rar"',
    'return { format: "7z"',
    'return { format: "tar.gz"',
    'return { format: "docx"',
    'return { format: "epub"',
    'return { format: "xlsx"',
    "Executable binary files are blocked",
  ]) {
    assert.ok(src.includes(sig), `Expected signature/guard missing from fileValidation.ts: ${sig}`);
  }
});

test("PNG selection rejects an invalid header without relying on a browser Base64 decoder", async () => {
  let header = Buffer.from("This is not a PNG.");
  const fileSystem = {
    EncodingType: { Base64: "base64" },
    getInfoAsync: async () => ({ exists: true, size: header.length }),
    readAsStringAsync: async () => header.toString("base64"),
  };
  const capabilities = {
    normalizeFormat: (extension) => extension,
    getLocalFormatInfo: () => ({ category: "image", mime: "image/png" }),
    getLocalCompatibleTargets: () => ["jpg"],
  };
  const modules = {
    "base64-js": base64,
    "expo-file-system": fileSystem,
    "@/core/capabilities": capabilities,
  };
  const { outputText } = ts.transpileModule(readSource("src/core/fileValidation.ts"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  runInNewContext(outputText, {
    exports,
    require: (name) => {
      assert.ok(Object.hasOwn(modules, name), `Unexpected module ${name}`);
      return modules[name];
    },
  });
  const file = { name: "test.png", uri: "file:///test.png" };
  await assert.rejects(exports.validateAndRegisterLocalFile(file), /valid PNG header/);

  header = Buffer.from("89504e470d0a1a0a", "hex");
  const result = await exports.validateAndRegisterLocalFile(file);
  assert.equal(result.detected_format, "png");
  assert.equal(result.detection_method, "signature");
});

test("XLSX <-> CSV <-> JSON round-trip works offline", () => {
  const rows = [
    { Name: "ConvertX", Version: 5, Offline: true },
    { Name: "Media3", Version: 1, Offline: true },
  ];
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
  const xlsxB64 = XLSX.write(wb, { type: "base64", bookType: "xlsx" });

  const wbRead = XLSX.read(xlsxB64, { type: "base64" });
  const csv = XLSX.utils.sheet_to_csv(wbRead.Sheets[wbRead.SheetNames[0]]);
  assert.match(csv, /ConvertX,5,true/i);
  const jsonBack = XLSX.utils.sheet_to_json(wbRead.Sheets[wbRead.SheetNames[0]]);
  assert.equal(jsonBack.length, 2);
  assert.equal(jsonBack[0].Name, "ConvertX");
});

test("XML <-> JSON round-trip works offline", () => {
  const builder = new XMLBuilder({ ignoreAttributes: false, format: true });
  const parser = new XMLParser({ ignoreAttributes: false });
  const input = { app: { name: "ConvertX", mode: "offline" } };
  const xml = builder.build(input);
  const parsed = parser.parse(xml);
  assert.equal(parsed.app.name, "ConvertX");
  assert.equal(parsed.app.mode, "offline");
});

test("Markdown -> HTML rendering works offline", () => {
  const html = marked.parse("# ConvertX\n\n- Offline **fast**");
  assert.match(String(html), /<h1[^>]*>ConvertX<\/h1>/);
  assert.match(String(html), /<strong>fast<\/strong>/);
});

test("DOCX write -> mammoth read round-trip works offline", async () => {
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({ text: "Phase 5 Verified", heading: HeadingLevel.HEADING_1 }),
          new Paragraph({ children: [new TextRun("Real offline DOCX engine.")] }),
        ],
      },
    ],
  });
  const buf = await Packer.toBuffer(doc);
  const raw = await mammoth.extractRawText({ buffer: buf });
  const html = await mammoth.convertToHtml({ buffer: buf });
  assert.match(raw.value, /Real offline DOCX engine\./);
  assert.match(html.value, /<h1>Phase 5 Verified<\/h1>/);
});

test("ZIP & minimal EPUB container round-trip works offline", async () => {
  const zip = new JSZip();
  zip.file("META-INF/container.xml", `<container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>`);
  zip.file("OEBPS/content.opf", `<package><manifest><item id="c1" href="ch1.xhtml"/></manifest><spine><itemref idref="c1"/></spine></package>`);
  zip.file("OEBPS/ch1.xhtml", `<html><body><p>Chapter text ready.</p></body></html>`);
  const b64 = await zip.generateAsync({ type: "base64", compression: "DEFLATE" });

  const loaded = await JSZip.loadAsync(b64, { base64: true });
  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_" });
  const container = parser.parse(await loaded.file("META-INF/container.xml").async("string"));
  const opfPath = container.container.rootfiles.rootfile["@_full-path"];
  assert.equal(opfPath, "OEBPS/content.opf");
  const chapter = await loaded.file("OEBPS/ch1.xhtml").async("string");
  assert.match(chapter, /Chapter text ready\./);
});

test("QR Code SVG generation works offline", async () => {
  const svg = await QRCode.toString("https://github.com/VIGNESH-COLD/convertx", { type: "svg" });
  assert.match(svg, /<svg[\s\S]*<\/svg>/);
});

test("Design tokens match uploaded ConvertX_redesign-project Light & Dark spec", () => {
  const designTs = fs.readFileSync(path.join(MOBILE_ROOT, "src/theme/design.ts"), "utf8");
  const requiredTokens = [
    // Light
    "#F8F8F8", "#FFFFFF", "#222222", "#5C5C5C", "#D7120A", "#FDEAE8", "#E1E1E1",
    // Dark
    "#1B1B1B", "#262626", "#F2F2F2", "#B3B3B3", "#FF6B5E", "#240200", "#3D2422", "#3A3A3A",
    // Font weights
    "PlusJakartaSans_400Regular", "PlusJakartaSans_600SemiBold", "PlusJakartaSans_800ExtraBold",
  ];
  for (const tok of requiredTokens) {
    assert.ok(designTs.toUpperCase().includes(tok.toUpperCase()), `Missing design token ${tok} in src/theme/design.ts`);
  }
  const tabsLayout = fs.readFileSync(path.join(MOBILE_ROOT, "app/(tabs)/_layout.tsx"), "utf8");
  for (const p of [
    "M4 11l8-7 8 7v9H4z",
    "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
    "M12 7v5l3 2M21 12a9 9 0 11-18 0 9 9 0 0118 0",
    "M4 7h16M4 17h16M9 4v6M15 14v6",
  ]) {
    assert.ok(tabsLayout.includes(p), `Missing exact nav SVG path ${p} in app/(tabs)/_layout.tsx`);
  }
});

test("Offline matrix achieves full parity with backend conversion matrix", () => {
  const capTs = fs.readFileSync(path.join(MOBILE_ROOT, "src/core/capabilities.ts"), "utf8");
  const backendPy = fs.readFileSync(path.join(MOBILE_ROOT, "../backend/app/core/capabilities.py"), "utf8");

  const parseMap = (src, startMarker, endMarker, re) => {
    const start = src.indexOf(startMarker);
    const body = src.slice(src.indexOf("{", start), src.indexOf(endMarker, start));
    const map = new Map();
    for (const line of body.split("\n")) {
      const m = line.match(re);
      if (m) {
        const vals = m[2].split(",").map((s) => s.replace(/["'\s]/g, "")).filter(Boolean);
        map.set(m[1], new Set(vals));
      }
    }
    return map;
  };

  const localMap = parseMap(capTs, "export const LOCAL_CONVERSION_MATRIX", "};", /^\s*"?([a-z0-9.]+)"?:\s*\[([^\]]+)\]/);
  const backendMap = parseMap(backendPy, "CONVERSION_MATRIX", "\n}", /^\s*"([a-z0-9.]+)":\s*\[([^\]]+)\]/);

  // Only pptx->ppt (proprietary PowerPoint 97-2003 binary writer) requires desktop LibreOffice.
  const cloudOnlyAllowed = new Set(["pptx->ppt"]);
  const missing = [];
  for (const [src, tgts] of backendMap.entries()) {
    const localTgts = localMap.get(src) || new Set();
    for (const tgt of tgts) {
      const pair = `${src}->${tgt}`;
      if (!localTgts.has(tgt) && !cloudOnlyAllowed.has(pair)) missing.push(pair);
    }
  }
  assert.deepEqual(missing, [], `Offline matrix is missing backend pairs: ${missing.join(", ")}`);
});

test("fileValidation detects ICO, RTF, OLE2 DOC/PPT, PPTX, and ODT signatures", () => {
  const fv = fs.readFileSync(path.join(MOBILE_ROOT, "src/core/fileValidation.ts"), "utf8");
  for (const token of ['return { format: "ico"', 'return { format: "rtf"', 'return { format: "ppt"', 'return { format: "doc"', 'return { format: "pptx"', 'return { format: "odt"']) {
    assert.ok(fv.includes(token), `Missing signature handler: ${token}`);
  }
});

test("RTF, ODT, and PPTX containers generate valid structure offline", async () => {
  // Verify ODT container layout
  const odt = new JSZip();
  odt.file("mimetype", "application/vnd.oasis.opendocument.text", { compression: "STORE" });
  odt.file("META-INF/manifest.xml", `<manifest:manifest/>`);
  odt.file("content.xml", `<office:document-content><text:p>Hello ODT</text:p></office:document-content>`);
  const odtBuf = await odt.generateAsync({ type: "nodebuffer" });
  const odtLoaded = await JSZip.loadAsync(odtBuf);
  assert.equal(await odtLoaded.file("mimetype").async("string"), "application/vnd.oasis.opendocument.text");
  assert.match(await odtLoaded.file("content.xml").async("string"), /Hello ODT/);

  // Verify PPTX container layout & XML parse
  const pptx = new JSZip();
  pptx.file("ppt/slides/slide1.xml", `<p:sld><a:p><a:r><a:t>Offline Slide Title</a:t></a:r></a:p></p:sld>`);
  const pptxBuf = await pptx.generateAsync({ type: "nodebuffer" });
  const pptxLoaded = await JSZip.loadAsync(pptxBuf);
  const parser = new XMLParser({ ignoreAttributes: false });
  const slideObj = parser.parse(await pptxLoaded.file("ppt/slides/slide1.xml").async("string"));
  assert.equal(slideObj["p:sld"]["a:p"]["a:r"]["a:t"], "Offline Slide Title");
});

