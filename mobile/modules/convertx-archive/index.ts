import { EventSubscription, requireOptionalNativeModule } from "expo-modules-core";

export interface ArchiveProgressEvent {
  progress: number;
  message?: string;
}

export interface ArchiveConvertResult {
  uri: string;
  sizeBytes: number;
  extractedDir?: string;
  entryCount?: number;
}

interface NativeConvertXArchive {
  convertArchive(
    inputUri: string,
    outputPath: string,
    sourceFormat: string,
    targetFormat: string
  ): Promise<ArchiveConvertResult>;
  createArchive(
    inputUris: string[],
    inputNames: string[],
    outputPath: string,
    targetFormat: string
  ): Promise<ArchiveConvertResult>;
  extractArchive(
    inputUri: string,
    reportPath: string,
    sourceFormat: string,
    displayName: string
  ): Promise<ArchiveConvertResult>;
  addListener?(eventName: string, listener: (event: ArchiveProgressEvent) => void): EventSubscription;
}

const native = requireOptionalNativeModule<NativeConvertXArchive>("ConvertXArchive");

export const isArchiveModuleAvailable = Boolean(native);

export async function convertArchiveNative(
  inputUri: string,
  outputPath: string,
  sourceFormat: string,
  targetFormat: string
): Promise<ArchiveConvertResult> {
  if (!native) throw new Error("Native archive engine requires the Android APK.");
  return native.convertArchive(inputUri, outputPath, sourceFormat, targetFormat);
}

export async function createArchiveNative(
  inputUris: string[],
  inputNames: string[],
  outputPath: string,
  targetFormat: string
): Promise<ArchiveConvertResult> {
  if (!native) throw new Error("Native archive creation requires the Android APK.");
  return native.createArchive(inputUris, inputNames, outputPath, targetFormat);
}

export async function extractArchiveNative(
  inputUri: string,
  reportPath: string,
  sourceFormat: string,
  displayName: string
): Promise<ArchiveConvertResult> {
  if (!native) throw new Error("Native archive extraction requires the Android APK.");
  return native.extractArchive(inputUri, reportPath, sourceFormat, displayName);
}

export function subscribeArchiveProgress(listener: (event: ArchiveProgressEvent) => void): () => void {
  if (!native || typeof native.addListener !== "function") return () => {};
  const sub = native.addListener("onArchiveProgress", listener);
  return () => sub.remove();
}
