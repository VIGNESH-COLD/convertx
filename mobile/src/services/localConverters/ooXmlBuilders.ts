import { XMLParser } from "fast-xml-parser";
import JSZip from "jszip";

export interface StructuredParagraph {
  text: string;
  heading?: number; // 1, 2, 3
  bullet?: boolean;
  bold?: boolean;
}

export interface ParsedSlide {
  index: number;
  title: string;
  paragraphs: string[];
  images: Array<{ mime: string; base64: string }>;
}

export interface ImageSlideInput {
  base64: string;
  ext: "png" | "jpg";
  widthPx?: number;
  heightPx?: number;
}

export function escapeXml(s: string): string {
  return String(s).replace(/[&<>"']/g, (c) => {
    switch (c) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      case "'":
        return "&apos;";
      default:
        return c;
    }
  });
}

function escapeHtml(s: string): string {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] || c));
}

function decodeHtmlEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|nbsp|amp|lt|gt|quot|apos);/gi, (match, entity: string) => {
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
  });
}

/**
 * Parses HTML (e.g. from mammoth/marked/EPUB) into clean structured paragraphs.
 */
export function htmlToParagraphs(html: string): StructuredParagraph[] {
  const cleaned = html
    .replace(/<head[\s\S]*?<\/head>/gi, "")
    .replace(/<title[\s\S]*?<\/title>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n");

  const blocks: StructuredParagraph[] = [];
  const blockRegex = /<(h[1-6]|p|li|tr|blockquote|pre)[^>]*>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;
  let foundAny = false;

  while ((match = blockRegex.exec(cleaned)) !== null) {
    foundAny = true;
    const tag = match[1].toLowerCase();
    const inner = match[2];
    const hasBold = /<(strong|b)\b/i.test(inner);
    const cellNormalized =
      tag === "tr" ? inner.replace(/<\/(td|th)\s*>\s*<(td|th)[^>]*>/gi, " | ") : inner;
    const text = decodeHtmlEntities(cellNormalized.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
    if (!text) continue;
    if (tag.startsWith("h")) {
      const level = Math.min(3, Math.max(1, Number(tag[1]) || 1));
      blocks.push({ text, heading: level, bold: true });
    } else if (tag === "li") {
      blocks.push({ text, bullet: true, bold: hasBold });
    } else {
      blocks.push({ text, bold: hasBold });
    }
  }

  if (!foundAny) {
    const plain = decodeHtmlEntities(cleaned.replace(/<[^>]+>/g, "")).trim();
    return textToParagraphs(plain, false);
  }
  return blocks.length ? blocks : [{ text: "" }];
}

export function textToParagraphs(raw: string, isMarkdown = false): StructuredParagraph[] {
  const lines = String(raw || "").split(/\r?\n/);
  const out: StructuredParagraph[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      out.push({ text: "" });
      continue;
    }
    if (isMarkdown) {
      if (trimmed.startsWith("### ")) {
        out.push({ text: trimmed.slice(4), heading: 3, bold: true });
        continue;
      }
      if (trimmed.startsWith("## ")) {
        out.push({ text: trimmed.slice(3), heading: 2, bold: true });
        continue;
      }
      if (trimmed.startsWith("# ")) {
        out.push({ text: trimmed.slice(2), heading: 1, bold: true });
        continue;
      }
      if (/^[-*+]\s+/.test(trimmed)) {
        out.push({ text: trimmed.replace(/^[-*+]\s+/, ""), bullet: true });
        continue;
      }
    }
    out.push({ text: line });
  }
  return out.length ? out : [{ text: "" }];
}

function escapeRtfText(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (text[i] === "\\") out += "\\\\";
    else if (text[i] === "{") out += "\\{";
    else if (text[i] === "}") out += "\\}";
    else if (text[i] === "\n") out += "\\line ";
    else if (text[i] === "\t") out += "\\tab ";
    else if (code >= 0x20 && code <= 0x7e) out += text[i];
    else if (code > 0x7e) {
      const signed = code > 32767 ? code - 65536 : code;
      out += `\\u${signed}?`;
    }
  }
  return out;
}

/**
 * Generates a valid RTF 1.5 document readable by Microsoft Word, LibreOffice, Google Docs, and macOS TextEdit.
 */
