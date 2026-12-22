import QRCode from "qrcode";

import { writeTextOutput } from "@/services/localConverters/dataConverter";
import { LocalConvertResult } from "@/services/localConverters/imageConverter";

export function generateQrSvgMarkup(
  content: string,
  fg = "#111827",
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
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewSize} ${viewSize}" width="512" height="512" shape-rendering="crispEdges">
  <rect width="${viewSize}" height="${viewSize}" fill="${bg}" />
  <g fill="${fg}">
    ${rects.join("")}
  </g>
</svg>`;
}

export async function generateQrSvgLocally(
  content: string,
  fg = "#111827",
  bg = "#FFFFFF"
): Promise<LocalConvertResult> {
  const svg = generateQrSvgMarkup(content, fg, bg);
  return writeTextOutput(svg, "convertx_qr.svg", "image/svg+xml", "svg");
}
