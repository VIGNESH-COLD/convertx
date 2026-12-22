import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import { FormatBadge } from "@/components/Brand";
import { getLocalLimitation } from "@/core/capabilities";
import { useConversion } from "@/context/ConversionContext";
import { useTheme } from "@/context/ThemeContext";
import {
  estimateConversion,
  startBatchConversion,
  startConversion,
} from "@/services/api";
import { runLocalConversionJob } from "@/services/localConverters";
import { EstimateResponse } from "@/types/api";
import { formatBytes } from "@/utils/format";

export default function ConfigureScreen() {
  const router = useRouter();
  const { colors } = useTheme();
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

  // Compute common strictly compatible target formats across selected files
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
  const [preset, setPreset] = useState<"high_quality" | "balanced" | "small_size">("balanced");
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [quality, setQuality] = useState("82");
  const [width, setWidth] = useState("");
  const [height, setHeight] = useState("");
  const [resolution, setResolution] = useState("original");
  const [aspectRatio, setAspectRatio] = useState("original");
  const [fps, setFps] = useState("");
  const [audioBitrate, setAudioBitrate] = useState("192k");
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
      if (audioBitrate) opts.audio_bitrate = audioBitrate;
      if (targetFormat === "gif") {
        opts.max_duration_sec = Number(gifDuration) || 10;
      }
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
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 }}>
        <Feather name="upload" size={32} color={colors.muted} />
        <Text style={{ color: colors.text, fontSize: 16, fontWeight: "700" }}>No file selected</Text>
        <TouchableOpacity
          onPress={() => router.replace("/(tabs)/convert")}
          style={{ backgroundColor: colors.primary, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 12 }}
        >
          <Text style={{ color: "#FFF", fontWeight: "700" }}>Select a File</Text>
        </TouchableOpacity>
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
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: 20, gap: 18, paddingBottom: 40 }}
    >
      {/* Source File Summary */}
      <View
        style={{
          backgroundColor: colors.card,
          borderRadius: 18,
          borderWidth: 1,
          borderColor: colors.border,
          padding: 16,
          gap: 8,
        }}
      >
        <Text style={{ fontSize: 12, fontWeight: "700", color: colors.muted, letterSpacing: 0.6 }}>
          {isBatch ? `BATCH SOURCE (${selectedFiles.length} FILES)` : "DETECTED SOURCE FILE"}
        </Text>
        <Text style={{ fontSize: 16, fontWeight: "700", color: colors.text }} numberOfLines={1}>
          {isBatch ? `${primaryFile.original_filename} + ${selectedFiles.length - 1} more` : primaryFile.original_filename}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <FormatBadge format={primaryFile.detected_format} category={primaryFile.category} />
          <Text style={{ fontSize: 13, color: colors.muted }}>{formatBytes(primaryFile.size_bytes)}</Text>
          <Text style={{ fontSize: 11, color: colors.secondary }}>
            {engineMode === "local" ? "On-Device" : `Verified via ${primaryFile.detection_method || "signature"}`}
          </Text>
        </View>
      </View>

      {/* Compatible Target Formats */}
      <View style={{ gap: 10 }}>
        <Text style={{ fontSize: 16, fontWeight: "700", color: colors.text }}>Convert To</Text>
        {compatibleTargets.length === 0 ? (
          <View style={{ backgroundColor: "#F59E0B1A", borderRadius: 14, padding: 14, gap: 4 }}>
            <Text style={{ color: colors.warning, fontWeight: "700", fontSize: 13 }}>
              Format not available on device yet
            </Text>
            <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 17 }}>
              {engineMode === "local"
                ? `On-device ${primaryFile.detected_format.toUpperCase()} conversion is not yet supported locally (e.g. RAR/DOC/PPTX/ODT). Switch to Optional Cloud Backend in Settings for legacy desktop formats.`
                : "Selected files do not share a common supported output format."}
            </Text>
          </View>
        ) : (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            {compatibleTargets.map((fmt) => {
              const selected = targetFormat === fmt;
              return (
                <TouchableOpacity
                  key={fmt}
                  onPress={() => setTargetFormat(fmt)}
                  style={{
                    paddingHorizontal: 16,
                    paddingVertical: 11,
                    borderRadius: 14,
                    backgroundColor: selected ? colors.primary : colors.card,
                    borderWidth: 1.5,
                    borderColor: selected ? colors.primary : colors.border,
                    minWidth: 74,
                    alignItems: "center",
                  }}
                >
                  <Text style={{ color: selected ? "#FFFFFF" : colors.text, fontWeight: "700", fontSize: 13 }}>
                    {fmt.toUpperCase()}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </View>

      {/* Smart Presets */}
      <View style={{ gap: 10 }}>
        <Text style={{ fontSize: 16, fontWeight: "700", color: colors.text }}>Smart Preset</Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {presets.map((p) => {
            const active = preset === p.id;
            return (
              <TouchableOpacity
                key={p.id}
                onPress={() => {
                  setPreset(p.id);
                  if (p.id === "high_quality") setQuality("95");
                  else if (p.id === "balanced") setQuality("82");
                  else setQuality("58");
                }}
                style={{
                  flex: 1,
                  backgroundColor: active ? `${colors.primary}1C` : colors.card,
                  borderRadius: 14,
                  borderWidth: 1.5,
                  borderColor: active ? colors.primary : colors.border,
                  padding: 12,
                  gap: 3,
                }}
              >
                <Text style={{ color: active ? colors.primary : colors.text, fontWeight: "700", fontSize: 12 }}>
                  {p.label}
                </Text>
                <Text style={{ color: colors.muted, fontSize: 10 }} numberOfLines={2}>
                  {p.description}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Advanced Options Accordion */}
      {["image", "video"].includes(primaryFile.category) && compatibleTargets.length > 0 ? (
        <View
          style={{
            backgroundColor: colors.card,
            borderRadius: 18,
            borderWidth: 1,
            borderColor: colors.border,
            padding: 15,
            gap: 12,
          }}
        >
          <TouchableOpacity
            onPress={() => setShowAdvanced((v) => !v)}
            style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Feather name="sliders" size={16} color={colors.primary} />
              <Text style={{ color: colors.text, fontWeight: "700", fontSize: 14 }}>Advanced Settings</Text>
            </View>
            <Feather name={showAdvanced ? "chevron-up" : "chevron-down"} size={18} color={colors.muted} />
          </TouchableOpacity>

          {showAdvanced && primaryFile.category === "image" ? (
            <View style={{ gap: 10 }}>
              <Text style={{ color: colors.muted, fontSize: 12 }}>Quality (15 – 100)</Text>
              <TextInput
                value={quality}
                onChangeText={setQuality}
                keyboardType="numeric"
                style={{ backgroundColor: colors.elevated, borderRadius: 10, padding: 10, color: colors.text }}
              />
              <View style={{ flexDirection: "row", gap: 10 }}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={{ color: colors.muted, fontSize: 12 }}>Width (px)</Text>
                  <TextInput
                    value={width}
                    onChangeText={setWidth}
                    placeholder="Auto"
                    placeholderTextColor={colors.muted}
                    keyboardType="numeric"
                    style={{ backgroundColor: colors.elevated, borderRadius: 10, padding: 10, color: colors.text }}
                  />
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={{ color: colors.muted, fontSize: 12 }}>Height (px)</Text>
                  <TextInput
                    value={height}
                    onChangeText={setHeight}
                    placeholder="Auto"
                    placeholderTextColor={colors.muted}
                    keyboardType="numeric"
                    style={{ backgroundColor: colors.elevated, borderRadius: 10, padding: 10, color: colors.text }}
                  />
                </View>
              </View>
            </View>
          ) : null}

          {showAdvanced && primaryFile.category === "video" ? (
            <View style={{ gap: 12 }}>
              <Text style={{ color: colors.muted, fontSize: 12 }}>Resolution (Hardware Media3)</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {resolutions.map((r) => (
                  <TouchableOpacity
                    key={r.id}
                    onPress={() => setResolution(r.id)}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                      borderRadius: 10,
                      backgroundColor: resolution === r.id ? colors.primary : colors.elevated,
                    }}
                  >
                    <Text style={{ color: resolution === r.id ? "#FFF" : colors.text, fontWeight: "600", fontSize: 12 }}>
                      {r.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <Text style={{ color: colors.muted, fontSize: 12 }}>Aspect Ratio</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {aspectRatios.map((ar) => (
                  <TouchableOpacity
                    key={ar}
                    onPress={() => setAspectRatio(ar)}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                      borderRadius: 10,
                      backgroundColor: aspectRatio === ar ? colors.primary : colors.elevated,
                    }}
                  >
                    <Text style={{ color: aspectRatio === ar ? "#FFF" : colors.text, fontWeight: "600", fontSize: 12 }}>
                      {ar}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <View style={{ flexDirection: "row", gap: 10 }}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={{ color: colors.muted, fontSize: 12 }}>FPS</Text>
                  <TextInput value={fps} onChangeText={setFps} placeholder="Original" placeholderTextColor={colors.muted} keyboardType="numeric" style={{ backgroundColor: colors.elevated, borderRadius: 10, padding: 10, color: colors.text }} />
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={{ color: colors.muted, fontSize: 12 }}>Audio Bitrate</Text>
                  <TextInput value={audioBitrate} onChangeText={setAudioBitrate} placeholder="128k" placeholderTextColor={colors.muted} style={{ backgroundColor: colors.elevated, borderRadius: 10, padding: 10, color: colors.text }} />
                </View>
              </View>
              {targetFormat === "gif" ? (
                <View style={{ gap: 6 }}>
                  <Text style={{ color: colors.muted, fontSize: 12 }}>Max GIF Duration (keeps file &amp; RAM lean)</Text>
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    {["5", "10", "15"].map((sec) => (
                      <TouchableOpacity
                        key={sec}
                        onPress={() => setGifDuration(sec)}
                        style={{
                          flex: 1,
                          paddingVertical: 8,
                          borderRadius: 10,
                          alignItems: "center",
                          backgroundColor: gifDuration === sec ? colors.primary : colors.elevated,
                        }}
                      >
                        <Text style={{ color: gifDuration === sec ? "#FFF" : colors.text, fontWeight: "700", fontSize: 12 }}>
                          {sec}s
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Estimate & Limitation Notice */}
      {estimate && compatibleTargets.length > 0 ? (
        <View
          style={{
            backgroundColor: colors.card,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: colors.border,
            padding: 14,
            gap: 8,
          }}
        >
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={{ color: colors.muted, fontSize: 13 }}>Estimated Output Size</Text>
            <Text style={{ color: colors.secondary, fontSize: 15, fontWeight: "800" }}>
              {estimate.estimated_output_bytes ? `~${formatBytes(estimate.estimated_output_bytes)}` : "Calculated after conversion"}
            </Text>
          </View>
          {estimate.limitation_notice ? (
            <View style={{ flexDirection: "row", gap: 8, backgroundColor: "#F59E0B1A", padding: 10, borderRadius: 10 }}>
              <Feather name="info" size={16} color={colors.warning} />
              <Text style={{ color: colors.warning, fontSize: 11, flex: 1, lineHeight: 16 }}>
                {estimate.limitation_notice}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Convert CTA */}
      <TouchableOpacity
        onPress={handleConvert}
        disabled={submitting || !targetFormat}
        style={{
          backgroundColor: submitting || !targetFormat ? colors.elevated : colors.primary,
          borderRadius: 16,
          paddingVertical: 17,
          alignItems: "center",
          flexDirection: "row",
          justifyContent: "center",
          gap: 10,
        }}
      >
        {submitting ? (
          <>
            <ActivityIndicator color="#FFFFFF" />
            <Text style={{ color: "#FFFFFF", fontSize: 14, fontWeight: "700" }}>{localStatus || "Converting..."}</Text>
          </>
        ) : (
          <>
            <Feather name="zap" size={19} color={targetFormat ? "#FFFFFF" : colors.muted} />
            <Text style={{ color: targetFormat ? "#FFFFFF" : colors.muted, fontSize: 16, fontWeight: "800" }}>
              {!targetFormat
                ? "Select Supported Format"
                : isBatch
                  ? `Convert ${selectedFiles.length} Files to ${targetFormat.toUpperCase()}`
                  : `Convert to ${targetFormat.toUpperCase()}`}
            </Text>
          </>
        )}
      </TouchableOpacity>
    </ScrollView>
  );
}
