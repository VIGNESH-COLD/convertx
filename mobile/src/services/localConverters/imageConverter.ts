import * as FileSystem from "expo-file-system";
import * as ImageManipulator from "expo-image-manipulator";
import * as Print from "expo-print";
import { Platform } from "react-native";

import { ensureLocalDirs, uniqueOutputUri } from "@/services/localStorage";

export interface LocalConvertResult {
  uri: string;
  filename: string;
  sizeBytes: number;
  format: string;
}

export interface ImageOptions {
  quality?: number; // 10 - 100
  width?: number;
  height?: number;
  preset?: string;
}

function resolveQuality(opts: ImageOptions): number {
  if (typeof opts.quality === "number" && !Number.isNaN(opts.quality)) {
    return Math.max(0.15, Math.min(1.0, opts.quality / 100));
  }
  if (opts.preset === "high_quality") return 0.95;
  if (opts.preset === "small_size") return 0.58;
  return 0.82;
}

function stemOf(filename: string): string {
  return (filename || "image").replace(/\.[^.]+$/, "") || "image";
}

export async function convertImageLocally(
  inputUri: string,
  originalFilename: string,
  targetFormat: string,
  opts: ImageOptions = {},
  onProgress?: (pct: number, msg: string) => void
): Promise<LocalConvertResult> {
  await ensureLocalDirs();
  const tgt = targetFormat.toLowerCase();
  const compress = resolveQuality(opts);

  if (tgt === "pdf") {
    return imagesToPdfLocally([{ uri: inputUri, name: originalFilename }], `${stemOf(originalFilename)}.pdf`, onProgress);
  }

  onProgress?.(20, "Decoding image on device...");

  const actions: ImageManipulator.Action[] = [];
  const resizeAction: { width?: number; height?: number } = {};
  if (opts.width && opts.width > 0) resizeAction.width = Math.min(4096, Math.round(opts.width));
  if (opts.height && opts.height > 0) resizeAction.height = Math.min(4096, Math.round(opts.height));
  if (resizeAction.width || resizeAction.height) {
    actions.push({ resize: resizeAction });
  }

  let saveFormat = ImageManipulator.SaveFormat.JPEG;
  if (tgt === "png") saveFormat = ImageManipulator.SaveFormat.PNG;
  else if (tgt === "webp") saveFormat = ImageManipulator.SaveFormat.WEBP;

  onProgress?.(55, `Encoding ${tgt.toUpperCase()} (${Math.round(compress * 100)}% quality)...`);

  const manipulated = await ImageManipulator.manipulateAsync(inputUri, actions, {
    compress,
    format: saveFormat,
  });

  const outName = `${stemOf(originalFilename)}.${tgt}`;
  let finalUri = manipulated.uri;
  let sizeBytes = 0;

  if (Platform.OS !== "web") {
    const dest = uniqueOutputUri(outName);
    await FileSystem.copyAsync({ from: manipulated.uri, to: dest });
    finalUri = dest;
    const info = await FileSystem.getInfoAsync(dest);
    sizeBytes = info.exists && typeof info.size === "number" ? info.size : 0;
  }

  onProgress?.(95, "Finalizing image...");
  return { uri: finalUri, filename: outName, sizeBytes, format: tgt };
}

export async function imagesToPdfLocally(
  images: Array<{ uri: string; name: string }>,
  outputName = "images_combined.pdf",
  onProgress?: (pct: number, msg: string) => void
): Promise<LocalConvertResult> {
  if (!images.length) {
    throw new Error("Please select at least one image.");
  }
  await ensureLocalDirs();
  onProgress?.(15, `Preparing ${images.length} image(s)...`);

  const imgTags: string[] = [];
  for (let i = 0; i < images.length; i++) {
    const img = images[i];
    // Compress slightly to keep PDF RAM-safe on mid-range Android devices
    const normalized = await ImageManipulator.manipulateAsync(img.uri, [], {
      compress: 0.85,
      format: ImageManipulator.SaveFormat.JPEG,
      base64: true,
    });
    if (!normalized.base64) {
      throw new Error(`Could not read image ${img.name}.`);
    }
    imgTags.push(
      `<div class="page"><img src="data:image/jpeg;base64,${normalized.base64}" /></div>`
    );
    onProgress?.(15 + Math.round(((i + 1) / images.length) * 60), `Embedded image ${i + 1}/${images.length}`);
  }

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    @page { margin: 16px; }
    body { margin: 0; padding: 0; background: #ffffff; }
    .page {
      page-break-after: always;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      height: 100vh;
    }
    .page:last-child { page-break-after: auto; }
    img { max-width: 100%; max-height: 98vh; object-fit: contain; }
  </style>
</head>
<body>${imgTags.join("\n")}</body>
</html>`;

  onProgress?.(85, "Generating PDF on device...");
  const printed = await Print.printToFileAsync({ html });
  let finalUri = printed.uri;
  let sizeBytes = 0;

  if (Platform.OS !== "web") {
    const dest = uniqueOutputUri(outputName);
    await FileSystem.copyAsync({ from: printed.uri, to: dest });
    await FileSystem.deleteAsync(printed.uri, { idempotent: true });
    finalUri = dest;
    const info = await FileSystem.getInfoAsync(dest);
    sizeBytes = info.exists && typeof info.size === "number" ? info.size : 0;
  }

  onProgress?.(98, "PDF ready!");
  return { uri: finalUri, filename: outputName, sizeBytes, format: "pdf" };
}