export function buildRtfDocument(paragraphs: StructuredParagraph[]): string {
  const parts: string[] = [
    "{\\rtf1\\ansi\\ansicpg1252\\deff0{\\fonttbl{\\f0\\fswiss\\fcharset0 Calibri;}{\\f1\\fswiss\\fcharset0 Arial;}}\\viewkind4\\uc1\\pard\\f0\\fs22",
  ];
  for (const p of paragraphs) {
    if (!p.text.trim()) {
      parts.push("\\par");
      continue;
    }
    if (p.heading === 1) {
      parts.push(`\\pard\\sb240\\sa120\\b\\fs36 ${escapeRtfText(p.text)}\\b0\\fs22\\par`);
    } else if (p.heading === 2) {
      parts.push(`\\pard\\sb200\\sa100\\b\\fs28 ${escapeRtfText(p.text)}\\b0\\fs22\\par`);
    } else if (p.heading === 3) {
      parts.push(`\\pard\\sb160\\sa80\\b\\fs24 ${escapeRtfText(p.text)}\\b0\\fs22\\par`);
    } else if (p.bullet) {
      parts.push(`\\pard\\li360\\sa80 \\u8226?  ${escapeRtfText(p.text)}\\par`);
    } else if (p.bold) {
      parts.push(`\\pard\\sa100\\b ${escapeRtfText(p.text)}\\b0\\par`);
    } else {
      parts.push(`\\pard\\sa100 ${escapeRtfText(p.text)}\\par`);
    }
  }
  parts.push("}");
  return parts.join("\n");
}

/**
 * Generates a valid OpenDocument Text (.odt) archive as base64.
 */
export async function buildOdtBase64(title: string, paragraphs: StructuredParagraph[]): Promise<string> {
  const zip = new JSZip();
  // ODF spec: mimetype must be stored uncompressed
  zip.file("mimetype", "application/vnd.oasis.opendocument.text", { compression: "STORE" });

  zip.file(
    "META-INF/manifest.xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">
  <manifest:file-entry manifest:full-path="/" manifest:version="1.2" manifest:media-type="application/vnd.oasis.opendocument.text"/>
  <manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>
  <manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>
  <manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>
</manifest:manifest>`
  );

  zip.file(
    "meta.xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/" office:version="1.2">
  <office:meta><dc:title>${escapeXml(title)}</dc:title></office:meta>
</office:document-meta>`
  );

  zip.file(
    "styles.xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<office:document-styles xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" office:version="1.2">
  <office:styles>
    <style:default-style style:family="paragraph">
      <style:text-properties fo:font-size="11pt" fo:color="#14201B"/>
    </style:default-style>
    <style:style style:name="Heading1" style:family="paragraph">
      <style:paragraph-properties fo:margin-top="0.25cm" fo:margin-bottom="0.15cm"/>
      <style:text-properties fo:font-size="18pt" fo:font-weight="bold"/>
    </style:style>
    <style:style style:name="Heading2" style:family="paragraph">
      <style:paragraph-properties fo:margin-top="0.2cm" fo:margin-bottom="0.1cm"/>
      <style:text-properties fo:font-size="14pt" fo:font-weight="bold"/>
    </style:style>
    <style:style style:name="Heading3" style:family="paragraph">
      <style:text-properties fo:font-size="12pt" fo:font-weight="bold"/>
    </style:style>
  </office:styles>
</office:document-styles>`
  );

  const bodyNodes: string[] = [];
  for (const p of paragraphs) {
    if (!p.text.trim()) {
      bodyNodes.push(`<text:p/>`);
    } else if (p.heading) {
      bodyNodes.push(`<text:h text:outline-level="${p.heading}" text:style-name="Heading${p.heading}">${escapeXml(p.text)}</text:h>`);
    } else if (p.bullet) {
      bodyNodes.push(`<text:list><text:list-item><text:p>${escapeXml(p.text)}</text:p></text:list-item></text:list>`);
    } else {
      bodyNodes.push(`<text:p>${escapeXml(p.text)}</text:p>`);
    }
  }

  zip.file(
    "content.xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" office:version="1.2">
  <office:body>
    <office:text>
      ${bodyNodes.join("\n      ")}
    </office:text>
  </office:body>
</office:document-content>`
  );

  return zip.generateAsync({ type: "base64", compression: "DEFLATE" });
}

/**
 * Builds a valid OOXML .pptx presentation where each image (e.g. rendered PDF page) fills one slide.
 */
