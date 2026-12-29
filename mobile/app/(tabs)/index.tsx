import { Feather } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";

import { ConvertXLogo, FormatBadge } from "@/components/Brand";
import { useConversion } from "@/context/ConversionContext";
import { useTheme } from "@/context/ThemeContext";
import { validateAndRegisterLocalFile } from "@/core/fileValidation";
import { runLocalConversionJob } from "@/services/localConverters";
import { FONT, RADIUS } from "@/theme/design";
import { PickedLocalFile, UploadedFile } from "@/types/api";
import { formatBytes } from "@/utils/format";

function FileUploadGlyph({ color }: { color: string }) {
  return (
    <Svg width={50} height={58} viewBox="0 0 44 52" fill="none">
      <Path
        d="M8 3H28L39 14V45C39 47.209 37.209 49 35 49H9C6.791 49 5 47.209 5 45V7C5 4.791 6.791 3 8 3Z"
        stroke={color}
        strokeWidth={3.2}
        strokeLinejoin="round"
      />
      <Path
        d="M27.5 3V14.5H39"
        stroke={color}
        strokeWidth={3.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M22 36V23M22 23L16 29M22 23L28 29"
        stroke={color}
        strokeWidth={3.4}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export default function HomeScreen() {
  const router = useRouter();
  const { colors, isDark, toggleTheme } = useTheme();
  const {
    capabilities,
    selectedFiles,
    addSelectedFiles,
    removeSelectedFile,
    clearSelectedFiles,
    setActiveJob,
    refreshHistory,
    setPresetShortcut,
    advancedSettings,
  } = useConversion();

  const [picking, setPicking] = useState(false);
  const [targetFormat, setTargetFormat] = useState<string>("");
  const [pickerModalOpen, setPickerModalOpen] = useState(false);
  const [converting, setConverting] = useState(false);

  const primaryFile = selectedFiles[0] || null;

  const compatibleTargets = useMemo(() => {
    if (!selectedFiles.length) {
      return Object.keys(capabilities.formats).sort();
    }
    let common = new Set(selectedFiles[0].compatible_targets);
    for (let i = 1; i < selectedFiles.length; i++) {
      const next = new Set(selectedFiles[i].compatible_targets);
      common = new Set(Array.from(common).filter((x) => next.has(x)));
    }
    return Array.from(common);
  }, [selectedFiles, capabilities.formats]);

  const activeTarget =
    targetFormat && compatibleTargets.includes(targetFormat) ? targetFormat : "";

  const handlePickFiles = async () => {
    setPicking(true);
    try {
      const res = await DocumentPicker.getDocumentAsync({
        multiple: true,
        copyToCacheDirectory: true,
        type: "*/*",
      });
      if (res.canceled || !res.assets?.length) return;

      const added: UploadedFile[] = [];
      for (const asset of res.assets) {
        const picked: PickedLocalFile = {
          uri: asset.uri,
          name: asset.name || "file",
          size: asset.size ?? undefined,
          mimeType: asset.mimeType ?? undefined,
          webFile: (asset as unknown as { file?: File }).file,
        };
        const registered = await validateAndRegisterLocalFile(picked);
        added.push(registered);
      }
      if (added.length > 0) {
        addSelectedFiles(added);
        const firstTargets = added[0].compatible_targets || [];
        if (firstTargets.length > 0 && (!targetFormat || !firstTargets.includes(targetFormat))) {
          setTargetFormat(firstTargets[0]);
        }
      }
    } catch (err) {
      Alert.alert(
        "Unable to load file",
        err instanceof Error ? err.message : "Could not read the selected file."
      );
    } finally {
      setPicking(false);
    }
  };

  const handleConvertNow = async () => {
    if (!primaryFile) {
      await handlePickFiles();
      return;
    }
    if (!activeTarget) {
      setPickerModalOpen(true);
      return;
    }

    setConverting(true);
    try {
      const opts: Record<string, unknown> = {};
      if (primaryFile.category === "image") {
        opts.quality = advancedSettings.quality || 82;
      } else if (primaryFile.category === "video") {
        opts.resolution = advancedSettings.resolution;
        opts.aspect_ratio = advancedSettings.aspectRatio;
        if (advancedSettings.audioBitrate) opts.audio_bitrate = advancedSettings.audioBitrate;
      } else if (primaryFile.category === "audio") {
        if (advancedSettings.audioBitrate) opts.audio_bitrate = advancedSettings.audioBitrate;
        if (Number(advancedSettings.sampleRate) > 0) opts.sample_rate = Number(advancedSettings.sampleRate);
        if (Number(advancedSettings.channels) > 0) opts.channels = Number(advancedSettings.channels);
      }

      let lastJob = null;
      for (const file of selectedFiles) {
        lastJob = await runLocalConversionJob(file, activeTarget, "balanced", opts);
      }
      if (lastJob) {
        setActiveJob(lastJob);
        await refreshHistory();
        router.push("/result");
      }
    } catch (err) {
      Alert.alert(
        "Conversion failed",
        err instanceof Error ? err.message : "Could not convert this file offline."
      );
    } finally {
      setConverting(false);
    }
  };

  const foldSize = 62;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={["top"]}>
      <View
        style={{
          flex: 1,
          paddingHorizontal: 22,
          paddingTop: 14,
          paddingBottom: 18,
          justifyContent: "space-between",
        }}
      >
        {/* Top section: Header + Title + Document Card */}
        <View style={{ flex: 1, gap: 22 }}>
          {/* Header Bar */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <ConvertXLogo size={38} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={isDark ? "Switch to light mode" : "Switch to dark mode"}
              onPress={() => {
                if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
                toggleTheme();
              }}
              style={({ pressed }) => ({
                width: 44,
                height: 44,
                borderRadius: 22,
                backgroundColor: pressed ? colors.soft : colors.card,
                borderWidth: 1,
                borderColor: colors.line,
                alignItems: "center",
                justifyContent: "center",
              })}
            >
              <Feather name={isDark ? "sun" : "moon"} size={19} color={colors.text} />
            </Pressable>
          </View>

          {/* Heading */}
          <Text
            style={{
              fontFamily: FONT.extrabold,
              fontSize: 33,
              lineHeight: 39,
              letterSpacing: -0.6,
              color: colors.text,
            }}
          >
            Convert a file
          </Text>

          {/* Hero Folded-Corner Document Dropzone */}
          <View
            style={{
              flex: 1,
              minHeight: 300,
              backgroundColor: colors.card,
              borderRadius: 28,
              borderTopRightRadius: 0,
              overflow: "hidden",
              position: "relative",
              justifyContent: "center",
              alignItems: "center",
              paddingHorizontal: 24,
              paddingVertical: 28,
            }}
          >
            {/* Top-right dog-ear page fold */}
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                top: 0,
                right: 0,
                width: foldSize,
                height: foldSize,
              }}
            >
              <Svg width={foldSize} height={foldSize} viewBox={`0 0 ${foldSize} ${foldSize}`}>
                <Path
                  d={`M0 0 L${foldSize} 0 L${foldSize} ${foldSize} Z`}
                  fill={colors.bg}
                />
                <Path
                  d={`M0 0 L0 ${foldSize - 14} Q0 ${foldSize} 14 ${foldSize} L${foldSize} ${foldSize} Z`}
                  fill={colors.fold}
                />
              </Svg>
            </View>

            {selectedFiles.length === 0 ? (
              <View style={{ alignItems: "center", gap: 24 }}>
                <FileUploadGlyph color={colors.acc} />

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Choose file"
                  disabled={picking}
                  onPress={() => {
                    if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
                    handlePickFiles();
                  }}
                  style={({ pressed }) => ({
                    backgroundColor: colors.acc,
                    borderRadius: 999,
                    minHeight: 54,
                    paddingHorizontal: 38,
                    alignItems: "center",
                    justifyContent: "center",
                    opacity: picking ? 0.65 : pressed ? 0.88 : 1,
                  })}
                >
                  {picking ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text
                      style={{
                        fontFamily: FONT.extrabold,
                        fontSize: 16.5,
                        color: "#FFFFFF",
                        letterSpacing: -0.1,
                      }}
                    >
                      Choose file
                    </Text>
                  )}
                </Pressable>

                <Text
                  style={{
                    fontFamily: FONT.regular,
                    fontSize: 15,
                    color: colors.mute,
                    textAlign: "center",
                  }}
                >
                  We’ll detect its format for you
                </Text>
              </View>
            ) : (
              <View style={{ width: "100%", flex: 1, justifyContent: "space-between", gap: 14 }}>
                <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingTop: 28 }}>
                  {selectedFiles.map((file) => (
                    <View
                      key={file.id}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 12,
                        backgroundColor: colors.bg,
                        borderRadius: RADIUS.tile,
                        paddingHorizontal: 14,
                        paddingVertical: 12,
                      }}
                    >
                      <FormatBadge format={file.detected_format} size="sm" />
                      <View style={{ flex: 1 }}>
                        <Text
                          style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.text }}
                          numberOfLines={1}
                        >
                          {file.original_filename}
                        </Text>
                        <Text
                          style={{ fontFamily: FONT.regular, fontSize: 12.5, color: colors.mute }}
                        >
                          {formatBytes(file.size_bytes)}
                        </Text>
                      </View>
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={`Remove ${file.original_filename}`}
                        onPress={() => removeSelectedFile(file.id)}
                        hitSlop={8}
                      >
                        <Feather name="x" size={18} color={colors.mute} />
                      </TouchableOpacity>
                    </View>
                  ))}
                </ScrollView>

                <View style={{ flexDirection: "row", justifyContent: "center", gap: 12, flexWrap: "wrap" }}>
                  <Pressable
                    onPress={handlePickFiles}
                    style={({ pressed }) => ({
                      backgroundColor: pressed ? colors.soft : colors.bg,
                      borderRadius: 999,
                      paddingHorizontal: 18,
                      paddingVertical: 10,
                      borderWidth: 1,
                      borderColor: colors.line,
                    })}
                  >
                    <Text style={{ fontFamily: FONT.semibold, fontSize: 13.5, color: colors.text }}>
                      + Add file
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setPresetShortcut(primaryFile?.detected_format || null, activeTarget || null);
                      router.push("/(tabs)/convert");
                    }}
                    style={({ pressed }) => ({
                      backgroundColor: pressed ? colors.soft : colors.bg,
                      borderRadius: 999,
                      paddingHorizontal: 18,
                      paddingVertical: 10,
                      borderWidth: 1,
                      borderColor: colors.line,
                    })}
                  >
                    <Text style={{ fontFamily: FONT.semibold, fontSize: 13.5, color: colors.acc }}>
                      Options
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      clearSelectedFiles();
                      setTargetFormat("");
                    }}
                    style={({ pressed }) => ({
                      backgroundColor: pressed ? colors.soft : colors.bg,
                      borderRadius: 999,
                      paddingHorizontal: 18,
                      paddingVertical: 10,
                      borderWidth: 1,
                      borderColor: colors.line,
                    })}
                  >
                    <Text style={{ fontFamily: FONT.semibold, fontSize: 13.5, color: colors.mute }}>
                      Clear
                    </Text>
                  </Pressable>
                </View>
              </View>
            )}
          </View>
        </View>

        {/* Bottom controls: From -> To selector + Primary Action Button */}
        <View style={{ gap: 14, marginTop: 18 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            {/* From card */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Source format"
              onPress={handlePickFiles}
              style={({ pressed }) => ({
                flex: 1,
                backgroundColor: pressed ? colors.soft : colors.card,
                borderRadius: 18,
                borderWidth: 1,
                borderColor: colors.line,
                paddingHorizontal: 18,
                paddingVertical: 13,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
              })}
            >
              <View>
                <Text style={{ fontFamily: FONT.regular, fontSize: 12.5, color: colors.mute }}>
                  From
                </Text>
                <Text
                  style={{ fontFamily: FONT.extrabold, fontSize: 16, color: colors.text, marginTop: 1 }}
                  numberOfLines={1}
                >
                  {primaryFile ? primaryFile.detected_format.toUpperCase() : "Auto"}
                </Text>
              </View>
              <Feather name="chevron-down" size={18} color={colors.mute} />
            </Pressable>

            <Feather name="arrow-right" size={18} color={colors.mute} />

            {/* To card */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Target format"
              onPress={() => setPickerModalOpen(true)}
              style={({ pressed }) => ({
                flex: 1,
                backgroundColor: pressed ? colors.soft : colors.card,
                borderRadius: 18,
                borderWidth: 1,
                borderColor: colors.line,
                paddingHorizontal: 18,
                paddingVertical: 13,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
              })}
            >
              <View>
                <Text style={{ fontFamily: FONT.regular, fontSize: 12.5, color: colors.mute }}>
                  To
                </Text>
                <Text
                  style={{ fontFamily: FONT.extrabold, fontSize: 16, color: colors.text, marginTop: 1 }}
                  numberOfLines={1}
                >
                  {activeTarget ? activeTarget.toUpperCase() : "Choose"}
                </Text>
              </View>
              <Feather name="chevron-down" size={18} color={colors.mute} />
            </Pressable>
          </View>

          {/* Bottom Full-Width Button */}
          <Pressable
            accessibilityRole="button"
            disabled={converting}
            onPress={() => {
              if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
              handleConvertNow();
            }}
            style={({ pressed }) => ({
              minHeight: 58,
              borderRadius: 18,
              backgroundColor: primaryFile && activeTarget ? colors.acc : colors.disabledBg,
              alignItems: "center",
              justifyContent: "center",
              opacity: converting ? 0.7 : pressed ? 0.9 : 1,
            })}
          >
            {converting ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text
                style={{
                  fontFamily: FONT.extrabold,
                  fontSize: 16.5,
                  color: primaryFile && activeTarget ? "#FFFFFF" : colors.mute,
                }}
              >
                {!primaryFile
                  ? "Add a file to convert"
                  : !activeTarget
                    ? "Choose target format"
                    : `Convert to ${activeTarget.toUpperCase()}`}
              </Text>
            )}
          </Pressable>
        </View>
      </View>

      {/* Format Picker Modal */}
      <Modal
        visible={pickerModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setPickerModalOpen(false)}
      >
        <Pressable
          style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "flex-end" }}
          onPress={() => setPickerModalOpen(false)}
        >
          <Pressable
            style={{
              backgroundColor: colors.card,
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              padding: 20,
              maxHeight: "65%",
              gap: 14,
            }}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={{ fontFamily: FONT.extrabold, fontSize: 18, color: colors.text }}>
                {primaryFile ? `Convert ${primaryFile.detected_format.toUpperCase()} to` : "Choose target format"}
              </Text>
              <TouchableOpacity onPress={() => setPickerModalOpen(false)} hitSlop={10}>
                <Feather name="x" size={22} color={colors.mute} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, paddingBottom: 18 }}>
                {compatibleTargets.map((fmt) => {
                  const selected = activeTarget === fmt;
                  return (
                    <Pressable
                      key={fmt}
                      onPress={() => {
                        setTargetFormat(fmt);
                        setPickerModalOpen(false);
                      }}
                      style={{
                        paddingHorizontal: 18,
                        paddingVertical: 12,
                        borderRadius: 14,
                        backgroundColor: selected ? colors.acc : colors.bg,
                        borderWidth: 1,
                        borderColor: selected ? colors.acc : colors.line,
                      }}
                    >
                      <Text
                        style={{
                          fontFamily: FONT.extrabold,
                          fontSize: 14,
                          color: selected ? "#FFFFFF" : colors.text,
                        }}
                      >
                        {fmt.toUpperCase()}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}
