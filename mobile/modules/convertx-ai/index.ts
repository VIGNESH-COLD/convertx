import { EventSubscription, requireOptionalNativeModule } from "expo-modules-core";

export interface AiProgressEvent {
  progress: number;
  message?: string;
}

export interface AiModelStatus {
  downloaded: boolean;
  sizeBytes: number;
  modelName: string;
  downloadSizeLabel: string;
}

interface NativeConvertXAi {
  getModelStatus(): Promise<AiModelStatus>;
  downloadModel(): Promise<{ downloaded: boolean; sizeBytes: number }>;
  deleteModel(): Promise<boolean>;
  removeBackground(inputUri: string, outputPath: string): Promise<{ uri: string; sizeBytes: number }>;
  addListener?(eventName: string, listener: (event: AiProgressEvent) => void): EventSubscription;
}

const native = requireOptionalNativeModule<NativeConvertXAi>("ConvertXAi");

export const isAiModuleAvailable = Boolean(native);

export async function getAiModelStatus(): Promise<AiModelStatus> {
  if (!native) {
    return {
      downloaded: false,
      sizeBytes: 0,
      modelName: "U2-Netp (Apache-2.0)",
      downloadSizeLabel: "4.6 MB",
    };
  }
  return native.getModelStatus();
}

export async function downloadAiModel(): Promise<{ downloaded: boolean; sizeBytes: number }> {
  if (!native) throw new Error("On-device AI requires the ConvertX Android APK.");
  return native.downloadModel();
}

export async function deleteAiModel(): Promise<boolean> {
  if (!native) return false;
  return native.deleteModel();
}

export async function removeBackgroundNative(
  inputUri: string,
  outputPath: string
): Promise<{ uri: string; sizeBytes: number }> {
  if (!native) throw new Error("AI background removal requires the ConvertX Android APK.");
  return native.removeBackground(inputUri, outputPath);
}

export function subscribeAiProgress(listener: (event: AiProgressEvent) => void): () => void {
  if (!native || typeof native.addListener !== "function") return () => {};
  const sub = native.addListener("onAiProgress", listener);
  return () => sub.remove();
}
