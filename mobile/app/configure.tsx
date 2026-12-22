import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Modal,
  Platform,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import { FormatBadge } from "@/components/Brand";
import { FilePreviewer } from "@/components/FilePreviewer";
import { AppButton, AppInput, Card, Chip } from "@/components/UI";
import { useConversion } from "@/context/ConversionContext";
import { getLocalLimitation } from "@/core/capabilities";
import {
  estimateConversion,
  startBatchConversion,
  startConversion,
} from "@/services/api";
import { runLocalConversionJob } from "@/services/localConverters";
import { COLORS, FONT, RADIUS, SPACE } from "@/theme/design";
import { EstimateResponse } from "@/types/api";
import { formatBytes } from "@/utils/format";

export default function ConfigureScreen() {
  const router = useRouter();
  const {
    engineMode,
    capabilities,
    selectedFiles,
    presetFilterTarget,
    setActiveJob,
    refreshHistory,
  } = useConversion();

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

  const [targetFormat, setTargetFormat] = useState<string>("");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [preset, setPreset] = useState<"high_quality" | "balanced" | "small_size">("balanced");
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [quality, setQuality] = useState("82");
  const [width, setWidth] = useState("");
  const [height, setHeight] = useState("");
  const [resolution, setResolution] = useState("original");
  const [aspectRatio, setAspectRatio] = useState("original");
  const [fps, setFps] = useState("");
  const [videoBitrateKbps, setVideoBitrateKbps] = useState("");
  const [audioBitrate, setAudioBitrate] = useState("192k");
  const [sampleRate, setSampleRate] = useState("0");
  const [audioChannels, setAudioChannels] = useState("0");
  const [gifDuration, setGifDuration] = useState("10");

  const [estimate, setEstimate] = useState<EstimateResponse | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [localStatus, setLocalStatus] = useState("");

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
      opts.quality = Number(quality) || 82;
      if (width) opts.width = Number(width);
      if (height) opts.height = Number(height);
    } else if (primaryFile.category === "video") {
      opts.resolution = resolution;
      opts.aspect_ratio = aspectRatio;
      if (fps) opts.fps = Number(fps);
      if (videoBitrateKbps) opts.video_bitrate_kbps = Number(videoBitrateKbps);
      if (audioBitrate) opts.audio_bitrate = audioBitrate;
      if (Number(sampleRate) > 0) opts.sample_rate = Number(sampleRate);
      if (Number(audioChannels) > 0) opts.channels = Number(audioChannels);
      if (targetFormat === "gif") {
        opts.max_duration_sec = Number(gifDuration) || 10;
      }
    } else if (primaryFile.category === "audio") {
      if (audioBitrate) opts.audio_bitrate = audioBitrate;
      if (Number(sampleRate) > 0) opts.sample_rate = Number(sampleRate);
      if (Number(audioChannels) > 0) opts.channels = Number(audioChannels);
    }
    return opts;
  };

  useEffect(() => {
    if (!primaryFile || !targetFormat) return;
    if (engineMode === "local") {
      const q = Number(quality) || 82;
      const ratio =
        targetFormat === "webp"
          ? 0.55 * (q / 82)
          : targetFormat === "jpg"
            ? (primaryFile.detected_format === "png" ? 0.35 : 0.85) * (q / 82)
            : targetFormat === "png"
              ? 1.4
              : 1.05;
      setEstimate({
        source_size_bytes: primaryFile.size_bytes,
        estimated_output_bytes: primaryFile.size_bytes > 0 ? Math.max(256, Math.round(primaryFile.size_bytes * ratio)) : null,
        limitation_notice: getLocalLimitation(primaryFile.detected_format, targetFormat),
        supported: true,
      });
      return;
    }

    let active = true;
    estimateConversion({
      source_file_id: primaryFile.id,
      target_format: targetFormat,
      preset,
      options: buildOptions(),
    })
      .then((res) => {
        if (active) setEstimate(res);
      })
      .catch(() => {
        if (active) setEstimate(null);
      });
    return () => {
      active = false;
    };
  }, [engineMode, primaryFile?.id, targetFormat, preset, quality, resolution]);

  if (!primaryFile) {
    return (
      <View style={{ flex: 1, backgroundColor: COLORS.bg, alignItems: "center", justifyContent: "center", padding: 24 }}>
        <Card padding={24} style={{ width: "100%", alignItems: "center", gap: 12 }}>
          <Text style={{ fontFamily: FONT.bold, color: COLORS.text, fontSize: 16 }}>No file selected</Text>
          <AppButton label="Select a file" onPress={() => router.replace("/(tabs)/convert")} />
        </Card>
      </View>
    );
  }

  const handleConvert = async () => {
    if (!targetFormat) return;
    setSubmitting(true);
    try {
      const options = buildOptions();
      if (engineMode === "local") {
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
        router.replace("/result");
        return;
      }

      if (isBatch) {
        const batch = await startBatchConversion({
          items: selectedFiles.map((f) => ({
            source_file_id: f.id,
            target_format: targetFormat,
            options,
          })),
          preset,
          label: `Batch to ${targetFormat.toUpperCase()}`,
        });
        if (batch.jobs[0]) setActiveJob(batch.jobs[0]);
      } else {
        const job = await startConversion({
          source_file_id: primaryFile.id,
          target_format: targetFormat,
          preset,
          options,
        });
        setActiveJob(job);
      }
      refreshHistory();
      router.replace("/progress");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to convert file.";
      if (Platform.OS !== "web") Alert.alert("Conversion Error", msg);
      else alert(msg);
    } finally {
      setSubmitting(false);
      setLocalStatus("");
    }
  };

  const presets = capabilities.presets;
  const resolutions = capabilities.video_resolutions;
  const aspectRatios = capabilities.aspect_ratios;

  return (
    <View style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: SPACE.screenX,
          paddingTop: 12,
          paddingBottom: 36,
          gap: SPACE.gap,
        }}
        showsVerticalScrollIndicator={false}
      >
        {!isBatch ? (
          <FilePreviewer
            localUri={primaryFile.localUri}
            previewPath={primaryFile.preview_url}
            format={primaryFile.detected_format}
            height={160}
          />
        ) : null}

        {/* Source -> Target Card Pair */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Card padding={14} style={{ flex: 1, alignItems: "center", gap: 6 }}>
            <Text style={{ fontFamily: FONT.regular, fontSize: 12, color: COLORS.muted }}>
              {isBatch ? `Source (${selectedFiles.length})` : "Source"}
            </Text>
            <FormatBadge format={primaryFile.detected_format} size="lg" />
            <Text style={{ fontFamily: FONT.regular, fontSize: 12, color: COLORS.muted }}>
              {formatBytes(primaryFile.size_bytes)}
            </Text>
          </Card>

          <Feather name="arrow-right" size={18} color={COLORS.primary} />

          <TouchableOpacity
            style={{ flex: 1 }}
            activeOpacity={0.85}
            disabled={compatibleTargets.length === 0}
            onPress={() => setSheetOpen(true)}
          >
            <Card variant="soft" padding={14} style={{ alignItems: "center", gap: 6, borderColor: COLORS.primary }}>
              <Text style={{ fontFamily: FONT.semibold, fontSize: 12, color: COLORS.primary }}>
                Target ▾
              </Text>
              {targetFormat ? (
                <FormatBadge format={targetFormat} size="lg" />
              ) : (
                <Text style={{ fontFamily: FONT.semibold, fontSize: 13, color: COLORS.warning }}>None</Text>
              )}
              <Text style={{ fontFamily: FONT.regular, fontSize: 12, color: COLORS.primary }}>
                Tap to change
              </Text>
            </Card>
          </TouchableOpacity>
        </View>

        {/* File Name Card */}
        <Card padding={14} paddingVertical={12}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Feather name="file" size={15} color={COLORS.primary} />
            <Text style={{ flex: 1, fontFamily: FONT.semibold, color: COLORS.text, fontSize: 13 }} numberOfLines={1}>
              {isBatch ? `${primaryFile.original_filename} + ${selectedFiles.length - 1} more` : primaryFile.original_filename}
            </Text>
            <Text style={{ fontFamily: FONT.semibold, color: COLORS.primary, fontSize: 12 }}>
              {engineMode === "local" ? "On-device" : "Cloud"}
            </Text>
          </View>
        </Card>

        {compatibleTargets.length === 0 ? (
          <Card variant="warning" padding={16}>
            <View style={{ gap: 6 }}>
              <Text style={{ fontFamily: FONT.bold, color: COLORS.warning, fontSize: 14 }}>
                Format not available on device yet
              </Text>
              <Text style={{ fontFamily: FONT.regular, color: COLORS.muted, fontSize: 12, lineHeight: 17 }}>
                {engineMode === "local"
                  ? `On-device ${primaryFile.detected_format.toUpperCase()} conversion is not yet supported locally. Switch to Optional cloud in Settings for desktop formats.`
                  : "Selected files do not share a common supported output format."}
              </Text>
            </View>
          </Card>
        ) : (
          <>
            <Text style={{ fontFamily: FONT.bold, fontSize: 15, color: COLORS.text }}>Output format</Text>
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

            <Text style={{ fontFamily: FONT.bold, fontSize: 15, color: COLORS.text }}>Quality preset</Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {presets.map((p) => {
                const active = preset === p.id;
                return (
                  <TouchableOpacity
                    key={p.id}
                    style={{ flex: 1 }}
                    activeOpacity={0.85}
                    onPress={() => setPreset(p.id)}
                  >
                    <Card
                      variant={active ? "soft" : "surface"}
                      padding={10}
                      style={{
                        borderColor: active ? COLORS.primary : COLORS.border,
                        minHeight: 64,
                        justifyContent: "center",
                      }}
                    >
                      <Text
                        style={{
                          fontFamily: FONT.semibold,
                          fontSize: 13,
                          color: active ? COLORS.primary : COLORS.text,
                        }}
                        numberOfLines={1}
                      >
                        {p.label}
                      </Text>
                      <Text
                        style={{ fontFamily: FONT.regular, fontSize: 11, color: COLORS.muted, marginTop: 2 }}
                        numberOfLines={2}
                      >
                        {p.description}
                      </Text>
                    </Card>
                  </TouchableOpacity>
                );
              })}
            </View>

            {["image", "video", "audio"].includes(primaryFile.category) ? (
              <Card padding={14}>
                <TouchableOpacity
                  onPress={() => setShowAdvanced((v) => !v)}
                  style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 32 }}
                >
                  <Text style={{ fontFamily: FONT.bold, color: COLORS.text, fontSize: 14 }}>Advanced settings</Text>
                  <Feather name={showAdvanced ? "chevron-up" : "chevron-down"} size={18} color={COLORS.muted} />
                </TouchableOpacity>

                {showAdvanced && primaryFile.category === "image" ? (
                  <View style={{ gap: 10, marginTop: 12 }}>
                    <Text style={{ fontFamily: FONT.regular, color: COLORS.muted, fontSize: 12 }}>Quality (15 – 100)</Text>
                    <AppInput value={quality} onChangeText={setQuality} keyboardType="numeric" />
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      <View style={{ flex: 1, gap: 4 }}>
                        <Text style={{ fontFamily: FONT.regular, color: COLORS.muted, fontSize: 12 }}>Width (px)</Text>
                        <AppInput value={width} onChangeText={setWidth} placeholder="Auto" keyboardType="numeric" />
                      </View>
                      <View style={{ flex: 1, gap: 4 }}>
                        <Text style={{ fontFamily: FONT.regular, color: COLORS.muted, fontSize: 12 }}>Height (px)</Text>
                        <AppInput value={height} onChangeText={setHeight} placeholder="Auto" keyboardType="numeric" />
                      </View>
                    </View>
                  </View>
                ) : null}

                {showAdvanced && primaryFile.category === "video" ? (
                  <View style={{ gap: 12, marginTop: 12 }}>
                    <Text style={{ fontFamily: FONT.regular, color: COLORS.muted, fontSize: 12 }}>Resolution (FFmpeg)</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                      {resolutions.map((r) => (
                        <Chip key={r.id} label={r.label} active={resolution === r.id} onPress={() => setResolution(r.id)} />
                      ))}
                    </ScrollView>
                    <Text style={{ fontFamily: FONT.regular, color: COLORS.muted, fontSize: 12 }}>Aspect ratio</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                      {aspectRatios.map((ar) => (
                        <Chip key={ar} label={ar} active={aspectRatio === ar} onPress={() => setAspectRatio(ar)} />
                      ))}
                    </ScrollView>
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      <View style={{ flex: 1, gap: 4 }}>
                        <Text style={{ fontFamily: FONT.regular, color: COLORS.muted, fontSize: 12 }}>FPS</Text>
                        <AppInput value={fps} onChangeText={setFps} placeholder="Original" keyboardType="numeric" />
                      </View>
                      <View style={{ flex: 1, gap: 4 }}>
                        <Text style={{ fontFamily: FONT.regular, color: COLORS.muted, fontSize: 12 }}>Video kbps</Text>
                        <AppInput value={videoBitrateKbps} onChangeText={setVideoBitrateKbps} placeholder="Auto" keyboardType="numeric" />
                      </View>
                    </View>
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      <View style={{ flex: 1, gap: 4 }}>
                        <Text style={{ fontFamily: FONT.regular, color: COLORS.muted, fontSize: 12 }}>Audio bitrate</Text>
                        <AppInput value={audioBitrate} onChangeText={setAudioBitrate} placeholder="128k" />
                      </View>
                    </View>
                    {targetFormat === "gif" ? (
                      <View style={{ gap: 6 }}>
                        <Text style={{ fontFamily: FONT.regular, color: COLORS.muted, fontSize: 12 }}>Max GIF duration</Text>
                        <View style={{ flexDirection: "row", gap: 8 }}>
                          {["5", "10", "15"].map((sec) => (
                            <Chip
                              key={sec}
                              label={`${sec}s`}
                              active={gifDuration === sec}
                              onPress={() => setGifDuration(sec)}
                              style={{ flex: 1 }}
                            />
                          ))}
                        </View>
                      </View>
                    ) : null}
                  </View>
                ) : null}

                {showAdvanced && primaryFile.category === "audio" ? (
                  <View style={{ gap: 12, marginTop: 12 }}>
                    <View style={{ gap: 4 }}>
                      <Text style={{ fontFamily: FONT.regular, color: COLORS.muted, fontSize: 12 }}>Audio bitrate (e.g. 128k, 192k, 320k)</Text>
                      <AppInput value={audioBitrate} onChangeText={setAudioBitrate} placeholder="192k" />
                    </View>
                    <Text style={{ fontFamily: FONT.regular, color: COLORS.muted, fontSize: 12 }}>Sample rate</Text>
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      {[
                        { label: "Auto", val: "0" },
                        { label: "44.1 kHz", val: "44100" },
                        { label: "48 kHz", val: "48000" },
                      ].map((sr) => (
                        <Chip
                          key={sr.val}
                          label={sr.label}
                          active={sampleRate === sr.val}
                          onPress={() => setSampleRate(sr.val)}
                          style={{ flex: 1 }}
                        />
                      ))}
                    </View>
                    <Text style={{ fontFamily: FONT.regular, color: COLORS.muted, fontSize: 12 }}>Channels</Text>
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      {[
                        { label: "Auto", val: "0" },
                        { label: "Mono", val: "1" },
                        { label: "Stereo", val: "2" },
                      ].map((ch) => (
                        <Chip
                          key={ch.val}
                          label={ch.label}
                          active={audioChannels === ch.val}
                          onPress={() => setAudioChannels(ch.val)}
                          style={{ flex: 1 }}
                        />
                      ))}
                    </View>
                  </View>
                ) : null}
              </Card>
            ) : null}

            {estimate ? (
              <Card padding={14}>
                <View style={{ gap: 8 }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                    <Text style={{ fontFamily: FONT.regular, color: COLORS.muted, fontSize: 13 }}>
                      Estimated output size
                    </Text>
                    <Text style={{ fontFamily: FONT.bold, color: COLORS.primary, fontSize: 14 }}>
                      {estimate.estimated_output_bytes
                        ? `~${formatBytes(estimate.estimated_output_bytes)}`
                        : "Calculated on output"}
                    </Text>
                  </View>
                  {estimate.limitation_notice ? (
                    <Card variant="warning" padding={10}>
                      <Text style={{ fontFamily: FONT.regular, color: COLORS.warning, fontSize: 12, lineHeight: 16 }}>
                        {estimate.limitation_notice}
                      </Text>
                    </Card>
                  ) : null}
                </View>
              </Card>
            ) : null}

            <AppButton
              label={
                submitting
                  ? localStatus || "Converting..."
                  : isBatch
                    ? `Convert ${selectedFiles.length} files to ${targetFormat.toUpperCase()}`
                    : `Convert to ${targetFormat.toUpperCase()}`
              }
              variant="primary"
              loading={submitting}
              disabled={!targetFormat}
              onPress={handleConvert}
            />
          </>
        )}
      </ScrollView>

      {/* Output Format Bottom Sheet */}
      <Modal visible={sheetOpen} transparent animationType="slide" onRequestClose={() => setSheetOpen(false)}>
        <View style={{ flex: 1, backgroundColor: "rgba(20, 32, 27, 0.35)", justifyContent: "flex-end" }}>
          <View
            style={{
              backgroundColor: COLORS.surface,
              borderTopLeftRadius: RADIUS.card,
              borderTopRightRadius: RADIUS.card,
              borderTopWidth: 1,
              borderLeftWidth: 1,
              borderRightWidth: 1,
              borderColor: COLORS.border,
              padding: 20,
              paddingBottom: 32,
              gap: 14,
            }}
          >
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ fontFamily: FONT.bold, fontSize: 18, color: COLORS.text }}>Choose output format</Text>
              <TouchableOpacity
                onPress={() => setSheetOpen(false)}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: RADIUS.button,
                  backgroundColor: COLORS.soft,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Feather name="x" size={18} color={COLORS.primary} />
              </TouchableOpacity>
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {compatibleTargets.map((fmt) => (
                <Chip
                  key={fmt}
                  label={fmt.toUpperCase()}
                  active={targetFormat === fmt}
                  onPress={() => {
                    setTargetFormat(fmt);
                    setSheetOpen(false);
                  }}
                />
              ))}
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
