import { Feather } from "@expo/vector-icons";
import { useHeaderHeight } from "@react-navigation/elements";
import { BlurView } from "expo-blur";
import { useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewStyle,
} from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { FormatBadge } from "@/components/Brand";
import { FilePreviewer } from "@/components/FilePreviewer";
import { GlassBackdrop } from "@/components/GlassBackdrop";
import { GlassButton, GlassCard, GlassChip, GlassInput } from "@/components/GlassUI";
import { useConversion } from "@/context/ConversionContext";
import { getLocalLimitation } from "@/core/capabilities";
import {
  estimateConversion,
  startBatchConversion,
  startConversion,
} from "@/services/api";
import { runLocalConversionJob } from "@/services/localConverters";
import { GLASS, GLASS_SHADOW } from "@/theme/glass";
import { EstimateResponse } from "@/types/api";
import { formatBytes } from "@/utils/format";

export default function ConfigureScreen() {
  const router = useRouter();
  const headerHeight = useHeaderHeight();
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
  const [audioBitrate, setAudioBitrate] = useState("192k");
  const [gifDuration, setGifDuration] = useState("10");

  const [estimate, setEstimate] = useState<EstimateResponse | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [localStatus, setLocalStatus] = useState("");

  // Animated conversion arrow pulse
  const arrowX = useSharedValue(0);
  useEffect(() => {
    arrowX.value = withRepeat(
      withSequence(
        withTiming(4, { duration: 750, easing: Easing.inOut(Easing.sin) }),
        withTiming(-2, { duration: 750, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      false
    );
  }, []);
  const arrowStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: arrowX.value }],
  }));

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
      <GlassBackdrop>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 14 }}>
          <GlassCard tier="hero" blur padding={28} radius={GLASS.radiusXl}>
            <View style={{ alignItems: "center", gap: 12 }}>
              <Feather name="upload" size={30} color={GLASS.emerald} />
              <Text style={{ color: GLASS.text, fontSize: 17, fontWeight: "800" }}>No file selected</Text>
              <GlassButton label="Select a File" icon="plus" onPress={() => router.replace("/(tabs)/convert")} />
            </View>
          </GlassCard>
        </View>
      </GlassBackdrop>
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
    <GlassBackdrop>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: headerHeight + 10, paddingBottom: 42, gap: 18 }}
        showsVerticalScrollIndicator={false}
      >
        {/* File Preview */}
        {!isBatch ? (
          <FilePreviewer
            localUri={primaryFile.localUri}
            previewPath={primaryFile.preview_url}
            format={primaryFile.detected_format}
            height={160}
          />
        ) : null}

        {/* Source -> Target Separate Glass Panels with Animated Arrow */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <GlassCard tier="card" radius={GLASS.radiusLg} padding={14} style={{ flex: 1 }}>
            <View style={{ gap: 6, alignItems: "center" }}>
              <Text style={{ fontSize: 10, fontWeight: "800", letterSpacing: 0.7, color: GLASS.textSecondary }}>
                {isBatch ? `SOURCE (${selectedFiles.length})` : "SOURCE"}
              </Text>
              <FormatBadge format={primaryFile.detected_format} category={primaryFile.category} size="lg" />
              <Text style={{ fontSize: 11, color: GLASS.textSecondary }} numberOfLines={1}>
                {formatBytes(primaryFile.size_bytes)}
              </Text>
            </View>
          </GlassCard>

          <Animated.View style={arrowStyle}>
            <View
              style={[
                GLASS_SHADOW.emerald,
                {
                  width: 38,
                  height: 38,
                  borderRadius: 19,
                  backgroundColor: GLASS.emerald,
                  borderWidth: 1,
                  borderColor: "rgba(255,255,255,0.4)",
                  alignItems: "center",
                  justifyContent: "center",
                },
              ]}
            >
              <Feather name="arrow-right" size={18} color={GLASS.white} />
            </View>
          </Animated.View>

          <TouchableOpacity
            style={{ flex: 1 }}
            activeOpacity={0.85}
            disabled={compatibleTargets.length === 0}
            onPress={() => setSheetOpen(true)}
          >
            <GlassCard tier="emerald" blur blurIntensity={20} radius={GLASS.radiusLg} padding={14}>
              <View style={{ gap: 6, alignItems: "center" }}>
                <Text style={{ fontSize: 10, fontWeight: "800", letterSpacing: 0.7, color: GLASS.emeraldDeep }}>
                  TARGET ▾
                </Text>
                {targetFormat ? (
                  <FormatBadge format={targetFormat} category="image" size="lg" />
                ) : (
                  <Text style={{ fontSize: 13, fontWeight: "700", color: GLASS.warning }}>None</Text>
                )}
                <Text style={{ fontSize: 11, color: GLASS.emeraldDeep, fontWeight: "600" }}>
                  Tap to change
                </Text>
              </View>
            </GlassCard>
          </TouchableOpacity>
        </View>

        {/* Source Filename Pill */}
        <GlassCard tier="subtle" radius={GLASS.radiusMd} padding={13}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Feather name="file" size={16} color={GLASS.emerald} />
            <Text style={{ flex: 1, color: GLASS.text, fontWeight: "700", fontSize: 13 }} numberOfLines={1}>
              {isBatch ? `${primaryFile.original_filename} + ${selectedFiles.length - 1} more` : primaryFile.original_filename}
            </Text>
            <Text style={{ color: GLASS.emeraldDeep, fontSize: 11, fontWeight: "700" }}>
              {engineMode === "local" ? "On-Device" : "Cloud"}
            </Text>
          </View>
        </GlassCard>

        {compatibleTargets.length === 0 ? (
          <GlassCard tier="peach" radius={GLASS.radiusLg} padding={16}>
            <View style={{ gap: 6 }}>
              <Text style={{ color: GLASS.orangeDeep, fontWeight: "800", fontSize: 14 }}>
                Format not available on device yet
              </Text>
              <Text style={{ color: GLASS.textSecondary, fontSize: 12, lineHeight: 18 }}>
                {engineMode === "local"
                  ? `On-device ${primaryFile.detected_format.toUpperCase()} conversion is not yet supported locally (e.g. RAR5/DOC/PPTX/ODT). Switch to Optional Cloud in Settings for desktop formats.`
                  : "Selected files do not share a common supported output format."}
              </Text>
            </View>
          </GlassCard>
        ) : (
          <>
            {/* Quick Target Selector Chips */}
            <View style={{ gap: 10 }}>
              <Text style={{ fontSize: 15, fontWeight: "800", color: GLASS.text }}>Output Format</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 9 }}>
                {compatibleTargets.map((fmt) => (
                  <GlassChip
                    key={fmt}
                    label={fmt.toUpperCase()}
                    active={targetFormat === fmt}
                    onPress={() => setTargetFormat(fmt)}
                  />
                ))}
              </View>
            </View>

            {/* Smart Presets */}
            <View style={{ gap: 10 }}>
              <Text style={{ fontSize: 15, fontWeight: "800", color: GLASS.text }}>Quality Preset</Text>
              <View style={{ flexDirection: "row", gap: 9 }}>
                {presets.map((p) => {
                  const active = preset === p.id;
                  return (
                    <TouchableOpacity
                      key={p.id}
                      style={{ flex: 1 }}
                      activeOpacity={0.85}
                      onPress={() => setPreset(p.id)}
                    >
                      <GlassCard
                        tier={active ? "emerald" : "card"}
                        radius={GLASS.radiusMd}
                        padding={12}
                      >
                        <View style={{ gap: 3 }}>
                          <Text
                            style={{
                              fontSize: 12,
                              fontWeight: "800",
                              color: active ? GLASS.emeraldDeep : GLASS.text,
                            }}
                            numberOfLines={1}
                          >
                            {p.label}
                          </Text>
                          <Text style={{ fontSize: 10, color: GLASS.textSecondary }} numberOfLines={2}>
                            {p.description}
                          </Text>
                        </View>
                      </GlassCard>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Expandable Advanced Glass Panel */}
            {["image", "video"].includes(primaryFile.category) ? (
              <GlassCard tier="card" radius={GLASS.radiusLg} padding={15}>
                <TouchableOpacity
                  onPress={() => setShowAdvanced((v) => !v)}
                  style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Feather name="sliders" size={16} color={GLASS.emerald} />
                    <Text style={{ color: GLASS.text, fontWeight: "800", fontSize: 14 }}>Advanced Settings</Text>
                  </View>
                  <Feather
                    name={showAdvanced ? "chevron-up" : "chevron-down"}
                    size={18}
                    color={GLASS.textSecondary}
                  />
                </TouchableOpacity>

                {showAdvanced && primaryFile.category === "image" ? (
                  <View style={{ gap: 10, marginTop: 14 }}>
                    <Text style={{ color: GLASS.textSecondary, fontSize: 12, fontWeight: "600" }}>
                      Quality (15 – 100)
                    </Text>
                    <GlassInput value={quality} onChangeText={setQuality} keyboardType="numeric" />
                    <View style={{ flexDirection: "row", gap: 10 }}>
                      <View style={{ flex: 1, gap: 4 }}>
                        <Text style={{ color: GLASS.textSecondary, fontSize: 12, fontWeight: "600" }}>Width (px)</Text>
                        <GlassInput value={width} onChangeText={setWidth} placeholder="Auto" keyboardType="numeric" />
                      </View>
                      <View style={{ flex: 1, gap: 4 }}>
                        <Text style={{ color: GLASS.textSecondary, fontSize: 12, fontWeight: "600" }}>Height (px)</Text>
                        <GlassInput value={height} onChangeText={setHeight} placeholder="Auto" keyboardType="numeric" />
                      </View>
                    </View>
                  </View>
                ) : null}

                {showAdvanced && primaryFile.category === "video" ? (
                  <View style={{ gap: 12, marginTop: 14 }}>
                    <Text style={{ color: GLASS.textSecondary, fontSize: 12, fontWeight: "600" }}>
                      Resolution (Hardware Media3)
                    </Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                      {resolutions.map((r) => (
                        <GlassChip
                          key={r.id}
                          label={r.label}
                          active={resolution === r.id}
                          onPress={() => setResolution(r.id)}
                        />
                      ))}
                    </ScrollView>
                    <Text style={{ color: GLASS.textSecondary, fontSize: 12, fontWeight: "600" }}>
                      Aspect Ratio
                    </Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                      {aspectRatios.map((ar) => (
                        <GlassChip
                          key={ar}
                          label={ar}
                          active={aspectRatio === ar}
                          onPress={() => setAspectRatio(ar)}
                        />
                      ))}
                    </ScrollView>
                    <View style={{ flexDirection: "row", gap: 10 }}>
                      <View style={{ flex: 1, gap: 4 }}>
                        <Text style={{ color: GLASS.textSecondary, fontSize: 12, fontWeight: "600" }}>FPS</Text>
                        <GlassInput value={fps} onChangeText={setFps} placeholder="Original" keyboardType="numeric" />
                      </View>
                      <View style={{ flex: 1, gap: 4 }}>
                        <Text style={{ color: GLASS.textSecondary, fontSize: 12, fontWeight: "600" }}>Audio Bitrate</Text>
                        <GlassInput value={audioBitrate} onChangeText={setAudioBitrate} placeholder="128k" />
                      </View>
                    </View>
                    {targetFormat === "gif" ? (
                      <View style={{ gap: 6 }}>
                        <Text style={{ color: GLASS.textSecondary, fontSize: 12, fontWeight: "600" }}>
                          Max GIF Duration
                        </Text>
                        <View style={{ flexDirection: "row", gap: 8 }}>
                          {["5", "10", "15"].map((sec) => (
                            <GlassChip
                              key={sec}
                              label={`${sec}s`}
                              tone="peach"
                              active={gifDuration === sec}
                              onPress={() => setGifDuration(sec)}
                              style={{ flex: 1, justifyContent: "center" }}
                            />
                          ))}
                        </View>
                      </View>
                    ) : null}
                  </View>
                ) : null}
              </GlassCard>
            ) : null}

            {/* Size Estimate & Honest Limitation Notice */}
            {estimate ? (
              <GlassCard tier="elevated" radius={GLASS.radiusMd} padding={14}>
                <View style={{ gap: 8 }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                    <Text style={{ color: GLASS.textSecondary, fontSize: 13, fontWeight: "600" }}>
                      Estimated Output Size
                    </Text>
                    <Text style={{ color: GLASS.emeraldDeep, fontSize: 15, fontWeight: "800" }}>
                      {estimate.estimated_output_bytes
                        ? `~${formatBytes(estimate.estimated_output_bytes)}`
                        : "Calculated on output"}
                    </Text>
                  </View>
                  {estimate.limitation_notice ? (
                    <View
                      style={{
                        backgroundColor: GLASS.peachMist,
                        borderRadius: 10,
                        padding: 10,
                        borderWidth: 1,
                        borderColor: GLASS.peachBorder,
                      }}
                    >
                      <Text style={{ color: GLASS.orangeDeep, fontSize: 11, lineHeight: 16, fontWeight: "600" }}>
                        {estimate.limitation_notice}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </GlassCard>
            ) : null}

            {/* Prominent Primary Convert Button */}
            <GlassButton
              label={
                submitting
                  ? localStatus || "Converting..."
                  : isBatch
                    ? `Convert ${selectedFiles.length} Files to ${targetFormat.toUpperCase()}`
                    : `Convert to ${targetFormat.toUpperCase()}`
              }
              icon="zap"
              variant="primary"
              loading={submitting}
              disabled={!targetFormat}
              onPress={handleConvert}
            />
          </>
        )}
      </ScrollView>

      {/* Glass Target Format Bottom Sheet */}
      <Modal visible={sheetOpen} transparent animationType="slide" onRequestClose={() => setSheetOpen(false)}>
        <View style={{ flex: 1, backgroundColor: "rgba(36, 37, 33, 0.28)", justifyContent: "flex-end" }}>
          <View
            style={[
              GLASS_SHADOW.float,
              {
                borderTopLeftRadius: GLASS.radiusXl,
                borderTopRightRadius: GLASS.radiusXl,
                overflow: "hidden",
                borderTopWidth: 1,
                borderLeftWidth: 1,
                borderRightWidth: 1,
                borderColor: GLASS.borderStrong,
                backgroundColor: GLASS.surfaceModal,
              },
              Platform.OS === "web"
                ? ({ backdropFilter: "blur(26px)", WebkitBackdropFilter: "blur(26px)" } as ViewStyle)
                : undefined,
            ]}
          >
            {Platform.OS !== "web" ? (
              <BlurView
                intensity={34}
                tint="light"
                style={StyleSheet.absoluteFill}
                experimentalBlurMethod={Platform.OS === "android" ? "none" : undefined}
              />
            ) : null}
            <View style={{ padding: 22, paddingBottom: 34, gap: 14 }}>
              <View style={{ alignSelf: "center", width: 42, height: 4, borderRadius: 2, backgroundColor: "rgba(36,37,33,0.18)" }} />
              <Text style={{ fontSize: 19, fontWeight: "800", color: GLASS.text }}>Choose Output Format</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                {compatibleTargets.map((fmt) => (
                  <GlassChip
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
        </View>
      </Modal>
    </GlassBackdrop>
  );
}
