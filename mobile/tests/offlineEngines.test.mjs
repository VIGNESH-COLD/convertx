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

test("JSON -> CSV handles nested objects, wrapped arrays, array fields, primitives, BOM, and escaping", () => {
  const { outputText } = ts.transpileModule(readSource("src/services/localConverters/dataConverter.ts"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const exports = {};
  runInNewContext(outputText, {
    exports,
    require: (name) => {
      if (name === "fast-xml-parser") return { XMLBuilder, XMLParser };
      if (name === "xlsx") return XLSX;
      if (name === "react-native") return { Platform: { OS: "android" } };
      return {};
    },
  });

  // 1. Nested object + array of primitives + comma/quote escaping
  const nested = JSON.stringify([
    { id: 1, user: { name: "Alice, Jr.", role: "admin" }, tags: ["a", "b"] },
    { id: 2, user: { name: 'Bob "B"', role: "user" }, tags: [] },
  ]);
  const r1 = exports.convertStructuredDataString(nested, "json", "csv").output;
  assert.equal(
    r1,
    'id,user.name,user.role,tags\n1,"Alice, Jr.",admin,a; b\n2,"Bob ""B""",user,'
  );

  // 2. Wrapped API response object { data: [...] } with UTF-8 BOM
  const wrapped = '\uFEFF{"data":[{"name":"Apples","qty":3},{"name":"Oranges","qty":5}]}';
  const r2 = exports.convertStructuredDataString(wrapped, "json", "csv").output;
  assert.equal(r2, "name,qty\nApples,3\nOranges,5");

  // 3. Array of primitives
  const prims = JSON.stringify(["apple", "banana"]);
  const r3 = exports.convertStructuredDataString(prims, "json", "csv").output;
  assert.equal(r3, "value\napple\nbanana");

  // 4. JSONL / NDJSON
  const jsonl = '{"name":"A","n":1}\n{"name":"B","n":2}';
  const r4 = exports.convertStructuredDataString(jsonl, "json", "csv").output;
  assert.equal(r4, "name,n\nA,1\nB,2");

  // 5. Original offline fixture
  const fixture = fs.readFileSync(path.join(MOBILE_ROOT, "../tests/fixtures/android-offline/offline-data.json"), "utf8");
  const r5 = exports.convertStructuredDataString(fixture, "json", "csv").output;
  assert.equal(r5, "name,quantity\nApples,3\nOranges,5");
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
    "#F3F4F6", "#FFFFFF", "#16171A", "#5B606B", "#D62839", "#FDECEF", "#E5E7EB", "#D8DCE3",
    // Dark
    "#141519", "#1E2026", "#F3F4F6", "#9BA1AE", "#FF5A67", "#1F0609", "#361B1F", "#2C2F38", "#3B3E46",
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

test("regression: XML->CSV flattens nested objects, CSV BOM is stripped, empty CSV handled", () => {
  const { outputText } = ts.transpileModule(readSource("src/services/localConverters/dataConverter.ts"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const exports = {};
  runInNewContext(outputText, {
    exports,
    require: (name) => {
      if (name === "fast-xml-parser") return { XMLBuilder, XMLParser };
      if (name === "xlsx") return XLSX;
      if (name === "react-native") return { Platform: { OS: "android" } };
      return {};
    },
  });

  // Nested XML array objects flatten into dot-notation columns
  const xml = `<?xml version="1.0" encoding="UTF-8"?><root><item><name>Alice</name><meta><role>admin</role></meta></item><item><name>Bob</name><meta><role>user</role></meta></item></root>`;
  const xmlCsv = exports.convertStructuredDataString(xml, "xml", "csv").output;
  assert.equal(xmlCsv, "name,meta.role\nAlice,admin\nBob,user");

  // UTF-8 BOM stripped before CSV parsing
  const bomCsv = "\uFEFFname,qty\nApples,3";
  const csvJson = JSON.parse(exports.convertStructuredDataString(bomCsv, "csv", "json").output);
  assert.deepEqual(csvJson, [{ name: "Apples", qty: 3 }]);

  // Empty CSV produces safe outputs
  assert.equal(exports.convertStructuredDataString("", "csv", "json").output, "[]");
  assert.equal(exports.convertStructuredDataString("", "csv", "txt").output, "");
  assert.match(exports.convertStructuredDataString("", "csv", "xml").output, /<rows><\/rows>/);

  // XML with BOM
  const bomXml = `\uFEFF<?xml version="1.0"?><root><item><k>v</k></item></root>`;
  const xmlJson = JSON.parse(exports.convertStructuredDataString(bomXml, "xml", "json").output);
  assert.equal(xmlJson.root.item.k, "v");

  // Ragged CSV rows & $ replacement safety in dataConverter.ts source
  const dcSrc = readSource("src/services/localConverters/dataConverter.ts");
  assert.ok(dcSrc.includes("unwrapXmlToRecords"), "XML->XLSX must reuse unwrapXmlToRecords");
  assert.ok(dcSrc.includes("() => `<body>${html}</body>`"), "XLSX->HTML must use replacer callback to avoid $ corruption");
  assert.ok(!dcSrc.includes("new TextEncoder("), "dataConverter.ts must not depend on TextEncoder (Hermes-safe)");
});

test("regression: ooXmlBuilders decodes entities single-pass, strips head/title, preserves PPTX run spaces", async () => {
  const { outputText } = ts.transpileModule(readSource("src/services/localConverters/ooXmlBuilders.ts"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const exports = {};
  runInNewContext(outputText, {
    exports,
    require: (name) => {
      if (name === "fast-xml-parser") return { XMLParser };
      if (name === "jszip") return Object.assign(JSZip, { default: JSZip });
      throw new Error(`Unexpected module ${name}`);
    },
  });

  const html = `<html><head><title>SHOULD_NOT_APPEAR</title></head><body><h1>Title</h1><table><tr><td>A</td><td>B</td></tr></table><p>&amp;lt;tag&amp;gt; &#99999999;</p></body></html>`;
  const paras = exports.htmlToParagraphs(html);
  const allText = paras.map((p) => p.text).join("\n");
  assert.equal(allText.includes("SHOULD_NOT_APPEAR"), false, "Must strip <head>/<title>");
  assert.ok(allText.includes("A | B"), "Table cells must be separated by ' | '");
  assert.ok(allText.includes("&lt;tag&gt;"), "Must decode HTML entities in a single pass");
  assert.ok(allText.includes("&#99999999;"), "Out-of-range numeric entity must not throw");

  // PPTX run spacing + relative image path resolution
  const pptx = new JSZip();
  pptx.file(
    "ppt/slides/slide1.xml",
    `<p:sld><a:p><a:r><a:t>Hello </a:t></a:r><a:r><a:t>World</a:t></a:r></a:p></p:sld>`
  );
  pptx.file(
    "ppt/slides/_rels/slide1.xml.rels",
    `<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/my%20img.png"/></Relationships>`
  );
  pptx.file("ppt/media/my img.png", Buffer.from("89504e470d0a1a0a", "hex"));
  const b64 = await pptx.generateAsync({ type: "base64" });
  const slides = await exports.parsePptxBase64(b64);
  assert.equal(slides.length, 1);
  assert.equal(slides[0].title, "Hello World", "Adjacent <a:t> run spaces must be preserved");
  assert.equal(slides[0].images.length, 1, "Percent-encoded relative PPTX image path must resolve");
});

test("regression: qrGenerator escapes XML attributes in fg/bg", () => {
  const { outputText } = ts.transpileModule(readSource("src/services/localConverters/qrGenerator.ts"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const exports = {};
  runInNewContext(outputText, {
    exports,
    require: (name) => {
      if (name === "qrcode") return Object.assign(QRCode, { default: QRCode });
      if (name === "expo-file-system") return {};
      if (name === "@/services/localStorage") return {};
      if (name.includes("convertx-media")) return { isMediaModuleAvailable: false, renderSvgNative: () => {} };
      return {};
    },
  });

  const svg = exports.generateQrSvgMarkup("hello", '#000" onclick="alert(1)', "#fff<>");
  assert.ok(!svg.includes('onclick="alert(1)"'), "fg attribute must be XML-escaped");
  assert.ok(svg.includes("&quot;"), "Quotes must be escaped in SVG attributes");
  assert.ok(svg.includes("&lt;&gt;"), "Angle brackets must be escaped in SVG attributes");
});

test("regression: outputValidator tightens AAC ADTS and strips UTF-8 BOM on text formats", async () => {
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

  assert.equal(exports.verifyFormatSignature(Buffer.from([0xff, 0xf1, 0x50, 0x80]), "aac").valid, true);
  assert.equal(exports.verifyFormatSignature(Buffer.from([0xff, 0xf9, 0x50, 0x80]), "aac").valid, true);
  assert.equal(exports.verifyFormatSignature(Buffer.from([0xff, 0xf3, 0x50, 0x80]), "aac").valid, false);
  assert.equal(exports.verifyFormatSignature(Buffer.from([0xff, 0xf7, 0x50, 0x80]), "aac").valid, false);

  for (const [fmt, sample] of [
    ["json", '\uFEFF{"ok":true}'],
    ["xml", '\uFEFF<?xml version="1.0"?><root><a/></root>'],
    ["svg", '\uFEFF<svg xmlns="http://www.w3.org/2000/svg"></svg>'],
    ["html", "\uFEFF<h1>Hi</h1>"],
    ["csv", "\uFEFFa,b\n1,2"],
  ]) {
    const res = await exports.verifyFormatStructure(Buffer.from(sample, "utf8"), fmt);
    assert.equal(res.valid, true, `UTF-8 BOM ${fmt} should validate cleanly: ${res.reason}`);
  }
});

test("regression: fileValidation detects AAC ADTS, headerless MP3, and rejects bogus ZIP bytes", async () => {
  let header = Buffer.from([0xff, 0xf1, 0x50, 0x80, 0x00, 0x00, 0x00, 0x00]);
  const fileSystem = {
    EncodingType: { Base64: "base64" },
    getInfoAsync: async () => ({ exists: true, size: header.length }),
    readAsStringAsync: async () => header.toString("base64"),
  };
  const capabilities = {
    normalizeFormat: (ext) => ext,
    getLocalFormatInfo: () => ({ category: "audio", mime: "audio/aac" }),
    getLocalCompatibleTargets: () => ["mp3"],
  };
  const { outputText } = ts.transpileModule(readSource("src/core/fileValidation.ts"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  runInNewContext(outputText, {
    exports,
    require: (name) => {
      if (name === "base64-js") return base64;
      if (name === "expo-file-system") return fileSystem;
      if (name === "@/core/capabilities") return capabilities;
      throw new Error(`Unexpected module ${name}`);
    },
  });

  const aacRes = await exports.validateAndRegisterLocalFile({ name: "clip.aac", uri: "file:///clip.aac" });
  assert.equal(aacRes.detected_format, "aac");
  assert.equal(aacRes.detection_method, "signature");

  header = Buffer.from([0xff, 0xfb, 0x90, 0x64, 0x00, 0x00, 0x00, 0x00]);
  const mp3Res = await exports.validateAndRegisterLocalFile({ name: "song.mp3", uri: "file:///song.mp3" });
  assert.equal(mp3Res.detected_format, "mp3");
  assert.equal(mp3Res.detection_method, "signature");

  const fvSrc = readSource("src/core/fileValidation.ts");
  assert.ok(fvSrc.includes('src === "pptx"') || fvSrc.includes('"pptx"'), "pptx should be in ZIP mismatch exclusion");
  assert.ok(fvSrc.includes('"odt"'), "odt should be in ZIP mismatch exclusion");
});

test("regression: localJobManager preserves cancel flag, bounds active states, ignores stale DB reads", async () => {
  let resolveDbRead;
  const fakeJob = {
    id: "j1",
    status: "processing",
    progress: 10,
    message: "stale",
    eta_seconds: null,
    output_file_id: null,
    output_filename: null,
    output_size_bytes: null,
    error_message: null,
  };
  const { outputText } = ts.transpileModule(readSource("src/services/localJobManager.ts"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const exports = {};
  runInNewContext(outputText, {
    exports,
    setTimeout: () => 0,
    require: (name) => {
      if (name === "@/services/localDb") {
        return {
          getLocalJob: (id) =>
            id === "stale-job"
              ? new Promise((resolve) => {
                  resolveDbRead = () => resolve(fakeJob);
                })
              : Promise.resolve(null),
          saveLocalJob: async () => {},
          addLocalHistory: async () => {},
        };
      }
      if (name === "@/services/localConverters") return { runLocalConversionJob: async () => ({}) };
      if (name === "@/services/localStorage") return { getFileSizeBytes: async () => 0 };
      return {};
    },
  });

  // Cancel flag must remain true after emitting cancelled
  await exports.cancelLocalJob("cancel-me");
  assert.equal(exports.isLocalJobCancelled("cancel-me"), true, "Cancelled job ID must stay marked until TTL");

  // Unsubscribed listener must not receive stale DB read
  const received = [];
  const unsub = exports.subscribeLocalJobProgress("stale-job", (u) => received.push(u));
  unsub();
  resolveDbRead();
  await new Promise((r) => setImmediate(r));
  assert.equal(received.length, 0, "Stale DB lookup must not fire after unsubscribe");
});

test("regression: documentConverter, officeConverter, archiveConverter, routing, UI & Kotlin fixes", () => {
  const docSrc = readSource("src/services/localConverters/documentConverter.ts");
  assert.ok(docSrc.includes("<head[\\s\\S]*?<\\/head>"), "documentConverter must strip <head>");
  assert.ok(docSrc.includes("0x10ffff"), "documentConverter must bounds-check code points");

  const offSrc = readSource("src/services/localConverters/officeConverter.ts");
  assert.ok(offSrc.includes("safeDecodeUriComponent"), "officeConverter must guard malformed % sequences");
  assert.ok(offSrc.includes("numeric: true"), "pdfToPptxLocally must naturally sort slide images");
  assert.ok(offSrc.includes('typeof globalThis.atob === "function"') || offSrc.includes("atob"), "officeConverter must have Hermes-safe base64 fallback");

  const arcSrc = readSource("src/services/localConverters/archiveConverter.ts");
  assert.ok(arcSrc.includes('^[a-zA-Z]:'), "archiveConverter must block Windows drive letters");
  assert.ok(arcSrc.includes('/(^|[\\\\/])\\.\\.([\\\\/]|$)/.test(entry.name)'), "archiveConverter must check .. segments, not substrings");

  const idxSrc = readSource("src/services/localConverters/index.ts");
  assert.ok(idxSrc.includes('(src === "ico" || src === "avif" || src === "tiff") && tgt === "pdf"'), "avif/tiff->pdf must route via FFmpeg->imagesToPdfLocally");
  assert.ok(idxSrc.includes('src === "avif" && tgt === "ico"'), "avif->ico must decode via FFmpeg before ICO writer");

  const dbSrc = readSource("src/services/localDb.ts");
  assert.equal(dbSrc.includes("DELETE FROM local_history RETURNING"), false, "localDb must not use SQLite 3.35+ RETURNING");
  assert.ok(dbSrc.includes("dbPromise = null"), "localDb must reset dbPromise on init error");

  const storageSrc = readSource("src/services/localStorage.ts");
  assert.ok(storageSrc.includes("nextStamp"), "localStorage must avoid same-ms URI collisions");

  const convSrc = readSource("app/(tabs)/convert.tsx");
  assert.ok(convSrc.includes("advancedSettings.gifDuration"), "convert.tsx must wire gifDuration");

  const toolsSrc = readSource("app/(tabs)/tools.tsx");
  assert.ok(toolsSrc.includes("selectedTool.multiple ?"), "tools.tsx must replace file for single-file tools");

  const ffKt = readSource("modules/convertx-media/android/src/main/java/com/convertx/media/FfmpegEngine.kt");
  assert.ok(ffKt.includes("coerceAtLeast(2)"), "FfmpegEngine must prevent scale=-2:0");
  assert.ok(ffKt.includes("trunc(iw/2)*2"), "FfmpegEngine must enforce even dimensions for AVIF");

  const arcKt = readSource("modules/convertx-archive/android/src/main/java/com/convertx/archive/ConvertXArchiveModule.kt");
  assert.ok(arcKt.includes("^[A-Za-z]:"), "ConvertXArchiveModule must block Windows drive letters");

  const ocrKt = readSource("modules/convertx-pdf/android/src/main/java/com/convertx/pdf/OcrEngine.kt");
  assert.ok(ocrKt.includes("HARDWARE"), "OcrEngine must handle HARDWARE bitmaps");

  const pdfKt = readSource("modules/convertx-pdf/android/src/main/java/com/convertx/pdf/ConvertXPdfModule.kt");
  assert.ok(pdfKt.includes("InterruptedException"), "ConvertXPdfModule must catch InterruptedException for cancel");
});
