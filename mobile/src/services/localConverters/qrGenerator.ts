import * as FileSystem from "expo-file-system";
import QRCode from "qrcode";

import { writeTextOutput } from "@/services/localConverters/dataConverter";
import { LocalConvertResult } from "@/services/localConverters/imageConverter";
import { uniqueOutputUri } from "@/services/localStorage";
import { isMediaModuleAvailable, renderSvgNative } from "../../../modules/convertx-media";

function escapeXmlAttr(value: string): string {
  return String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c] || c));
}

export function generateQrSvgMarkup(
  content: string,
  fg = "#14201B",
  bg = "#FFFFFF",
  margin = 4
): string {
  const trimmed = (content || "").trim();
  if (!trimmed) {
    throw new Error("Please enter text or a URL to encode.");
  }

  const qr = QRCode.create(trimmed, { errorCorrectionLevel: "H" });
  const count = qr.modules.size;
  const viewSize = count + margin * 2;
  const rects: string[] = [];

  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (qr.modules.get(r, c)) {
        rects.push(`<rect x="${c + margin}" y="${r + margin}" width="1" height="1" />`);
      }
    }
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewSize} ${viewSize}" width="1024" height="1024" shape-rendering="crispEdges">
  <rect width="${viewSize}" height="${viewSize}" fill="${escapeXmlAttr(bg)}" />
  <g fill="${escapeXmlAttr(fg)}">
    ${rects.join("")}
  </g>
</svg>`;
}

export async function generateQrSvgLocally(
  content: string,
  fg = "#14201B",
  bg = "#FFFFFF"
): Promise<LocalConvertResult> {
  const svg = generateQrSvgMarkup(content, fg, bg);
  return writeTextOutput(svg, "convertx_qr.svg", "image/svg+xml", "svg");
}

export async function generateQrLocally(
  content: string,
  targetFormat: "svg" | "png" | "jpg" = "svg"
): Promise<LocalConvertResult> {
  const fmt = targetFormat === "png" || targetFormat === "jpg" ? targetFormat : "svg";
  const svgRes = await generateQrSvgLocally(content);
  if (fmt === "svg") return svgRes;

  if (!isMediaModuleAvailable) {
    throw new Error("QR PNG/JPG export requires the ConvertX Android APK (use SVG on web).");
  }
  const outName = `convertx_qr.${fmt}`;
  const outUri = uniqueOutputUri(outName);
  try {
    const rendered = await renderSvgNative(svgRes.uri, outUri, fmt, 95, 1024);
    return { uri: rendered.uri, filename: outName, sizeBytes: rendered.sizeBytes, format: fmt };
  } finally {
    await FileSystem.deleteAsync(svgRes.uri, { idempotent: true });
  }
}