export async function buildPptxFromImagesBase64(slides: ImageSlideInput[], title = "ConvertX Presentation"): Promise<string> {
  if (!slides.length) {
    throw new Error("No slides to package into PPTX.");
  }
  const zip = new JSZip();
  // Standard 16:9 slide size in EMUs (10" x 5.625") or 4:3 (9144000 x 6858000)
  const slideW = 9144000;
  const slideH = 6858000;

  const hasPng = slides.some((s) => s.ext === "png");
  const hasJpg = slides.some((s) => s.ext === "jpg");

  const slideOverrides = slides
    .map(
      (_, i) =>
        `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`
    )
    .join("\n  ");

  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${hasPng ? '<Default Extension="png" ContentType="image/png"/>' : ""}
  ${hasJpg ? '<Default Extension="jpeg" ContentType="image/jpeg"/>' : ""}
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  <Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
  ${slideOverrides}
</Types>`
  );

  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
</Relationships>`
  );

  zip.file(
    "docProps/core.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <dc:title>${escapeXml(title)}</dc:title>
  <dc:creator>ConvertX</dc:creator>
</cp:coreProperties>`
  );

  const sldIds = slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join("\n    ");
  const sldRels = slides
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`
    )
    .join("\n  ");

  zip.file(
    "ppt/presentation.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
  <p:sldIdLst>
    ${sldIds}
  </p:sldIdLst>
  <p:sldSz cx="${slideW}" cy="${slideH}" type="screen4x3"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`
  );

  zip.file(
    "ppt/_rels/presentation.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>
  ${sldRels}
  <Relationship Id="rId${slides.length + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>
</Relationships>`
  );

  zip.file(
    "ppt/slideMasters/slideMaster1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
</p:sldMaster>`
  );

  zip.file(
    "ppt/slideMasters/_rels/slideMaster1.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`
  );

  zip.file(
    "ppt/slideLayouts/slideLayout1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1">
  <p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
</p:sldLayout>`
  );

  zip.file(
    "ppt/slideLayouts/_rels/slideLayout1.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`
  );

  zip.file(
    "ppt/theme/theme1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="ConvertX">
  <a:themeElements>
    <a:clrScheme name="ConvertX">
      <a:dk1><a:srgbClr val="14201B"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>
      <a:dk2><a:srgbClr val="0E3B2C"/></a:dk2><a:lt2><a:srgbClr val="F3F6F4"/></a:lt2>
      <a:accent1><a:srgbClr val="0F6B4A"/></a:accent1><a:accent2><a:srgbClr val="0E3B2C"/></a:accent2>
      <a:accent3><a:srgbClr val="55605B"/></a:accent3><a:accent4><a:srgbClr val="DFE6E2"/></a:accent4>
      <a:accent5><a:srgbClr val="E5F1EB"/></a:accent5><a:accent6><a:srgbClr val="A8321F"/></a:accent6>
      <a:hlink><a:srgbClr val="0F6B4A"/></a:hlink><a:folHlink><a:srgbClr val="0E3B2C"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="ConvertX">
      <a:majorFont><a:latin typeface="Calibri"/></a:majorFont>
      <a:minorFont><a:latin typeface="Calibri"/></a:minorFont>
    </a:fontScheme>
    <a:fmtScheme name="ConvertX"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme>
  </a:themeElements>
</a:theme>`
  );

  for (let i = 0; i < slides.length; i++) {
    const s = slides[i];
    const mediaExt = s.ext === "jpg" ? "jpeg" : "png";
    const mediaName = `image${i + 1}.${mediaExt}`;
    zip.file(`ppt/media/${mediaName}`, s.base64, { base64: true });

    zip.file(
      `ppt/slides/slide${i + 1}.xml`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr/>
      <p:pic>
        <p:nvPicPr><p:cNvPr id="2" name="${mediaName}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>
        <p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>
        <p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${slideW}" cy="${slideH}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
      </p:pic>
    </p:spTree>
  </p:cSld>
</p:sld>`
    );

    zip.file(
      `ppt/slides/_rels/slide${i + 1}.xml.rels`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${mediaName}"/>
</Relationships>`
    );
  }

  return zip.generateAsync({ type: "base64", compression: "DEFLATE" });
}

/**
 * Builds an editable text-based OOXML .pptx presentation (used for PPT -> PPTX).
 */
export async function buildPptxFromTextSlidesBase64(slides: ParsedSlide[], title = "ConvertX Presentation"): Promise<string> {
  const safeSlides = slides.length ? slides : [{ index: 1, title, paragraphs: [""], images: [] }];
  const zip = new JSZip();
  const slideW = 9144000;
  const slideH = 5143500;

  const slideOverrides = safeSlides
    .map(
      (_, i) =>
        `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`
    )
    .join("\n  ");

  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  ${slideOverrides}
</Types>`
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`
  );
  zip.file(
    "ppt/presentation.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
  <p:sldIdLst>${safeSlides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join("")}</p:sldIdLst>
  <p:sldSz cx="${slideW}" cy="${slideH}" type="screen16x9"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`
  );
  zip.file(
    "ppt/_rels/presentation.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>
  ${safeSlides.map((_, i) => `<Relationship Id="rId${i + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`).join("")}
</Relationships>`
  );
  zip.file(
    "ppt/slideMasters/slideMaster1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
</p:sldMaster>`
  );
  zip.file(
    "ppt/slideMasters/_rels/slideMaster1.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
</Relationships>`
  );
  zip.file(
    "ppt/slideLayouts/slideLayout1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank">
  <p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
</p:sldLayout>`
  );
  zip.file(
    "ppt/slideLayouts/_rels/slideLayout1.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`
  );

  for (let i = 0; i < safeSlides.length; i++) {
    const s = safeSlides[i];
    const bodyXml = (s.paragraphs.length ? s.paragraphs : [""])
      .map((line) => `<a:p><a:r><a:rPr lang="en-US" sz="1800"/><a:t>${escapeXml(line)}</a:t></a:r></a:p>`)
      .join("");
    zip.file(
      `ppt/slides/slide${i + 1}.xml`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree>
    <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
    <p:grpSpPr/>
    <p:sp>
      <p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
      <p:spPr><a:xfrm><a:off x="457200" y="342900"/><a:ext cx="8229600" cy="800000"/></a:xfrm></p:spPr>
      <p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="2800" b="1"/><a:t>${escapeXml(s.title || `Slide ${i + 1}`)}</a:t></a:r></a:p></p:txBody>
    </p:sp>
    <p:sp>
      <p:nvSpPr><p:cNvPr id="3" name="Content"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
      <p:spPr><a:xfrm><a:off x="457200" y="1300000"/><a:ext cx="8229600" cy="3400000"/></a:xfrm></p:spPr>
      <p:txBody><a:bodyPr/><a:lstStyle/>${bodyXml}</p:txBody>
    </p:sp>
  </p:spTree></p:cSld>
</p:sld>`
    );
    zip.file(
      `ppt/slides/_rels/slide${i + 1}.xml.rels`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
</Relationships>`
    );
  }

  return zip.generateAsync({ type: "base64", compression: "DEFLATE" });
}

