import CFB from "cfb";

import { ParsedSlide } from "@/services/localConverters/ooXmlBuilders";

function toUint8(content: Uint8Array | number[]): Uint8Array {
  return content instanceof Uint8Array ? content : new Uint8Array(content);
}

function readU16(buf: Uint8Array, off: number): number {
  return buf[off] | (buf[off + 1] << 8);
}

function readU32(buf: Uint8Array, off: number): number {
  return (buf[off] | (buf[off + 1] << 8) | (buf[off + 2] << 16) | (buf[off + 3] << 24)) >>> 0;
}

function decodeUtf16Le(buf: Uint8Array, start: number, byteLen: number): string {
  const chars: string[] = [];
  const end = Math.min(buf.length, start + byteLen);
  for (let i = start; i + 1 < end; i += 2) {
    const code = buf[i] | (buf[i + 1] << 8);
    if (code === 0x0d || code === 0x0b) chars.push("\n");
    else if (code === 0x09) chars.push("\t");
    else if (code === 0x07) chars.push("\t");
    else if (code >= 0x20 && code !== 0xfffd) chars.push(String.fromCharCode(code));
  }
  return chars.join("");
}

function decodeCp1252(buf: Uint8Array, start: number, byteLen: number): string {
  const end = Math.min(buf.length, start + byteLen);
  const chars: string[] = [];
  for (let i = start; i < end; i++) {
    const b = buf[i];
    if (b === 0x0d || b === 0x0b) chars.push("\n");
    else if (b === 0x09 || b === 0x07) chars.push("\t");
    else if (b >= 0x20 && b <= 0x7e) chars.push(String.fromCharCode(b));
    else if (b === 0x91 || b === 0x92) chars.push("'");
    else if (b === 0x93 || b === 0x94) chars.push('"');
    else if (b === 0x96 || b === 0x97) chars.push("-");
    else if (b === 0x85) chars.push("...");
    else if (b >= 0xa0) chars.push(String.fromCharCode(b));
  }
  return chars.join("");
}

/**
 * Extracts text from a legacy binary Microsoft Word (.doc, OLE2 Compound File)
 * by reading the FIB + Clx piece table in 0Table/1Table.
 */
export function extractTextFromDocBytes(bytes: Uint8Array): string {
  const container = CFB.read(bytes, { type: "array" });
  const wordEntry = CFB.find(container, "WordDocument");
  if (!wordEntry || !wordEntry.content) {
    throw new Error("Invalid legacy .doc file: missing WordDocument stream.");
  }
  const wordBuf = toUint8(wordEntry.content);
  if (wordBuf.length < 0x01a8) {
    throw new Error("Legacy .doc header is truncated or corrupted.");
  }

  // FIB flags: bit 9 (0x0200) indicates whether to read 1Table (1) or 0Table (0)
  const flags = readU16(wordBuf, 0x000a);
  const tableName = (flags & 0x0200) !== 0 ? "1Table" : "0Table";
  const tableEntry = CFB.find(container, tableName) || CFB.find(container, "0Table") || CFB.find(container, "1Table");

  // fcClx is at offset 0x01A2, lcbClx is at offset 0x01A6 (Word 97-2003 FIB)
  const fcClx = readU32(wordBuf, 0x01a2);
  const lcbClx = readU32(wordBuf, 0x01a6);

  if (tableEntry && tableEntry.content && lcbClx > 0) {
    const tbl = toUint8(tableEntry.content);
    if (fcClx + lcbClx <= tbl.length) {
      let pos = fcClx;
      const clxEnd = fcClx + lcbClx;
      // Skip Prc records (0x01)
      while (pos < clxEnd && tbl[pos] === 0x01) {
        if (pos + 3 > clxEnd) break;
        const cbGrpprl = readU16(tbl, pos + 1);
        pos += 3 + cbGrpprl;
      }
      // Pcdt record starts with 0x02
      if (pos + 5 <= clxEnd && tbl[pos] === 0x02) {
        const plcSize = readU32(tbl, pos + 1);
        const plcStart = pos + 5;
        if (plcStart + plcSize <= clxEnd && plcSize >= 12) {
          // n pieces: 4*(n+1) + 8*n = plcSize => n = (plcSize - 4) / 12
          const nPieces = Math.floor((plcSize - 4) / 12);
          const cpBase = plcStart;
          const pcdBase = plcStart + 4 * (nPieces + 1);
          const chunks: string[] = [];

          for (let i = 0; i < nPieces; i++) {
            const cpStart = readU32(tbl, cpBase + i * 4);
            const cpEnd = readU32(tbl, cpBase + (i + 1) * 4);
            const charCount = cpEnd - cpStart;
            if (charCount <= 0) continue;
            const fcRaw = readU32(tbl, pcdBase + i * 8 + 2);
            const isCompressed = (fcRaw & 0x40000000) !== 0;
            const fc = isCompressed ? (fcRaw & 0x3fffffff) >>> 1 : fcRaw;
            const byteLen = isCompressed ? charCount : charCount * 2;
            if (fc >= wordBuf.length) continue;
            chunks.push(isCompressed ? decodeCp1252(wordBuf, fc, byteLen) : decodeUtf16Le(wordBuf, fc, byteLen));
          }
          const combined = chunks.join("").replace(/\n{3,}/g, "\n\n").trim();
          if (combined.length > 0) return combined;
        }
      }
    }
  }

  // Fallback scan for readable ASCII/Latin-1 text runs (Word 6.0 / stripped FIB)
  const fallbackRuns = decodeCp1252(wordBuf, 0, wordBuf.length)
    .split(/\n+/)
    .map((l) => l.replace(/[^\x20-\x7e\t]+/g, " ").trim())
    .filter((l) => l.length >= 6 && /[A-Za-z]{3,}/.test(l));
  if (!fallbackRuns.length) {
    throw new Error("Could not extract readable text from this legacy .doc file.");
  }
  return fallbackRuns.join("\n\n");
}

