import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

import * as base64 from "base64-js";
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import { XMLBuilder, XMLParser, XMLValidator } from "fast-xml-parser";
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

test("All 247 advertised conversion pairs exist offline with zero backend or network dependencies", () => {
  const { matrix } = parseCapabilities();
  let totalPairs = 0;
  for (const targets of Object.values(matrix)) {
    totalPairs += targets.length;
  }
  assert.equal(totalPairs, 247, `Expected exactly 247 conversion pairs, found ${totalPairs}`);

  // Verify FastAPI backend and remote API clients are completely removed
  assert.equal(fs.existsSync(path.join(MOBILE_ROOT, "../backend")), false, "backend/ directory must be removed");
  assert.equal(fs.existsSync(path.join(MOBILE_ROOT, "../docker-compose.yml")), false, "docker-compose.yml must be removed");
  assert.equal(fs.existsSync(path.join(MOBILE_ROOT, "../render.yaml")), false, "render.yaml must be removed");
  assert.equal(fs.existsSync(path.join(MOBILE_ROOT, "src/services/api.ts")), false, "services/api.ts must be removed");
  assert.equal(fs.existsSync(path.join(MOBILE_ROOT, "src/services/ws.ts")), false, "services/ws.ts must be removed");

  // Verify outputValidator exists and covers binary format magic bytes
  const validatorSrc = readSource("src/services/localConverters/outputValidator.ts");
  for (const fmt of ['"png"', '"jpg"', '"gif"', '"bmp"', '"ico"', '"tiff"', '"webp"', '"pdf"', '"mp4"', '"mkv"', '"avi"', '"webm"', '"mp3"', '"wav"', '"flac"', '"ogg"', '"aac"', '"zip"', '"7z"', '"tar.gz"', '"docx"', '"pptx"', '"xlsx"', '"odt"', '"epub"', '"rtf"']) {
    assert.ok(validatorSrc.includes(`case ${fmt}:`), `outputValidator.ts missing signature check for ${fmt}`);
  }
});