function collectTextParagraphs(node: unknown, out: string[]): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) collectTextParagraphs(item, out);
    return;
  }
  const rec = node as Record<string, unknown>;
  if ("a:p" in rec) {
    const rawPs = Array.isArray(rec["a:p"]) ? rec["a:p"] : [rec["a:p"]];
    for (const p of rawPs) {
      const runs: string[] = [];
      collectAtText(p, runs);
      const joined = runs.join("").trim();
      if (joined) out.push(joined);
    }
    return;
  }
  for (const val of Object.values(rec)) {
    collectTextParagraphs(val, out);
  }
}

function collectAtText(node: unknown, out: string[]): void {
  if (typeof node === "string" || typeof node === "number") return;
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) collectAtText(item, out);
    return;
  }
  const rec = node as Record<string, unknown>;
  if ("a:t" in rec) {
    const t = rec["a:t"];
    if (typeof t === "string" || typeof t === "number") out.push(String(t));
    else if (t && typeof t === "object" && "#text" in (t as Record<string, unknown>)) {
      out.push(String((t as Record<string, unknown>)["#text"]));
    }
  }
  for (const [k, v] of Object.entries(rec)) {
    if (k !== "a:t") collectAtText(v, out);
  }
}

function resolvePptxTarget(baseDir: string, rawTarget: string): string {
  let decoded = rawTarget;
  try {
    decoded = decodeURIComponent(rawTarget);
  } catch {
    decoded = rawTarget;
  }
  const combined = decoded.startsWith("/") ? decoded.slice(1) : `${baseDir}/${decoded}`;
  const parts: string[] = [];
  for (const part of combined.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return parts.join("/");
}

/**
 * Parses a real OOXML .pptx archive into ordered slides with text paragraphs and embedded images.
 */
export async function parsePptxBase64(b64: string): Promise<ParsedSlide[]> {
  const zip = await JSZip.loadAsync(b64, { base64: true });
  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", trimValues: false });

  const slideFiles = Object.keys(zip.files)
    .filter((f) => /^ppt\/slides\/slide\d+\.xml$/i.test(f))
    .sort((a, b) => {
      const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] || 0);
      const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] || 0);
      return na - nb;
    });

  const slides: ParsedSlide[] = [];
  for (let i = 0; i < slideFiles.length; i++) {
    const path = slideFiles[i];
    const xml = await zip.file(path)!.async("string");
    const parsed = parser.parse(xml);
    const paragraphs: string[] = [];
    collectTextParagraphs(parsed, paragraphs);

    // Extract embedded images from slide rels
    const images: Array<{ mime: string; base64: string }> = [];
    const relsPath = path.replace("ppt/slides/", "ppt/slides/_rels/") + ".rels";
    if (zip.file(relsPath)) {
      const relXml = await zip.file(relsPath)!.async("string");
      const relParsed = parser.parse(relXml);
      const rawRels = relParsed?.Relationships?.Relationship || [];
      const relList = Array.isArray(rawRels) ? rawRels : [rawRels];
      for (const rel of relList) {
        const type = String(rel?.["@_Type"] || "");
        const target = String(rel?.["@_Target"] || "");
        if (!type.includes("/image") || !target) continue;
        const normalized = resolvePptxTarget("ppt/slides", target);
        const imgFile = zip.file(normalized);
        if (!imgFile) continue;
        const ext = normalized.split(".").pop()?.toLowerCase() || "png";
        const mime = ext === "jpg" || ext === "jpeg" ? "image/jpeg" : ext === "webp" ? "image/webp" : "image/png";
        const imgB64 = await imgFile.async("base64");
        images.push({ mime, base64: imgB64 });
      }
    }

    const title = paragraphs[0] || `Slide ${i + 1}`;
    slides.push({
      index: i + 1,
      title,
      paragraphs: paragraphs.length > 1 ? paragraphs.slice(1) : [],
      images,
    });
  }

  return slides;
}