/**
 * Extracts slides and text atoms from a legacy binary Microsoft PowerPoint (.ppt, OLE2) file.
 */
export function extractSlidesFromPptBytes(bytes: Uint8Array): ParsedSlide[] {
  const container = CFB.read(bytes, { type: "array" });
  const pptEntry = CFB.find(container, "PowerPoint Document");
  if (!pptEntry || !pptEntry.content) {
    throw new Error("Invalid legacy .ppt file: missing PowerPoint Document stream.");
  }
  const buf = toUint8(pptEntry.content);
  const slides: ParsedSlide[] = [];
  let currentLines: string[] = [];

  const flushSlide = () => {
    const clean = currentLines.map((l) => l.trim()).filter(Boolean);
    if (clean.length) {
      slides.push({
        index: slides.length + 1,
        title: clean[0],
        paragraphs: clean.slice(1),
        images: [],
      });
    }
    currentLines = [];
  };

  // Walk PPT record headers: [recVer/Instance: u16][recType: u16][recLen: u32]
  const walk = (start: number, end: number, depth: number) => {
    if (depth > 16) return;
    let pos = start;
    while (pos + 8 <= end) {
      const verInst = readU16(buf, pos);
      const recVer = verInst & 0x0f;
      const recType = readU16(buf, pos + 2);
      const recLen = readU32(buf, pos + 4);
      const bodyStart = pos + 8;
      const bodyEnd = Math.min(end, bodyStart + recLen);

      if (recType === 0x03ee || recType === 0x03f0) {
        // Slide / Notes container
        if (currentLines.length) flushSlide();
        walk(bodyStart, bodyEnd, depth + 1);
        flushSlide();
      } else if (recVer === 0x0f) {
        // Container record
        walk(bodyStart, bodyEnd, depth + 1);
      } else if (recType === 0x0fa0) {
        // TextCharsAtom (UTF-16LE)
        const text = decodeUtf16Le(buf, bodyStart, bodyEnd - bodyStart).trim();
        if (text) currentLines.push(...text.split(/\n+/));
      } else if (recType === 0x0fa8) {
        // TextBytesAtom (CP1252 / Latin-1)
        const text = decodeCp1252(buf, bodyStart, bodyEnd - bodyStart).trim();
        if (text) currentLines.push(...text.split(/\n+/));
      }
      pos = bodyEnd > pos + 8 ? bodyEnd : pos + 8;
    }
  };

  walk(0, buf.length, 0);
  flushSlide();

  if (!slides.length) {
    throw new Error("Could not extract slide text from this legacy .ppt file.");
  }
  return slides;
}
