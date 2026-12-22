import * as FileSystem from "expo-file-system";
import { Platform } from "react-native";

import { getLocalLimitation, normalizeFormat } from "@/core/capabilities";
import { createZipArchiveLocally, inspectAndExtractZipLocally } from "@/services/localConverters/archiveConverter";
import { convertDataOrSpreadsheetLocally } from "@/services/localConverters/dataConverter";
import { convertTextDocFileLocally, convertTextDocumentLocally } from "@/services/localConverters/documentConverter";
import {
  convertImageLocally,
  imagesToPdfLocally,
  LocalConvertResult,
} from "@/services/localConverters/imageConverter";
import { convertDocxLocally, convertEpubLocally, textToDocxLocally } from "@/services/localConverters/officeConverter";
import { generateQrSvgLocally } from "@/services/localConverters/qrGenerator";
import { saveLocalJob } from "@/services/localDb";
import { checkFreeDiskSpace, ensureLocalDirs, uniqueOutputUri } from "@/services/localStorage";
import { ConversionJob, UploadedFile } from "@/types/api";
import {
  isAiModuleAvailable,
  removeBackgroundNative,
  subscribeAiProgress,
} from "../../../modules/convertx-ai";
import {
  convertArchiveNative,
  createArchiveNative,
  extractArchiveNative,
  isArchiveModuleAvailable,
  subscribeArchiveProgress,
} from "../../../modules/convertx-archive";
import {
  audioToMp4Native,
  convertImageAdvancedNative,
  convertToFlacNative,
  convertToWavNative,
  convertVideoNative,
  extractAudioNative,
  isMediaModuleAvailable,
  renderSvgNative,
  subscribeMediaProgress,
  videoToGifNative,
} from "../../../modules/convertx-media";
import {
  compressPdfNative,
  isPdfModuleAvailable,
  mergePdfsNative,
  pdfToImageNative,
  pdfToImagesZipNative,
  pdfToTextNative,
  protectPdfNative,
  splitPdfNative,
  subscribePdfProgress,
  unlockPdfNative,
} from "../../../modules/convertx-pdf";

export type ProgressCallback = (pct: number, msg: string) => void;

function stemOf(filename: string): string {
  const name = filename || "output";
  if (name.toLowerCase().endsWith(".tar.gz")) return name.slice(0, -7) || "output";
  return name.replace(/\.[^.]+$/, "") || "output";
}

function resolutionToHeight(res: unknown): number {
  switch (String(res || "").toLowerCase()) {
    case "360p":
      return 360;
    case "480p":
      return 480;
    case "720p":
      return 720;
    case "1080p":
      return 1080;
    case "1440p":
      return 1440;
    case "4k":
      return 2160;
    default:
      return 0;
  }
}

function presetToVideoBitrate(preset: string): number {
  if (preset === "high_quality") return 8_000_000;
  if (preset === "small_size") return 1_200_000;
  return 3_000_000;
}

async function verifyOutputExists(result: LocalConvertResult): Promise<void> {
  if (!result.uri) {
    throw new Error("Conversion produced no output file.");
  }
  if (Platform.OS !== "web" && result.uri.startsWith("file://")) {
    const info = await FileSystem.getInfoAsync(result.uri);
    if (!info.exists) {
      throw new Error("Output file could not be verified on device storage.");
    }
    if (typeof info.size === "number") {
      result.sizeBytes = info.size;
    }
    if (result.sizeBytes === 0) {
      throw new Error("Conversion generated an empty (0 byte) file.");
    }
  }
}

