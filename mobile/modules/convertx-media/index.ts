import { EventSubscription, requireOptionalNativeModule } from "expo-modules-core";

export interface MediaProgressEvent {
  progress: number;
  message?: string;
  etaSeconds?: number;
}

export interface MediaProbeResult {
  durationMs: number;
  width: number;
  height: number;
  hasVideo: boolean;
  hasAudio: boolean;
  mimeType: string;
}

export interface MediaConvertResult {
  uri: string;
  sizeBytes: number;
  durationMs?: number;
}

interface NativeConvertXMedia {
  pickOutputDocument(name: string, mimeType: string): Promise<string | null>;
  writeOutputDocument(source: string, destination: string): Promise<void>;
  probeMedia(inputUri: string): Promise<MediaProbeResult>;
  convertVideo(
    inputUri: string,
    outputPath: string,
    options: {
      targetHeight?: number;
      videoBitrate?: number;
      removeAudio?: boolean;
      videoMime?: string;
    }
  ): Promise<MediaConvertResult>;
  extractAudio(inputUri: string, outputPath: string): Promise<MediaConvertResult>;
  audioToMp4(audioUri: string, outputPath: string, title: string): Promise<MediaConvertResult>;
  convertImageAdvanced(
    inputUri: string,
    outputPath: string,
    targetFormat: string,
    quality: number,
    maxWidth: number,
    maxHeight: number
  ): Promise<MediaConvertResult>;
  renderSvg(
    inputUri: string,
    outputPath: string,
    targetFormat: string,
    quality: number,
    maxDimension: number
  ): Promise<MediaConvertResult>;
  videoToGif(
    inputUri: string,
    outputPath: string,
    options: {
      fps?: number;
      maxWidth?: number;
      maxDurationSec?: number;
    }
  ): Promise<MediaConvertResult>;
  convertToWav(inputUri: string, outputPath: string): Promise<MediaConvertResult>;
  convertToFlac(inputUri: string, outputPath: string): Promise<MediaConvertResult>;
  ffmpegVideo(
    inputUri: string,
    outputPath: string,
    options: {
      targetFormat: string;
      preset?: string;
      targetHeight?: number;
      aspectRatio?: string;
      fps?: number;
      videoBitrateKbps?: number;
      audioBitrate?: string;
    }
  ): Promise<MediaConvertResult>;
  ffmpegGifToMp4(inputUri: string, outputPath: string, preset: string): Promise<MediaConvertResult>;
  ffmpegVideoToGif(
    inputUri: string,
    outputPath: string,
    options: {
      fps?: number;
      maxWidth?: number;
      maxDurationSec?: number;
      trimStartSec?: number;
      trimEndSec?: number;
      loopCount?: number;
    }
  ): Promise<MediaConvertResult>;
  ffmpegAudio(
    inputUri: string,
    outputPath: string,
    options: {
      targetFormat: string;
      bitrate?: string;
      sampleRate?: number;
      channels?: number;
      preset?: string;
    }
  ): Promise<MediaConvertResult>;
  ffmpegImage(
    inputUri: string,
    outputPath: string,
    options: {
      targetFormat: string;
      quality?: number;
      maxWidth?: number;
      maxHeight?: number;
    }
  ): Promise<MediaConvertResult>;
  cancelActive(): Promise<boolean>;
  addListener?(eventName: string, listener: (event: MediaProgressEvent) => void): EventSubscription;
}

const native = requireOptionalNativeModule<NativeConvertXMedia>("ConvertXMedia");

export const isMediaModuleAvailable = Boolean(native);

export async function saveOutputDocument(source: string, name: string, mimeType: string): Promise<boolean> {
  if (!native) throw new Error("Saving to an Android folder requires the ConvertX APK.");
  const destination = await native.pickOutputDocument(name, mimeType);
  if (!destination) return false;
  await native.writeOutputDocument(source, destination);
  return true;
}

export async function probeMedia(inputUri: string): Promise<MediaProbeResult> {
  if (!native) throw new Error("Native Media3 module requires the Android app build.");
  return native.probeMedia(inputUri);
}

export async function convertVideoNative(
  inputUri: string,
  outputPath: string,
  options: { targetHeight?: number; videoBitrate?: number; removeAudio?: boolean; videoMime?: string }
): Promise<MediaConvertResult> {
  if (!native) throw new Error("Hardware video conversion requires the Android app build.");
  return native.convertVideo(inputUri, outputPath, options);
}