export function slidesToHtml(slides: ParsedSlide[], deckTitle: string): string {
  const slideCards = slides
    .map(
      (s) => `
      <section class="slide">
        <div class="accent"></div>
        <div class="num">Slide ${s.index} of ${slides.length}</div>
        <h2>${escapeHtml(s.title)}</h2>
        ${s.paragraphs.length ? `<ul>${s.paragraphs.map((p) => `<li>${escapeHtml(p)}</li>`).join("")}</ul>` : ""}
        ${s.images.length ? `<div class="imgs">${s.images.map((img) => `<img src="data:${img.mime};base64,${img.base64}" />`).join("")}</div>` : ""}
      </section>`
    )
    .join("\n");

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(deckTitle)}</title>
<style>
  @page { size: landscape; margin: 0; }
  body { margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #F3F6F4; color: #14201B; }
  .slide { page-break-after: always; box-sizing: border-box; min-height: 92vh; padding: 48px 56px; background: #FFFFFF; border: 1px solid #DFE6E2; margin: 16px; border-radius: 14px; position: relative; }
  .slide:last-child { page-break-after: auto; }
  .accent { position: absolute; top: 0; left: 0; right: 0; height: 8px; background: #0F6B4A; border-radius: 14px 14px 0 0; }
  .num { font-size: 12px; font-weight: 600; color: #0F6B4A; margin-bottom: 12px; }
  h2 { font-size: 28px; margin: 0 0 20px; color: #0E3B2C; }
  ul { padding-left: 22px; margin: 0 0 20px; }
  li { font-size: 18px; line-height: 1.6; margin-bottom: 8px; }
  .imgs { display: flex; flex-wrap: wrap; gap: 14px; margin-top: 16px; }
  img { max-width: 100%; max-height: 360px; object-fit: contain; border-radius: 8px; }
</style></head><body>${slideCards}</body></html>`;
}
