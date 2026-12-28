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
import {
  convertDocxLocally,
  convertEpubLocally,
  convertLegacyDocLocally,
  convertLegacyPptLocally,
  convertPptxLocally,
  pdfTextToHtmlLocally,
  pdfTextToXlsxLocally,
  pdfToPptxLocally,
  textToDocxLocally,
  textToOdtLocally,
  textToRtfLocally,
} from "@/services/localConverters/officeConverter";
import { validateOutputFile } from "@/services/localConverters/outputValidator";
import { generateQrLocally } from "@/services/localConverters/qrGenerator";
import { saveLocalJob } from "@/services/localDb";
import { emitLocalJobProgress, isLocalJobCancelled } from "@/services/localJobManager";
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
  ffmpegAudioNative,
  ffmpegGifToMp4Native,
  ffmpegImageNative,
  ffmpegVideoNative,
  ffmpegVideoToGifNative,
  isMediaModuleAvailable,
  renderSvgNative,
  subscribeMediaProgress,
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

async function verifyOutputExists(result: LocalConvertResult): Promise<void> {
  if (!result.uri) {
    throw new Error("Conversion produced no output file.");
  }
  const validation = await validateOutputFile(result.uri, result.format);
  if (!validation.valid) {
    throw new Error(validation.reason || `Output validation failed for ${result.format.toUpperCase()}.`);
  }
  if (validation.sizeBytes > 0) {
    result.sizeBytes = validation.sizeBytes;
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

  const reportProgress: ProgressCallback = (pct, msg) => {
    emitLocalJobProgress({
      job_id: jobId,
      status: "processing",
      progress: pct,
      message: msg,
    });
    onProgress?.(pct, msg);
  };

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
  reportProgress(5, "Starting on-device conversion...");

  try {
    if (isLocalJobCancelled(jobId)) {
      throw new Error("Conversion cancelled.");
    }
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
    // === VIDEO (Full FFmpeg 7.1.5: MP4/MKV/AVI/MOV/WebM/GIF + MP3/WAV/AAC/M4A/FLAC/OGG) ===
    else if (["mp4", "mov", "mkv", "webm", "avi"].includes(src)) {
      if (!isMediaModuleAvailable) {
        throw new Error("On-device FFmpeg video conversion requires the ConvertX Android APK.");
      }
      const outName = `${stem}.${tgt}`;
      const outUri = uniqueOutputUri(outName);
      const unsub = subscribeMediaProgress((e) => onProgress?.(e.progress, e.message || "Encoding video..."));
      try {
        if (tgt === "gif") {
          onProgress?.(10, "Encoding high-quality GIF (FFmpeg palettegen)...");
          const rawWidth = options.max_width;
          const maxWidth =
            rawWidth === undefined || rawWidth === null || rawWidth === ""
              ? 400
              : Math.max(0, Math.min(10000, Number(rawWidth) || 0));
          const loopCount = Math.max(0, Math.min(10000, Number(options.loop_count) || 0));
          const trimStartSec = Math.max(0, Number(options.trim_start_sec) || 0);
          const trimEndSec = Math.max(0, Number(options.trim_end_sec) || 0);
          const r = await ffmpegVideoToGifNative(inputUri, outUri, {
            fps: Number(options.fps) || 10,
            maxWidth,
            maxDurationSec: Number(options.max_duration_sec) || 60,
            trimStartSec,
            trimEndSec,
            loopCount,
          });
          res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: "gif" };
        } else if (["mp3", "wav", "aac", "m4a", "flac", "ogg"].includes(tgt)) {
          onProgress?.(10, `Extracting ${tgt.toUpperCase()} audio (FFmpeg)...`);
          const r = await ffmpegAudioNative(inputUri, outUri, {
            targetFormat: tgt,
            bitrate: typeof options.audio_bitrate === "string" ? options.audio_bitrate : "",
            sampleRate: Number(options.sample_rate) || 0,
            channels: Number(options.channels) || 0,
            preset,
          });
          res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: tgt };
        } else {
          onProgress?.(10, `Encoding ${tgt.toUpperCase()} with FFmpeg...`);
          const r = await ffmpegVideoNative(inputUri, outUri, {
            targetFormat: tgt,
            preset,
            targetHeight: resolutionToHeight(options.resolution),
            aspectRatio: typeof options.aspect_ratio === "string" ? options.aspect_ratio : "original",
            fps: Number(options.fps) || 0,
            videoBitrateKbps: Number(options.video_bitrate_kbps) || 0,
            audioBitrate: typeof options.audio_bitrate === "string" ? options.audio_bitrate : "",
          });
          res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: tgt };
        }
      } finally {
        unsub();
      }
    }
    // === AUDIO (Full FFmpeg 7.1.5: MP3/WAV/AAC/FLAC/OGG/M4A + waveform MP4) ===
    else if (["mp3", "wav", "aac", "m4a", "flac", "ogg"].includes(src)) {
      if (!isMediaModuleAvailable) {
        throw new Error("On-device FFmpeg audio conversion requires the ConvertX Android APK.");
      }
      const outName = `${stem}.${tgt}`;
      const outUri = uniqueOutputUri(outName);
      const unsub = subscribeMediaProgress((e) => onProgress?.(e.progress, e.message || "Encoding audio..."));
      try {
        if (tgt === "mp4") {
          onProgress?.(10, "Rendering waveform cover & muxing MP4...");
          const r = await audioToMp4Native(inputUri, outUri, stem.replace(/[_-]+/g, " "));
          res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: "mp4" };
        } else {
          onProgress?.(10, `Converting audio to ${tgt.toUpperCase()} (FFmpeg)...`);
          const r = await ffmpegAudioNative(inputUri, outUri, {
            targetFormat: tgt,
            bitrate: typeof options.audio_bitrate === "string" ? options.audio_bitrate : "",
            sampleRate: Number(options.sample_rate) || 0,
            channels: Number(options.channels) || 0,
            preset,
          });
          res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: tgt };
        }
      } finally {
        unsub();
      }
    }
    // === SVG (AndroidSVG vector rasterization + TIFF/PDF) ===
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
      } else if (tgt === "tiff") {
        onProgress?.(25, "Rendering SVG vector to PNG...");
        const tmpPng = uniqueOutputUri(`${stem}_svg_tmp.png`);
        const rendered = await renderSvgNative(inputUri, tmpPng, "png", 100, maxDim);
        try {
          const outName = `${stem}.tiff`;
          const outUri = uniqueOutputUri(outName);
          const r = await ffmpegImageNative(rendered.uri, outUri, { targetFormat: "tiff", quality: q });
          res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: "tiff" };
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
    // === PDF -> DOCX / DOC / TXT / HTML / RTF / ODT / PPTX / XLSX / PNG / JPG ===
    else if (src === "pdf") {
      if (!isPdfModuleAvailable) {
        throw new Error("Native PDF conversion requires the ConvertX Android APK.");
      }
      const outName = `${stem}.${tgt}`;
      const outUri = uniqueOutputUri(outName);
      const unsubPdf = subscribePdfProgress((e) => reportProgress(e.progress, e.message || "Processing PDF..."));
      try {
        reportProgress(20, `Converting PDF to ${tgt.toUpperCase()}...`);
        if (tgt === "txt") {
          const r = await pdfToTextNative(inputUri, outUri);
          res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: "txt" };
        } else if (tgt === "pptx") {
          res = await pdfToPptxLocally(inputUri, file.original_filename, reportProgress);
        } else if (["docx", "doc", "html", "rtf", "odt", "xlsx"].includes(tgt)) {
          const tmpTxt = uniqueOutputUri(`${stem}_extract.txt`);
          const r = await pdfToTextNative(inputUri, tmpTxt);
          let extracted = "";
          try {
            extracted = await FileSystem.readAsStringAsync(r.uri, { encoding: FileSystem.EncodingType.UTF8 });
          } finally {
            await FileSystem.deleteAsync(r.uri, { idempotent: true });
          }
          if (tgt === "docx") res = await textToDocxLocally(extracted, file.original_filename, "txt", reportProgress);
          else if (tgt === "doc") res = await textToRtfLocally(extracted, file.original_filename, "txt", "doc", reportProgress);
          else if (tgt === "rtf") res = await textToRtfLocally(extracted, file.original_filename, "txt", "rtf", reportProgress);
          else if (tgt === "odt") res = await textToOdtLocally(extracted, file.original_filename, "txt", reportProgress);
          else if (tgt === "xlsx") res = await pdfTextToXlsxLocally(extracted, file.original_filename, reportProgress);
          else res = await pdfTextToHtmlLocally(extracted, file.original_filename);
        } else {
          const r = await pdfToImageNative(inputUri, outUri, tgt === "jpg" ? "jpg" : "png", 0, 150);
          res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: tgt };
        }
      } finally {
        unsubPdf();
      }
    }
    // === OFFICE & EBOOKS (DOCX / DOC / PPTX / PPT / EPUB) ===
    else if (src === "docx") {
      res = await convertDocxLocally(inputUri, file.original_filename, tgt, onProgress);
    } else if (src === "doc") {
      res = await convertLegacyDocLocally(inputUri, file.original_filename, tgt, onProgress);
    } else if (src === "pptx") {
      res = await convertPptxLocally(inputUri, file.original_filename, tgt, onProgress);
    } else if (src === "ppt") {
      res = await convertLegacyPptLocally(inputUri, file.original_filename, tgt, onProgress);
    } else if (src === "epub") {
      res = await convertEpubLocally(inputUri, file.original_filename, tgt, onProgress);
    }
    // === IMAGES (incl. GIF->MP4, AVIF, TIFF, ICO decode/encode) ===
    else if (["jpg", "png", "webp", "bmp", "heic", "avif", "tiff", "gif", "ico"].includes(src)) {
      const q = Number(options.quality) || (preset === "high_quality" ? 95 : preset === "small_size" ? 60 : 82);
      const outName = `${stem}.${tgt}`;
      const outUri = uniqueOutputUri(outName);
      if (src === "gif" && tgt === "mp4") {
        if (!isMediaModuleAvailable) throw new Error("GIF → MP4 requires the ConvertX Android APK.");
        const unsub = subscribeMediaProgress((e) => onProgress?.(e.progress, e.message || "Encoding MP4..."));
        try {
          const r = await ffmpegGifToMp4Native(inputUri, outUri, preset);
          res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: "mp4" };
        } finally {
          unsub();
        }
      } else if ((src === "ico" || src === "avif" || src === "tiff") && tgt === "pdf") {
        if (!isMediaModuleAvailable) throw new Error(`${src.toUpperCase()} → PDF requires the ConvertX Android APK.`);
        const tmpPng = uniqueOutputUri(`${stem}_${src}_tmp.png`);
        const decoded = await ffmpegImageNative(inputUri, tmpPng, { targetFormat: "png", quality: 100 });
        try {
          res = await imagesToPdfLocally([{ uri: decoded.uri, name: `${stem}.png` }], `${stem}.pdf`, onProgress);
        } finally {
          await FileSystem.deleteAsync(decoded.uri, { idempotent: true });
        }
      } else if (src === "avif" && tgt === "ico") {
        if (!isMediaModuleAvailable) throw new Error("AVIF → ICO requires the ConvertX Android APK.");
        const tmpPng = uniqueOutputUri(`${stem}_avif_tmp.png`);
        const decoded = await ffmpegImageNative(inputUri, tmpPng, { targetFormat: "png", quality: 100 });
        try {
          const r = await convertImageAdvancedNative(
            decoded.uri,
            outUri,
            "ico",
            q,
            Number(options.width) || 0,
            Number(options.height) || 0
          );
          res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: "ico" };
        } finally {
          await FileSystem.deleteAsync(decoded.uri, { idempotent: true });
        }
      } else if (
        tgt === "avif" ||
        tgt === "tiff" ||
        src === "avif" ||
        src === "tiff" ||
        (src === "ico" && tgt !== "pdf")
      ) {
        if (!isMediaModuleAvailable) {
          throw new Error(`Native ${tgt.toUpperCase()} conversion requires the ConvertX Android APK.`);
        }
        reportProgress(25, `Encoding ${tgt.toUpperCase()} with FFmpeg...`);
        const r = await ffmpegImageNative(inputUri, outUri, {
          targetFormat: tgt,
          quality: q,
          maxWidth: Number(options.width) || 0,
          maxHeight: Number(options.height) || 0,
        });
        res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: tgt };
      } else if (tgt === "bmp" || tgt === "ico") {
        if (!isMediaModuleAvailable) {
          throw new Error(`Native ${tgt.toUpperCase()} conversion requires the ConvertX Android APK.`);
        }
        reportProgress(30, `Encoding ${tgt.toUpperCase()} natively...`);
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
    // === MARKDOWN / HTML / TXT -> HTML / PDF / TXT / DOCX / RTF / ODT ===
    else if (["md", "txt", "html"].includes(src)) {
      if (tgt === "docx") {
        const rawText = await FileSystem.readAsStringAsync(inputUri, { encoding: FileSystem.EncodingType.UTF8 });
        res = await textToDocxLocally(rawText, file.original_filename, src, onProgress);
      } else if (tgt === "rtf") {
        const rawText = await FileSystem.readAsStringAsync(inputUri, { encoding: FileSystem.EncodingType.UTF8 });
        res = await textToRtfLocally(rawText, file.original_filename, src, "rtf", onProgress);
      } else if (tgt === "odt") {
        const rawText = await FileSystem.readAsStringAsync(inputUri, { encoding: FileSystem.EncodingType.UTF8 });
        res = await textToOdtLocally(rawText, file.original_filename, src, onProgress);
      } else {
        res = await convertTextDocFileLocally(inputUri, file.original_filename, src, tgt, onProgress);
      }
    } else {
      throw new Error(
        `On-device conversion for ${src.toUpperCase()} → ${tgt.toUpperCase()} is not supported yet.`
      );
    }

    await verifyOutputExists(res);
    reportProgress(100, "Conversion complete!");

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
    emitLocalJobProgress({
      job_id: jobId,
      status: "completed",
      progress: 100,
      message: "Completed on device",
      output_file_id: res.uri,
      output_filename: res.filename,
      output_size_bytes: res.sizeBytes,
    });
    return completed;
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "On-device conversion failed.";
    const cancelled = isLocalJobCancelled(jobId) || /cancel/i.test(errMsg);
    const failed: ConversionJob = {
      ...job,
      status: cancelled ? "cancelled" : "failed",
      progress: 0,
      message: errMsg,
      error_message: errMsg,
      completed_at: new Date().toISOString(),
    };
    await saveLocalJob(failed);
    emitLocalJobProgress({
      job_id: jobId,
      status: failed.status,
      progress: 0,
      message: errMsg,
      error_message: errMsg,
    });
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
      const r = await ffmpegVideoNative(files[0].uri, uniqueOutputUri(outName), {
        targetFormat: "mp4",
        preset: "small_size",
        targetHeight: 720,
        videoBitrateKbps: 1500,
        audioBitrate: "96k",
      });
      res = { uri: r.uri, filename: outName, sizeBytes: r.sizeBytes, format: "mp4" };
    } else if (toolId === "images_to_pdf") {
      res = await imagesToPdfLocally(files, "images_combined.pdf", onProgress);
    } else if (toolId === "image_compress") {
      if (!files[0]) throw new Error("Please select an image first.");
      const q = Number(options.quality) || 60;
      res = await convertImageLocally(files[0].uri, files[0].name, "jpg", { quality: q, preset: "small_size" }, onProgress);
    } else if (toolId === "qr_generate") {
      const fmt = String(options.target_format || "svg").toLowerCase();
      const safeFmt = fmt === "png" || fmt === "jpg" ? fmt : "svg";
      res = await generateQrLocally(String(options.content || ""), safeFmt);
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
