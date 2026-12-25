import { EventSubscription, requireOptionalNativeModule } from "expo-modules-core";

export interface PdfProgressEvent {
  progress: number;
  message?: string;
}

export interface PdfConvertResult {
  uri: string;
  sizeBytes: number;
  format?: string;
}

interface NativeConvertXPdf {
  getPageCount(inputUri: string): Promise<number>;
  pdfToText(inputUri: string, outputPath: string): Promise<PdfConvertResult>;
  pdfToImage(
    inputUri: string,
    outputPath: string,
    format: string,
    pageIndex: number,
    dpi: number
  ): Promise<PdfConvertResult>;
  pdfToImagesZip(
    inputUri: string,
    outputPath: string,
    format: string,
    dpi: number
  ): Promise<PdfConvertResult>;
  mergePdfs(inputUris: string[], outputPath: string): Promise<PdfConvertResult>;
  splitPdf(inputUri: string, outputPath: string, pageRange: string): Promise<PdfConvertResult>;
  compressPdf(inputUri: string, outputPath: string, level: string): Promise<PdfConvertResult>;
  protectPdf(inputUri: string, outputPath: string, password: string): Promise<PdfConvertResult>;
  unlockPdf(inputUri: string, outputPath: string, password: string): Promise<PdfConvertResult>;
  ocrPdf(inputUri: string, outputPath: string, language: string): Promise<PdfConvertResult>;
  ocrImage(inputUri: string, outputPath: string, language: string): Promise<PdfConvertResult>;
  getAvailableOcrLanguages(): Promise<string[]>;
  cancelOcr(): Promise<boolean>;
  addListener?(eventName: string, listener: (event: PdfProgressEvent) => void): EventSubscription;
}

const native = requireOptionalNativeModule<NativeConvertXPdf>("ConvertXPdf");

export const isPdfModuleAvailable = Boolean(native);

export async function getPdfPageCount(inputUri: string): Promise<number> {
  if (!native) throw new Error("Native PDF engine requires the Android app build.");
  return native.getPageCount(inputUri);
}

export async function pdfToTextNative(inputUri: string, outputPath: string): Promise<PdfConvertResult> {
  if (!native) throw new Error("PDF → TXT requires the Android app build.");
  return native.pdfToText(inputUri, outputPath);
}

export async function ocrPdfNative(
  inputUri: string,
  outputPath: string,
  language = "eng"
): Promise<PdfConvertResult> {
  if (!native) throw new Error("Offline OCR requires the Android app build.");
  return native.ocrPdf(inputUri, outputPath, language);
}

export async function ocrImageNative(
  inputUri: string,
  outputPath: string,
  language = "eng"
): Promise<PdfConvertResult> {
  if (!native) throw new Error("Offline image OCR requires the Android app build.");
  return native.ocrImage(inputUri, outputPath, language);
}

export async function getAvailableOcrLanguages(): Promise<string[]> {
  if (!native) return [];
  return native.getAvailableOcrLanguages();
}

export async function cancelOcrNative(): Promise<boolean> {
  if (!native) return false;
  return native.cancelOcr();
}

export async function pdfToImageNative(
  inputUri: string,
  outputPath: string,
  format: "png" | "jpg",
  pageIndex = 0,
  dpi = 150
): Promise<PdfConvertResult> {
  if (!native) throw new Error("PDF → Image requires the Android app build.");
  return native.pdfToImage(inputUri, outputPath, format, pageIndex, dpi);
}

export async function pdfToImagesZipNative(
  inputUri: string,
  outputPath: string,
  format: "png" | "jpg",
  dpi = 150
): Promise<PdfConvertResult> {
  if (!native) throw new Error("PDF → Images ZIP requires the Android app build.");
  return native.pdfToImagesZip(inputUri, outputPath, format, dpi);
}

export async function mergePdfsNative(inputUris: string[], outputPath: string): Promise<PdfConvertResult> {
  if (!native) throw new Error("PDF merge requires the Android app build.");
  return native.mergePdfs(inputUris, outputPath);
}

export async function splitPdfNative(
  inputUri: string,
  outputPath: string,
  pageRange: string
): Promise<PdfConvertResult> {
  if (!native) throw new Error("PDF split requires the Android app build.");
  return native.splitPdf(inputUri, outputPath, pageRange);
}

export async function compressPdfNative(
  inputUri: string,
  outputPath: string,
  level: "low" | "medium" | "high"
): Promise<PdfConvertResult> {
  if (!native) throw new Error("PDF compression requires the Android app build.");
  return native.compressPdf(inputUri, outputPath, level);
}

export async function protectPdfNative(
  inputUri: string,
  outputPath: string,
  password: string
): Promise<PdfConvertResult> {
  if (!native) throw new Error("PDF password protection requires the Android app build.");
  return native.protectPdf(inputUri, outputPath, password);
}

export async function unlockPdfNative(
  inputUri: string,
  outputPath: string,
  password: string
): Promise<PdfConvertResult> {
  if (!native) throw new Error("PDF unlock requires the Android app build.");
  return native.unlockPdf(inputUri, outputPath, password);
}

export function subscribePdfProgress(listener: (event: PdfProgressEvent) => void): () => void {
  if (!native || typeof native.addListener !== "function") return () => {};
  const sub = native.addListener("onPdfProgress", listener);
  return () => sub.remove();
}