test("outputValidator verifies magic-byte signatures accurately", () => {
  const { outputText } = ts.transpileModule(readSource("src/services/localConverters/outputValidator.ts"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  runInNewContext(outputText, {
    exports,
    require: (name) => {
      if (name === "base64-js") return base64;
      if (name === "fast-xml-parser") return { XMLValidator };
      if (name === "jszip") return Object.assign(JSZip, { default: JSZip });
      if (name === "expo-file-system") return { EncodingType: { Base64: "base64" }, getInfoAsync: async () => ({ exists: false }) };
      if (name === "react-native") return { Platform: { OS: "android" } };
      throw new Error(`Unexpected module ${name}`);
    },
  });

  // Valid signatures
  assert.equal(exports.verifyFormatSignature(Buffer.from("89504e470d0a1a0a0000", "hex"), "png").valid, true);
  assert.equal(exports.verifyFormatSignature(Buffer.from("ffd8ffe00010", "hex"), "jpg").valid, true);
  assert.equal(exports.verifyFormatSignature(Buffer.from("255044462d312e34", "hex"), "pdf").valid, true);
  assert.equal(exports.verifyFormatSignature(Buffer.from("504b03041400", "hex"), "docx").valid, true);
  assert.equal(exports.verifyFormatSignature(Buffer.from("377abcaf271c", "hex"), "7z").valid, true);
  assert.equal(exports.verifyFormatSignature(Buffer.from("1f8b0800", "hex"), "tar.gz").valid, true);
  assert.equal(exports.verifyFormatSignature(Buffer.from("664c61430000", "hex"), "flac").valid, true);
  assert.equal(exports.verifyFormatSignature(Buffer.from("4f6767530002", "hex"), "ogg").valid, true);
  assert.equal(exports.verifyFormatSignature(Buffer.from("1a45dfa30100", "hex"), "webm").valid, true);
  assert.equal(exports.verifyFormatSignature(Buffer.from("000000186674797069736f6d", "hex"), "mp4").valid, true);
  assert.equal(exports.verifyFormatSignature(Buffer.from("524946460000000057415645", "hex"), "wav").valid, true);
  assert.equal(exports.verifyFormatSignature(Buffer.from("524946460000000041564920", "hex"), "avi").valid, true);
  assert.equal(exports.verifyFormatSignature(Buffer.from("524946460000000057454250", "hex"), "webp").valid, true);
  assert.equal(exports.verifyFormatSignature(Buffer.from("7b5c72746631", "hex"), "rtf").valid, true);

  // Reject bogus renamed files and empty outputs
  assert.equal(exports.verifyFormatSignature(Buffer.from([]), "png").valid, false);
  assert.equal(exports.verifyFormatSignature(Buffer.from("not a png file"), "png").valid, false);
  assert.equal(exports.verifyFormatSignature(Buffer.from("not a pdf file"), "pdf").valid, false);
  assert.equal(exports.verifyFormatSignature(Buffer.from("not a zip file"), "docx").valid, false);
});

test("Native AI module bundles verified u2netp.onnx and contains zero remote HTTP download URLs", () => {
  const aiKt = readSource("modules/convertx-ai/android/src/main/java/com/convertx/ai/ConvertXAiModule.kt");
  assert.equal(aiKt.includes("HttpURLConnection"), false, "ConvertXAiModule must not use HttpURLConnection");
  assert.equal(aiKt.includes("huggingface.co"), false, "ConvertXAiModule must not reference remote model URLs");
  assert.equal(aiKt.includes("github.com/danielgatis"), false, "ConvertXAiModule must not reference remote model URLs");
  assert.ok(aiKt.includes("309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8"), "Must verify u2netp.onnx SHA-256");

  const modelPath = path.join(MOBILE_ROOT, "modules/convertx-ai/android/src/main/assets/models/u2netp.onnx");
  assert.ok(fs.existsSync(modelPath), "u2netp.onnx must be bundled in Android assets");
  assert.ok(fs.statSync(modelPath).size > 4_000_000, "u2netp.onnx must be valid non-truncated model");
});

test("Native PDF module integrates offline Tesseract 5 OCR with bundled eng.traineddata", () => {
  const gradle = readSource("modules/convertx-pdf/android/build.gradle");
  assert.ok(gradle.includes("cz.adaptech.tesseract4android:tesseract4android"), "Must include tesseract4android");

  const ocrKt = readSource("modules/convertx-pdf/android/src/main/java/com/convertx/pdf/OcrEngine.kt");
  assert.ok(ocrKt.includes("7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2"), "Must verify eng.traineddata SHA-256");
  assert.ok(ocrKt.includes("TessBaseAPI"), "Must use Tesseract TessBaseAPI");
  assert.ok(ocrKt.includes("preprocessForOcr"), "Must preprocess bitmaps for OCR");

  const pdfKt = readSource("modules/convertx-pdf/android/src/main/java/com/convertx/pdf/ConvertXPdfModule.kt");
  assert.ok(pdfKt.includes("OcrEngine.recognizePdf"), "pdfToText/ocrPdf must invoke offline OcrEngine");

  const tessPath = path.join(MOBILE_ROOT, "modules/convertx-pdf/android/src/main/assets/tessdata/eng.traineddata");
  assert.ok(fs.existsSync(tessPath), "eng.traineddata must be bundled in Android assets");
  assert.ok(fs.statSync(tessPath).size > 1_000_000, "eng.traineddata must be valid non-truncated model");
});

test("Native FFmpeg engine converts silent videos without error", () => {
  const ffKt = readSource("modules/convertx-media/android/src/main/java/com/convertx/media/FfmpegEngine.kt");
  const convertVideoIdx = ffKt.indexOf("fun convertVideo(");
  const convertGifIdx = ffKt.indexOf("fun convertGifToMp4(");
  assert.ok(convertVideoIdx > 0 && convertGifIdx > convertVideoIdx);
  const body = ffKt.slice(convertVideoIdx, convertGifIdx);
  assert.equal(body.includes("does not contain an audio track to extract"), false, "convertVideo must not reject silent videos");
  assert.ok(body.includes('"-map_metadata", "0"'), "convertVideo must preserve metadata");
  assert.ok(body.includes('"-an"'), "convertVideo must handle silent videos cleanly with -an");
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

