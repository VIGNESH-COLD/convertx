import { Feather } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { FilePreviewer } from "@/components/FilePreviewer";
import { GifOptionsCard } from "@/components/GifOptionsCard";
import { AppButton, Card, Chip } from "@/components/UI";
import { useConversion } from "@/context/ConversionContext";
import { useTheme } from "@/context/ThemeContext";
import { getLocalLimitation } from "@/core/capabilities";
import { validateAndRegisterLocalFile } from "@/core/fileValidation";
import { runLocalConversionJob } from "@/services/localConverters";
import { FONT, RADIUS, SPACE } from "@/theme/design";
import { EstimateResponse, PickedLocalFile, UploadedFile } from "@/types/api";
import { formatBytes } from "@/utils/format";
import { parseTimecodeToSeconds } from "@/utils/timecode";

const PRESET_OPTIONS = [
  { id: "small_size", label: "Small file" },
  { id: "balanced", label: "Balanced" },
  { id: "high_quality", label: "High quality" },
] as const;

export default function ConvertScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const {
    selectedFiles,
    addSelectedFiles,
    removeSelectedFile,
    presetFilterSource,
    presetFilterTarget,
    setPresetShortcut,
    advancedSettings,
    setAdvancedSettings,
    setActiveJob,
    refreshHistory,
  } = useConversion();

  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [targetFormat, setTargetFormat] = useState("");
  const [preset, setPreset] = useState<"small_size" | "balanced" | "high_quality">("balanced");
  const [estimate, setEstimate] = useState<EstimateResponse | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [localStatus, setLocalStatus] = useState("");
  const [previewFile, setPreviewFile] = useState<UploadedFile | null>(null);

  const primaryFile = selectedFiles[0];
  const isBatch = selectedFiles.length > 1;

  const compatibleTargets = useMemo(() => {
    if (!selectedFiles.length) return [];
    let common = new Set(selectedFiles[0].compatible_targets);
    for (let i = 1; i < selectedFiles.length; i++) {
      const nextSet = new Set(selectedFiles[i].compatible_targets);
      common = new Set(Array.from(common).filter((x) => nextSet.has(x)));
    }
    return Array.from(common);
  }, [selectedFiles]);

  useEffect(() => {
    if (!compatibleTargets.length) {
      setTargetFormat("");
      return;
    }
    if (presetFilterTarget && compatibleTargets.includes(presetFilterTarget)) {
      setTargetFormat(presetFilterTarget);
    } else if (!targetFormat || !compatibleTargets.includes(targetFormat)) {
      setTargetFormat(compatibleTargets[0]);
    }
  }, [compatibleTargets, presetFilterTarget]);

  const buildOptions = (): Record<string, unknown> => {
    const opts: Record<string, unknown> = {};
    if (!primaryFile) return opts;
    if (primaryFile.category === "image") {
      opts.quality = advancedSettings.quality || 80;
      const w = Number(advancedSettings.width);
      const h = Number(advancedSettings.height);
      if (Number.isFinite(w) && w > 0) opts.width = Math.round(w);
      if (Number.isFinite(h) && h > 0) opts.height = Math.round(h);
    } else if (primaryFile.category === "video") {
      opts.resolution = advancedSettings.resolution;
      opts.aspect_ratio = advancedSettings.aspectRatio;
      if (advancedSettings.fps) opts.fps = Number(advancedSettings.fps);
      if (advancedSettings.videoBitrateKbps) opts.video_bitrate_kbps = Number(advancedSettings.videoBitrateKbps);
      if (advancedSettings.audioBitrate) opts.audio_bitrate = advancedSettings.audioBitrate;
      if (Number(advancedSettings.sampleRate) > 0) opts.sample_rate = Number(advancedSettings.sampleRate);
      if (Number(advancedSettings.channels) > 0) opts.channels = Number(advancedSettings.channels);
      if (targetFormat === "gif") {
        opts.max_duration_sec = Number(advancedSettings.gifDuration) || 60;
        const trimStartSec = parseTimecodeToSeconds(advancedSettings.gifTrimStart);
        const trimEndSec = parseTimecodeToSeconds(advancedSettings.gifTrimEnd);
        if (trimStartSec > 0) opts.trim_start_sec = trimStartSec;
        if (trimEndSec > trimStartSec) opts.trim_end_sec = trimEndSec;
        const trimmedW = advancedSettings.gifWidth.trim();
        opts.max_width = trimmedW === "" ? 0 : Math.max(0, Math.min(10000, Number(trimmedW) || 0));
        const trimmedLoop = advancedSettings.gifLoopCount.trim();
        opts.loop_count = trimmedLoop === "" ? 0 : Math.max(0, Math.min(10000, Number(trimmedLoop) || 0));
      }
    } else if (primaryFile.category === "audio") {
      if (advancedSettings.audioBitrate) opts.audio_bitrate = advancedSettings.audioBitrate;
      if (Number(advancedSettings.sampleRate) > 0) opts.sample_rate = Number(advancedSettings.sampleRate);
      if (Number(advancedSettings.channels) > 0) opts.channels = Number(advancedSettings.channels);
    }
    return opts;
  };

  useEffect(() => {
    if (!primaryFile || !targetFormat) {
      setEstimate(null);
      return;
    }
    const totalInput = selectedFiles.reduce((acc, f) => acc + (f.size_bytes || 0), 0);
    const q = advancedSettings.quality || 80;
    const ratio =
      targetFormat === "webp"
        ? 0.55 * (q / 82)
        : targetFormat === "jpg"
          ? (primaryFile.detected_format === "png" ? 0.35 : 0.85) * (q / 82)
          : targetFormat === "png"
            ? 1.4
            : 1.05;
    setEstimate({
      source_size_bytes: totalInput,
      estimated_output_bytes: totalInput > 0 ? Math.max(256, Math.round(totalInput * ratio)) : null,
      limitation_notice: getLocalLimitation(primaryFile.detected_format, targetFormat),
      supported: true,
    });
  }, [primaryFile?.id, selectedFiles.length, targetFormat, preset, advancedSettings.quality, advancedSettings.resolution]);

  const ingestPickedFiles = async (picked: PickedLocalFile[]) => {
    if (!picked.length) return;
    setUploading(true);
    setError(null);
    const registered: UploadedFile[] = [];
    try {
      for (let i = 0; i < picked.length; i++) {
        const f = picked[i];
        setUploadStatus(`Checking ${f.name} (${i + 1}/${picked.length})...`);
        const meta = await validateAndRegisterLocalFile(f);
        registered.push(meta);
      }
      addSelectedFiles(registered);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load file.";
      setError(msg);
      if (Platform.OS !== "web") Alert.alert("File Error", msg);
    } finally {
      setUploading(false);
      setUploadStatus("");
    }
  };

  const pickDocuments = async (type: string | string[]) => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type,
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets) return;
      await ingestPickedFiles(
        result.assets.map((asset) => ({
          uri: asset.uri,
          name: asset.name,
          size: asset.size,
          mimeType: asset.mimeType,
          webFile: (asset as unknown as { file?: File }).file,
        }))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open file picker.");
    }
  };

  const handlePickDocuments = () => pickDocuments("*/*");

  const handlePickMedia = async () => {
    if (Platform.OS === "android" && Number(Platform.Version) < 30) {
      await pickDocuments(["image/*", "video/*"]);
      return;
    }

    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.All,
        allowsMultipleSelection: true,
        quality: 1,
      });
      if (result.canceled || !result.assets) return;
      await ingestPickedFiles(
        result.assets.map((asset, i) => ({
          uri: asset.uri,
          name: asset.fileName || `media_${Date.now()}_${i}.${asset.type === "video" ? "mp4" : "jpg"}`,
          size: asset.fileSize,
          mimeType: asset.mimeType,
        }))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open photo library.");
    }
  };

  const handleRemove = async (fileId: string) => {
    removeSelectedFile(fileId);
  };

  const handleConvert = async () => {
    if (!primaryFile || !targetFormat) return;
    setSubmitting(true);
    try {
      const options = buildOptions();
      let lastJob = null;
      for (let i = 0; i < selectedFiles.length; i++) {
        const f = selectedFiles[i];
        setLocalStatus(`Converting ${i + 1}/${selectedFiles.length}...`);
        lastJob = await runLocalConversionJob(f, targetFormat, preset, options, (_pct, msg) => {
          setLocalStatus(selectedFiles.length > 1 ? `(${i + 1}/${selectedFiles.length}) ${msg}` : msg);
        });
      }
      if (lastJob) setActiveJob(lastJob);
      await refreshHistory();
      router.push("/result");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to convert file.";
      if (Platform.OS !== "web") Alert.alert("Conversion Error", msg);
      else alert(msg);
      void refreshHistory().catch(() => {});
    } finally {
      setSubmitting(false);
      setLocalStatus("");
    }
  };

  const defaultAdvKind =
    primaryFile?.category === "video" && targetFormat === "gif"
      ? "GIF"
      : primaryFile?.category === "image"
        ? "Image"
        : primaryFile?.category === "audio"
          ? "Audio"
          : "Video";

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={["top"]}>
      <View style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={{
            flexGrow: 1,
            paddingTop: SPACE.pageTop,
            paddingHorizontal: SPACE.pageX,
            paddingBottom: SPACE.pageBottom,
            gap: SPACE.gap,
          }}
          showsVerticalScrollIndicator={false}
        >
          {/* Header Row: ← Convert */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Chip label="←" onPress={() => router.navigate("/(tabs)")} style={{ minWidth: 44 }} />
            <Text style={{ fontFamily: FONT.extrabold, fontSize: 28, lineHeight: 34, color: colors.text }}>
              Convert
            </Text>
          </View>

          {presetFilterSource && presetFilterTarget ? (
            <Card variant="soft" padding={12}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text style={{ fontFamily: FONT.semibold, color: colors.acc, fontSize: 13 }}>
                  Shortcut: {presetFilterSource.toUpperCase()} to {presetFilterTarget.toUpperCase()}
                </Text>
                <TouchableOpacity onPress={() => setPresetShortcut(null, null)} hitSlop={8}>
                  <Feather name="x" size={16} color={colors.acc} />
                </TouchableOpacity>
              </View>
            </Card>
          ) : null}

          {selectedFiles.length === 0 ? (
            <View
              style={{
                backgroundColor: colors.soft,
                borderRadius: RADIUS.hero,
                padding: 22,
                gap: 10,
              }}
            >
              {uploading ? (
                <View style={{ alignItems: "center", gap: 10, paddingVertical: 12 }}>
                  <ActivityIndicator size="large" color={colors.acc} />
                  <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.text }}>
                    {uploadStatus}
                  </Text>
                </View>
              ) : (
                <>
                  <Text style={{ fontFamily: FONT.semibold, fontSize: 20, color: colors.text }}>
                    Choose files to convert
                  </Text>
                  <Text style={{ fontFamily: FONT.regular, fontSize: 12.5, color: colors.mute, lineHeight: 17 }}>
                    PDF, DOCX, DOC, PPTX, PPT, ODT, RTF, EPUB, XLSX, MP4, MKV, AVI, MOV, WebM, GIF, MP3, WAV, FLAC, OGG, AVIF, TIFF, ICO, SVG, ZIP, 7Z, RAR4
                  </Text>
                  <AppButton label="Choose files" onPress={handlePickDocuments} />
                  <AppButton label="Photos and video" variant="chip" onPress={handlePickMedia} />
                </>
              )}
            </View>
          ) : (
            <>
              {/* File Cards with Preview link */}
              {selectedFiles.map((file) => (
                <Card key={file.id}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.text }} numberOfLines={1}>
                        {file.original_filename}
                      </Text>
                      <Text style={{ fontFamily: FONT.regular, fontSize: 12.5, color: colors.mute }}>
                        {formatBytes(file.size_bytes)}
                      </Text>
                    </View>
                    <TouchableOpacity onPress={() => setPreviewFile(file)} style={{ minHeight: 44, justifyContent: "center" }}>
                      <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.acc }}>
                        Preview
                      </Text>
                    </TouchableOpacity>
                  </View>
                </Card>
              ))}

              {/* + Add more files link */}
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <TouchableOpacity onPress={handlePickDocuments} disabled={uploading} style={{ minHeight: 44, justifyContent: "center" }}>
                  <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.acc }}>
                    {uploading ? uploadStatus || "Adding..." : "+ Add more files"}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={handlePickMedia} disabled={uploading} style={{ minHeight: 44, justifyContent: "center" }}>
                  <Text style={{ fontFamily: FONT.semibold, fontSize: 13, color: colors.mute }}>
                    Photos/video
                  </Text>
                </TouchableOpacity>
              </View>

              {error ? (
                <Card variant="soft" padding={12}>
                  <Text style={{ fontFamily: FONT.semibold, fontSize: 13, color: colors.acc }}>{error}</Text>
                </Card>
              ) : null}

              {/* Convert to chips */}
              <Text style={{ fontFamily: FONT.extrabold, fontSize: 15, color: colors.text, marginTop: 6 }}>
                Convert to
              </Text>
              {compatibleTargets.length === 0 ? (
                <Card>
                  <Text style={{ fontFamily: FONT.regular, fontSize: 12.5, color: colors.mute }}>
                    Selected files do not share a compatible output format.
                  </Text>
                </Card>
              ) : (
                <>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    {compatibleTargets.map((fmt) => (
                      <Chip
                        key={fmt}
                        label={fmt.toUpperCase()}
                        active={targetFormat === fmt}
                        onPress={() => setTargetFormat(fmt)}
                      />
                    ))}
                  </View>

                  {/* Quality segmented row */}
                  <Text style={{ fontFamily: FONT.extrabold, fontSize: 15, color: colors.text, marginTop: 6 }}>
                    Quality
                  </Text>
                  <View style={{ flexDirection: "row", gap: SPACE.segGap }}>
                    {PRESET_OPTIONS.map((p) => (
                      <Chip
                        key={p.id}
                        label={p.label}
                        active={preset === p.id}
                        onPress={() => setPreset(p.id)}
                        style={{ flex: 1 }}
                        compact
                      />
                    ))}
                  </View>

                  {/* Inline GIF Options with video preview */}
                  {primaryFile.category === "video" && targetFormat === "gif" ? (
                    <GifOptionsCard
                      videoUri={primaryFile.localUri || primaryFile.preview_url}
                      trimStart={advancedSettings.gifTrimStart}
                      trimEnd={advancedSettings.gifTrimEnd}
                      width={advancedSettings.gifWidth}
                      loopCount={advancedSettings.gifLoopCount}
                      onChangeTrimStart={(gifTrimStart) => setAdvancedSettings({ gifTrimStart })}
                      onChangeTrimEnd={(gifTrimEnd) => setAdvancedSettings({ gifTrimEnd })}
                      onChangeWidth={(gifWidth) => setAdvancedSettings({ gifWidth })}
                      onChangeLoopCount={(gifLoopCount) => setAdvancedSettings({ gifLoopCount })}
                    />
                  ) : null}

                  {/* Advanced settings card row */}
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={() => router.push({ pathname: "/advanced", params: { kind: defaultAdvKind } })}
                  >
                    <Card>
                      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 32 }}>
                        <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.text }}>
                          Advanced settings
                        </Text>
                        <Text style={{ fontFamily: FONT.regular, fontSize: 18, color: colors.mute }}>›</Text>
                      </View>
                    </Card>
                  </TouchableOpacity>

                  {/* Estimated size & limitation note */}
                  <Text style={{ fontFamily: FONT.regular, fontSize: 12.5, color: colors.mute, lineHeight: 17 }}>
                    {estimate?.estimated_output_bytes
                      ? `Estimated total: about ${formatBytes(estimate.estimated_output_bytes)}.`
                      : "Output size calculated on device."}
                    {estimate?.limitation_notice ? ` ${estimate.limitation_notice}` : ""}
                  </Text>

                  {/* Spacer pushing primary CTA to bottom */}
                  <View style={{ flex: 1, minHeight: 8 }} />

                  <AppButton
                    label={
                      submitting
                        ? localStatus || "Converting..."
                        : isBatch
                          ? `Convert ${selectedFiles.length} files to ${targetFormat.toUpperCase()}`
                          : `Convert to ${targetFormat.toUpperCase()}`
                    }
                    loading={submitting}
                    disabled={!targetFormat}
                    onPress={handleConvert}
                  />
                </>
              )}
            </>
          )}
        </ScrollView>
      </View>

      {/* File Preview Modal */}
      <Modal
        visible={Boolean(previewFile)}
        transparent
        animationType="slide"
        onRequestClose={() => setPreviewFile(null)}
      >
        <View style={{ flex: 1, backgroundColor: "rgba(0, 0, 0, 0.4)", justifyContent: "flex-end" }}>
          <View
            style={{
              backgroundColor: colors.card,
              borderTopLeftRadius: RADIUS.hero,
              borderTopRightRadius: RADIUS.hero,
              borderTopWidth: 1,
              borderLeftWidth: 1,
              borderRightWidth: 1,
              borderColor: colors.line,
              padding: 20,
              paddingBottom: 32,
              gap: 12,
            }}
          >
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <Text style={{ fontFamily: FONT.extrabold, fontSize: 16, color: colors.text, flex: 1 }} numberOfLines={1}>
                {previewFile?.original_filename}
              </Text>
              <Chip label="Close" onPress={() => setPreviewFile(null)} />
            </View>
            {previewFile ? (
              <>
                <FilePreviewer
                  localUri={previewFile.localUri}
                  previewPath={previewFile.preview_url}
                  format={previewFile.detected_format}
                  height={240}
                />
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <Text style={{ fontFamily: FONT.regular, fontSize: 12.5, color: colors.mute }}>
                    {`${previewFile.detected_format.toUpperCase()}, ${formatBytes(previewFile.size_bytes)}`}
                  </Text>
                  <TouchableOpacity
                    onPress={() => {
                      const id = previewFile.id;
                      setPreviewFile(null);
                      handleRemove(id);
                    }}
                    style={{ minHeight: 44, justifyContent: "center" }}
                  >
                    <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.bad }}>
                      Remove file
                    </Text>
                  </TouchableOpacity>
                </View>
              </>
            ) : null}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