export async function runLocalConversionJob(
  file: UploadedFile,
  targetFormat: string,
  preset: string,
  options: Record<string, unknown>,
  onProgress?: ProgressCallback
): Promise<ConversionJob> {
  await ensureLocalDirs();
  const src = normalizeFormat(file.detected_format);
  const tgt = normalizeFormat(targetFormat);
  const stem = stemOf(file.original_filename);
  const jobId = `job_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const nowIso = new Date().toISOString();
  const inputUri = file.localUri || file.preview_url;

  const job: ConversionJob = {
    id: jobId,
    operation: "convert",
    source_file_id: file.id,
    source_filename: file.original_filename,
    source_format: src,
    target_format: tgt,
    preset,
    status: "processing",
    progress: 5,
    message: "Starting on-device conversion...",
    limitation_notice: getLocalLimitation(src, tgt),
    created_at: nowIso,
    started_at: nowIso,
  };
  await saveLocalJob(job);

  try {
    await checkFreeDiskSpace(Math.max(file.size_bytes * 2, 1024 * 1024));
    let res: LocalConvertResult;

    // === ARCHIVES (Native Commons Compress + XZ + Junrar RAR4) ===
    if (["zip", "7z", "tar", "tar.gz", "rar"].includes(src) && ["zip", "7z", "tar", "tar.gz"].includes(tgt)) {
      if (!isArchiveModuleAvailable) {
        throw new Error("Native archive conversion requires the ConvertX Android APK.");
      }
      const outName = `${stem}.${tgt}`;
      const outUri = uniqueOutputUri(outName);
      const unsub = subscribeArchiveProgress((e) => onProgress?.(e.progress, e.message || "Processing archive..."));
      try {
        const r = await convertArchiveNative(inputUri, outUri, src, tgt);
        res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: tgt };
      } finally {
        unsub();
      }
    }
    // === VIDEO (Hardware Media3 Transformer + GIF89a + PCM WAV/FLAC) ===
    else if (["mp4", "mov", "mkv", "webm", "avi"].includes(src)) {
      if (!isMediaModuleAvailable) {
        throw new Error("Hardware video conversion requires the ConvertX Android APK.");
      }
      const outName = `${stem}.${tgt}`;
      const outUri = uniqueOutputUri(outName);
      const unsub = subscribeMediaProgress((e) => onProgress?.(e.progress, e.message || "Encoding video..."));
      try {
        if (tgt === "gif") {
          onProgress?.(10, "Sampling video frames for animated GIF...");
          const r = await videoToGifNative(inputUri, outUri, {
            fps: Number(options.fps) || 8,
            maxWidth: Number(options.max_width) || 480,
            maxDurationSec: Number(options.max_duration_sec) || 10,
          });
          res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: "gif" };
        } else if (tgt === "wav") {
          onProgress?.(10, "Decoding video audio to WAV...");
          const r = await convertToWavNative(inputUri, outUri);
          res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: "wav" };
        } else if (tgt === "flac") {
          onProgress?.(10, "Encoding video audio to lossless FLAC...");
          const r = await convertToFlacNative(inputUri, outUri);
          res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: "flac" };
        } else if (tgt === "m4a" || tgt === "aac") {
          onProgress?.(10, "Extracting audio track (Media3)...");
          const r = await extractAudioNative(inputUri, outUri);
          res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: tgt };
        } else {
          onProgress?.(10, "Starting hardware H.264 encoder...");
          const r = await convertVideoNative(inputUri, outUri, {
            targetHeight: resolutionToHeight(options.resolution),
            videoBitrate: presetToVideoBitrate(preset),
          });
          res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: tgt };
        }
      } finally {
        unsub();
      }
    }
    // === AUDIO -> M4A / WAV / FLAC / MP4 (Media3 + PCM + Waveform Cover) ===
    else if (["mp3", "wav", "aac", "m4a", "flac", "ogg"].includes(src)) {
      if (!isMediaModuleAvailable) {
        throw new Error("Native audio conversion requires the ConvertX Android APK.");
      }
      const outName = `${stem}.${tgt}`;
      const outUri = uniqueOutputUri(outName);
      const unsub = subscribeMediaProgress((e) => onProgress?.(e.progress, e.message || "Encoding media..."));
      try {
        if (tgt === "mp4") {
          onProgress?.(10, "Rendering waveform cover & muxing MP4...");
          const r = await audioToMp4Native(inputUri, outUri, stem.replace(/[_-]+/g, " "));
          res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: "mp4" };
        } else if (tgt === "wav") {
          onProgress?.(10, "Decoding audio to RIFF WAV...");
          const r = await convertToWavNative(inputUri, outUri);
          res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: "wav" };
        } else if (tgt === "flac") {
          onProgress?.(10, "Encoding lossless FLAC...");
          const r = await convertToFlacNative(inputUri, outUri);
          res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: "flac" };
        } else {
          onProgress?.(10, "Converting audio to M4A...");
          const r = await extractAudioNative(inputUri, outUri);
          res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: tgt };
        }
      } finally {
        unsub();
      }
    }
    // === SVG (AndroidSVG vector rasterization + PDF) ===
    else if (src === "svg") {
      if (!isMediaModuleAvailable) {
        throw new Error("Native SVG rendering requires the ConvertX Android APK.");
      }
      const q = Number(options.quality) || (preset === "high_quality" ? 95 : preset === "small_size" ? 70 : 90);
      const maxDim = Math.max(Number(options.width) || 0, Number(options.height) || 0) || 1024;
      if (tgt === "pdf") {
        onProgress?.(30, "Rendering SVG vector to PNG...");
        const tmpPng = uniqueOutputUri(`${stem}_svg_tmp.png`);
        const rendered = await renderSvgNative(inputUri, tmpPng, "png", 100, maxDim);
        try {
          res = await imagesToPdfLocally([{ uri: rendered.uri, name: `${stem}.png` }], `${stem}.pdf`, onProgress);
        } finally {
          await FileSystem.deleteAsync(rendered.uri, { idempotent: true });
        }
      } else {
        onProgress?.(35, `Rendering SVG to ${tgt.toUpperCase()}...`);
        const outName = `${stem}.${tgt}`;
        const outUri = uniqueOutputUri(outName);
        const r = await renderSvgNative(inputUri, outUri, tgt, q, maxDim);
        res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: tgt };
      }
    }
    // === PDF -> PNG / JPG / TXT / DOCX (Native PdfRenderer + PDFBox-Android + docx) ===
    else if (src === "pdf") {
      if (!isPdfModuleAvailable) {
        throw new Error("Native PDF conversion requires the ConvertX Android APK.");
      }
      const outName = `${stem}.${tgt}`;
      const outUri = uniqueOutputUri(outName);
      onProgress?.(25, `Converting PDF to ${tgt.toUpperCase()}...`);
      if (tgt === "txt") {
        const r = await pdfToTextNative(inputUri, outUri);
        res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: "txt" };
      } else if (tgt === "docx") {
        const tmpTxt = uniqueOutputUri(`${stem}_extract.txt`);
        const r = await pdfToTextNative(inputUri, tmpTxt);
        const extracted = await FileSystem.readAsStringAsync(r.uri, { encoding: FileSystem.EncodingType.UTF8 });
        await FileSystem.deleteAsync(r.uri, { idempotent: true });
        res = await textToDocxLocally(extracted, file.original_filename, "txt", onProgress);
      } else {
        const r = await pdfToImageNative(inputUri, outUri, tgt === "jpg" ? "jpg" : "png", 0, 150);
        res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: tgt };
      }
    }
    // === DOCX / EPUB (mammoth + jszip + expo-print) ===
    else if (src === "docx") {
      res = await convertDocxLocally(inputUri, file.original_filename, tgt, onProgress);
    } else if (src === "epub") {
      res = await convertEpubLocally(inputUri, file.original_filename, tgt, onProgress);
    }
    // === IMAGES ===
    else if (["jpg", "png", "webp", "bmp", "heic", "avif", "tiff", "gif"].includes(src)) {
      if (tgt === "bmp" || tgt === "ico" || src === "avif" || src === "tiff") {
        if (!isMediaModuleAvailable) {
          throw new Error(`Native ${tgt.toUpperCase()} conversion requires the ConvertX Android APK.`);
        }
        onProgress?.(30, `Encoding ${tgt.toUpperCase()} natively...`);
        const outName = `${stem}.${tgt}`;
        const outUri = uniqueOutputUri(outName);
        const q = Number(options.quality) || (preset === "high_quality" ? 95 : preset === "small_size" ? 60 : 82);
        const r = await convertImageAdvancedNative(
          inputUri,
          outUri,
          tgt,
          q,
          Number(options.width) || 0,
          Number(options.height) || 0
        );
        res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: tgt };
      } else {
        res = await convertImageLocally(
          inputUri,
          file.original_filename,
          tgt,
          {
            quality: typeof options.quality === "number" ? options.quality : undefined,
            width: typeof options.width === "number" ? options.width : undefined,
            height: typeof options.height === "number" ? options.height : undefined,
            preset,
          },
          onProgress
        );
      }
    }
    // === DATA & SPREADSHEETS ===
    else if (["json", "xml", "csv", "xlsx"].includes(src)) {
      res = await convertDataOrSpreadsheetLocally(inputUri, file.original_filename, src, tgt, onProgress);
    }
    // === MARKDOWN / HTML / TXT -> HTML / PDF / TXT / DOCX ===
    else if (["md", "txt", "html"].includes(src)) {
      if (tgt === "docx") {
        const rawText = await FileSystem.readAsStringAsync(inputUri, { encoding: FileSystem.EncodingType.UTF8 });
        res = await textToDocxLocally(rawText, file.original_filename, src, onProgress);
      } else {
        res = await convertTextDocFileLocally(inputUri, file.original_filename, src, tgt, onProgress);
      }
    } else {
      throw new Error(
        `On-device conversion for ${src.toUpperCase()} → ${tgt.toUpperCase()} requires the optional Cloud Backend in Settings.`
      );
    }

    await verifyOutputExists(res);
    onProgress?.(100, "Conversion complete!");

    const completed: ConversionJob = {
      ...job,
      status: "completed",
      progress: 100,
      message: "Completed on device",
      output_file_id: res.uri,
      output_filename: res.filename,
      output_size_bytes: res.sizeBytes,
      target_format: res.format,
      preview_url: res.uri,
      download_url: res.uri,
      completed_at: new Date().toISOString(),
    };
    await saveLocalJob(completed);
    return completed;
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "On-device conversion failed.";
    const failed: ConversionJob = {
      ...job,
      status: "failed",
      progress: 0,
      message: errMsg,
      error_message: errMsg,
      completed_at: new Date().toISOString(),
    };
    await saveLocalJob(failed);
    throw err;
  }
}

export async function runLocalToolJob(
  toolId: string,
  files: Array<{ uri: string; name: string }>,
  options: Record<string, unknown>,
  onProgress?: ProgressCallback
): Promise<ConversionJob> {
  await ensureLocalDirs();
  const jobId = `tool_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const nowIso = new Date().toISOString();

  const sourceLabel =
    files.length > 0
      ? files.length === 1
        ? files[0].name
        : `${files[0].name} +${files.length - 1} more`
      : toolId === "qr_generate"
        ? "QR Code"
        : "Text / Markdown";

  const targetHint =
    toolId === "qr_generate"
      ? "svg"
      : toolId === "archive_create"
        ? String(options.target_format || "zip")
        : toolId === "pdf_to_images"
          ? "zip"
          : toolId === "archive_extract"
            ? "txt"
            : toolId === "remove_bg"
              ? "png"
              : toolId === "video_compress"
                ? "mp4"
                : toolId === "image_compress"
                  ? "jpg"
                  : "pdf";

  const job: ConversionJob = {
    id: jobId,
    operation: toolId,
    source_filename: sourceLabel,
    source_format: files[0]?.name.split(".").pop()?.toLowerCase() || "text",
    target_format: targetHint,
    status: "processing",
    progress: 10,
    message: "Running tool on device...",
    created_at: nowIso,
    started_at: nowIso,
  };
  await saveLocalJob(job);

  const unsubPdf = subscribePdfProgress((e) => onProgress?.(e.progress, e.message || "Processing PDF..."));
  const unsubMedia = subscribeMediaProgress((e) => onProgress?.(e.progress, e.message || "Encoding video..."));
  const unsubArc = subscribeArchiveProgress((e) => onProgress?.(e.progress, e.message || "Processing archive..."));
  const unsubAi = subscribeAiProgress((e) => onProgress?.(e.progress, e.message || "Running AI cutout..."));

  try {
    let res: LocalConvertResult;
    const primaryStem = stemOf(files[0]?.name || "document");

    if (toolId === "remove_bg") {
      if (!isAiModuleAvailable) throw new Error("AI background removal requires the ConvertX Android APK.");
      if (!files[0]) throw new Error("Please select an image file.");
      const outName = `${primaryStem}_nobg.png`;
      const r = await removeBackgroundNative(files[0].uri, uniqueOutputUri(outName));
      res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: "png" };
    } else if (toolId === "pdf_merge") {
      if (!isPdfModuleAvailable) throw new Error("PDF merge requires the Android APK.");
      const outName = "merged_document.pdf";
      const r = await mergePdfsNative(files.map((f) => f.uri), uniqueOutputUri(outName));
      res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: "pdf" };
    } else if (toolId === "pdf_split") {
      if (!isPdfModuleAvailable) throw new Error("PDF split requires the Android APK.");
      if (!files[0]) throw new Error("Please select a PDF file.");
      const pageRange = String(options.page_range || "").trim();
      const outName = pageRange ? `${primaryStem}_pages.pdf` : `${primaryStem}_split.zip`;
      const r = await splitPdfNative(files[0].uri, uniqueOutputUri(outName), pageRange);
      res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: r.format || (pageRange ? "pdf" : "zip") };
    } else if (toolId === "pdf_compress") {
      if (!isPdfModuleAvailable) throw new Error("PDF compression requires the Android APK.");
      if (!files[0]) throw new Error("Please select a PDF file.");
      const outName = `${primaryStem}_compressed.pdf`;
      const r = await compressPdfNative(files[0].uri, uniqueOutputUri(outName), "medium");
      res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: "pdf" };
    } else if (toolId === "pdf_protect") {
      if (!isPdfModuleAvailable) throw new Error("PDF encryption requires the Android APK.");
      if (!files[0]) throw new Error("Please select a PDF file.");
      const outName = `${primaryStem}_protected.pdf`;
      const r = await protectPdfNative(files[0].uri, uniqueOutputUri(outName), String(options.password || ""));
      res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: "pdf" };
    } else if (toolId === "pdf_unlock") {
      if (!isPdfModuleAvailable) throw new Error("PDF unlock requires the Android APK.");
      if (!files[0]) throw new Error("Please select a PDF file.");
      const outName = `${primaryStem}_unlocked.pdf`;
      const r = await unlockPdfNative(files[0].uri, uniqueOutputUri(outName), String(options.password || ""));
      res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: "pdf" };
    } else if (toolId === "pdf_to_images") {
      if (!isPdfModuleAvailable) throw new Error("PDF → Images requires the Android APK.");
      if (!files[0]) throw new Error("Please select a PDF file.");
      const fmt = String(options.image_format || "png").toLowerCase() === "jpg" ? "jpg" : "png";
      const outName = `${primaryStem}_images.zip`;
      const r = await pdfToImagesZipNative(files[0].uri, uniqueOutputUri(outName), fmt, 150);
      res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: "zip" };
    } else if (toolId === "video_compress") {
      if (!isMediaModuleAvailable) throw new Error("Video compression requires the Android APK.");
      if (!files[0]) throw new Error("Please select a video file.");
      const outName = `${primaryStem}_compressed.mp4`;
      const r = await convertVideoNative(files[0].uri, uniqueOutputUri(outName), {
        targetHeight: 720,
        videoBitrate: 1_500_000,
      });
      res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: "mp4" };
    } else if (toolId === "images_to_pdf") {
      res = await imagesToPdfLocally(files, "images_combined.pdf", onProgress);
    } else if (toolId === "image_compress") {
      if (!files[0]) throw new Error("Please select an image first.");
      const q = Number(options.quality) || 60;
      res = await convertImageLocally(files[0].uri, files[0].name, "jpg", { quality: q, preset: "small_size" }, onProgress);
    } else if (toolId === "qr_generate") {
      res = await generateQrSvgLocally(String(options.content || ""));
    } else if (toolId === "archive_create") {
      const fmt = normalizeFormat(String(options.target_format || "zip"));
      const archName = String(options.archive_name || "convertx_bundle").replace(/\.(zip|7z|tar\.gz|tar)$/i, "") || "convertx_bundle";
      if (isArchiveModuleAvailable) {
        const outName = `${archName}.${fmt}`;
        const r = await createArchiveNative(
          files.map((f) => f.uri),
          files.map((f) => f.name),
          uniqueOutputUri(outName),
          fmt
        );
        res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: fmt };
      } else {
        res = await createZipArchiveLocally(files, archName, onProgress);
      }
    } else if (toolId === "archive_extract") {
      if (!files[0]) throw new Error("Please select an archive file.");
      const lower = files[0].name.toLowerCase();
      const srcFmt = lower.endsWith(".tar.gz") || lower.endsWith(".tgz")
        ? "tar.gz"
        : normalizeFormat(files[0].name.split(".").pop() || "zip");
      if (isArchiveModuleAvailable && ["zip", "7z", "tar", "tar.gz", "rar"].includes(srcFmt)) {
        const outName = `${primaryStem}_contents.txt`;
        const r = await extractArchiveNative(files[0].uri, uniqueOutputUri(outName), srcFmt, files[0].name);
        res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: "txt" };
      } else {
        res = await inspectAndExtractZipLocally(files[0].uri, files[0].name, onProgress);
      }
    } else if (toolId === "text_to_pdf") {
      const content = String(options.content || "");
      if (!content.trim()) throw new Error("Please enter text or Markdown content.");
      res = await convertTextDocumentLocally(content, "notes.md", "md", "pdf", onProgress);
    } else {
      throw new Error(`Tool "${toolId}" is not available locally.`);
    }

    await verifyOutputExists(res);
    onProgress?.(100, "Done!");

    const completed: ConversionJob = {
      ...job,
      status: "completed",
      progress: 100,
      message: "Completed on device",
      output_file_id: res.uri,
      output_filename: res.filename,
      output_size_bytes: res.sizeBytes,
      target_format: res.format,
      preview_url: res.uri,
      download_url: res.uri,
      completed_at: new Date().toISOString(),
    };
    await saveLocalJob(completed);
    return completed;
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Tool execution failed.";
    const failed: ConversionJob = {
      ...job,
      status: "failed",
      progress: 0,
      message: errMsg,
      error_message: errMsg,
      completed_at: new Date().toISOString(),
    };
    await saveLocalJob(failed);
    throw err;
  } finally {
    unsubPdf();
    unsubMedia();
    unsubArc();
    unsubAi();
  }
}