export async function extractAudioNative(inputUri: string, outputPath: string): Promise<MediaConvertResult> {
  if (!native) throw new Error("Audio extraction requires the Android app build.");
  return native.extractAudio(inputUri, outputPath);
}

export async function audioToMp4Native(
  audioUri: string,
  outputPath: string,
  title: string
): Promise<MediaConvertResult> {
  if (!native) throw new Error("Audio → MP4 requires the Android app build.");
  return native.audioToMp4(audioUri, outputPath, title);
}

export async function convertImageAdvancedNative(
  inputUri: string,
  outputPath: string,
  targetFormat: string,
  quality: number,
  maxWidth = 0,
  maxHeight = 0
): Promise<MediaConvertResult> {
  if (!native) throw new Error("Advanced native image conversion requires the Android app build.");
  return native.convertImageAdvanced(inputUri, outputPath, targetFormat, quality, maxWidth, maxHeight);
}

export async function renderSvgNative(
  inputUri: string,
  outputPath: string,
  targetFormat: string,
  quality = 92,
  maxDimension = 1024
): Promise<MediaConvertResult> {
  if (!native) throw new Error("Native SVG rendering requires the Android app build.");
  return native.renderSvg(inputUri, outputPath, targetFormat, quality, maxDimension);
}

export async function videoToGifNative(
  inputUri: string,
  outputPath: string,
  options: { fps?: number; maxWidth?: number; maxDurationSec?: number } = {}
): Promise<MediaConvertResult> {
  if (!native) throw new Error("Video → GIF conversion requires the Android app build.");
  return native.videoToGif(inputUri, outputPath, options);
}

export async function convertToWavNative(inputUri: string, outputPath: string): Promise<MediaConvertResult> {
  if (!native) throw new Error("Native WAV conversion requires the Android app build.");
  return native.convertToWav(inputUri, outputPath);
}

export async function convertToFlacNative(inputUri: string, outputPath: string): Promise<MediaConvertResult> {
  if (!native) throw new Error("Native FLAC conversion requires the Android app build.");
  return native.convertToFlac(inputUri, outputPath);
}

export async function ffmpegVideoNative(
  inputUri: string,
  outputPath: string,
  options: {
    targetFormat: string;
    preset?: string;
    targetHeight?: number;
    aspectRatio?: string;
    fps?: number;
    videoBitrateKbps?: number;
    audioBitrate?: string;
  }
): Promise<MediaConvertResult> {
  if (!native) throw new Error("FFmpeg video conversion requires the ConvertX Android APK.");
  return native.ffmpegVideo(inputUri, outputPath, options);
}

export async function ffmpegGifToMp4Native(
  inputUri: string,
  outputPath: string,
  preset = "balanced"
): Promise<MediaConvertResult> {
  if (!native) throw new Error("GIF → MP4 requires the ConvertX Android APK.");
  return native.ffmpegGifToMp4(inputUri, outputPath, preset);
}

export async function ffmpegVideoToGifNative(
  inputUri: string,
  outputPath: string,
  options: {
    fps?: number;
    maxWidth?: number;
    maxDurationSec?: number;
    trimStartSec?: number;
    trimEndSec?: number;
    loopCount?: number;
  } = {}
): Promise<MediaConvertResult> {
  if (!native) throw new Error("FFmpeg GIF conversion requires the ConvertX Android APK.");
  return native.ffmpegVideoToGif(inputUri, outputPath, options);
}

export async function ffmpegAudioNative(
  inputUri: string,
  outputPath: string,
  options: {
    targetFormat: string;
    bitrate?: string;
    sampleRate?: number;
    channels?: number;
    preset?: string;
  }
): Promise<MediaConvertResult> {
  if (!native) throw new Error("FFmpeg audio conversion requires the ConvertX Android APK.");
  return native.ffmpegAudio(inputUri, outputPath, options);
}

export async function ffmpegImageNative(
  inputUri: string,
  outputPath: string,
  options: {
    targetFormat: string;
    quality?: number;
    maxWidth?: number;
    maxHeight?: number;
  }
): Promise<MediaConvertResult> {
  if (!native) throw new Error("FFmpeg image conversion requires the ConvertX Android APK.");
  return native.ffmpegImage(inputUri, outputPath, options);
}

export async function cancelMediaConversion(): Promise<void> {
  if (native) {
    await native.cancelActive();
  }
}

export function subscribeMediaProgress(listener: (event: MediaProgressEvent) => void): () => void {
  if (!native || typeof native.addListener !== "function") return () => {};
  const sub = native.addListener("onMediaProgress", listener);
  return () => sub.remove();
}
