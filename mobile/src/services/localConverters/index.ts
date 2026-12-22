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
import { generateQrSvgLocally } from "@/services/localConverters/qrGenerator";
import { saveLocalJob } from "@/services/localDb";
import { checkFreeDiskSpace } from "@/services/localStorage";
import { ConversionJob, UploadedFile } from "@/types/api";

export type ProgressCallback = (pct: number, msg: string) => void;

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
  const src = normalizeFormat(file.detected_format);
  const tgt = normalizeFormat(targetFormat);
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

    if (["jpg", "png", "webp", "bmp", "heic", "gif"].includes(src)) {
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
    } else if (["json", "xml", "csv", "xlsx"].includes(src)) {
      res = await convertDataOrSpreadsheetLocally(inputUri, file.original_filename, src, tgt, onProgress);
    } else if (["md", "txt", "html"].includes(src)) {
      res = await convertTextDocFileLocally(inputUri, file.original_filename, src, tgt, onProgress);
    } else {
      throw new Error(`On-device conversion for ${src.toUpperCase()} → ${tgt.toUpperCase()} is scheduled for Phase 2 (or connect an optional backend in Settings).`);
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

  const job: ConversionJob = {
    id: jobId,
    operation: toolId,
    source_filename: sourceLabel,
    source_format: files[0]?.name.split(".").pop()?.toLowerCase() || "text",
    target_format: toolId === "qr_generate" ? "svg" : toolId === "archive_create" ? "zip" : toolId === "archive_extract" ? "txt" : "pdf",
    status: "processing",
    progress: 10,
    message: "Running tool on device...",
    created_at: nowIso,
    started_at: nowIso,
  };
  await saveLocalJob(job);

  try {
    let res: LocalConvertResult;
    if (toolId === "images_to_pdf") {
      res = await imagesToPdfLocally(files, "images_combined.pdf", onProgress);
    } else if (toolId === "image_compress") {
      if (!files[0]) throw new Error("Please select an image first.");
      const q = Number(options.quality) || 60;
      res = await convertImageLocally(files[0].uri, files[0].name, "jpg", { quality: q, preset: "small_size" }, onProgress);
    } else if (toolId === "qr_generate") {
      res = await generateQrSvgLocally(String(options.content || ""));
    } else if (toolId === "archive_create") {
      res = await createZipArchiveLocally(files, String(options.archive_name || "convertx_bundle"), onProgress);
    } else if (toolId === "archive_extract") {
      if (!files[0]) throw new Error("Please select a ZIP file.");
      res = await inspectAndExtractZipLocally(files[0].uri, files[0].name, onProgress);
    } else if (toolId === "text_to_pdf") {
      const content = String(options.content || "");
      if (!content.trim()) throw new Error("Please enter text or Markdown content.");
      res = await convertTextDocumentLocally(content, "notes.md", "md", "pdf", onProgress);
    } else {
      throw new Error(`Tool "${toolId}" is not available locally yet.`);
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
  }
}
