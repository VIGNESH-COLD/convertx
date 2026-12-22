import { Feather } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import * as DocumentPicker from "expo-document-picker";
import { useRouter } from "expo-router";
import React, { useState } from "react";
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
import { SafeAreaView } from "react-native-safe-area-context";

import { GlassBackdrop } from "@/components/GlassBackdrop";
import {
  GlassButton,
  GlassCard,
  GlassChip,
  GlassInput,
  GlassPressableTile,
} from "@/components/GlassUI";
import { useConversion } from "@/context/ConversionContext";
import { runSpecialTool, uploadFile } from "@/services/api";
import { runLocalToolJob } from "@/services/localConverters";
import { GLASS, GLASS_SHADOW } from "@/theme/glass";
import { SpecialTool } from "@/types/api";
import {
  downloadAiModel,
  getAiModelStatus,
  isAiModuleAvailable,
  subscribeAiProgress,
} from "../../modules/convertx-ai";

export default function ToolsScreen() {
  const router = useRouter();
  const { engineMode, capabilities, setActiveJob, refreshHistory } = useConversion();

  const [selectedTool, setSelectedTool] = useState<SpecialTool | null>(null);
  const [textInput, setTextInput] = useState("");
  const [extraOption, setExtraOption] = useState("svg");
  const [pickedFiles, setPickedFiles] = useState<Array<{ uri: string; name: string; uploadedId?: string }>>([]);
  const [busy, setBusy] = useState(false);
  const [aiReady, setAiReady] = useState(false);
  const [aiDownloading, setAiDownloading] = useState(false);
  const [aiProgressText, setAiProgressText] = useState("");

  const tools = capabilities.tools;

  const openTool = (tool: SpecialTool) => {
    setSelectedTool(tool);
    setTextInput("");
    setExtraOption(tool.id === "archive_create" ? "zip" : tool.id === "qr_generate" ? "svg" : "png");
    setPickedFiles([]);
    setAiProgressText("");
    if (tool.id === "remove_bg") {
      getAiModelStatus().then((st) => setAiReady(st.downloaded)).catch(() => setAiReady(false));
    }
  };

  const handleDownloadAiModel = async () => {
    setAiDownloading(true);
    setAiProgressText("Starting download (~4.6 MB)...");
    const unsub = subscribeAiProgress((e) => setAiProgressText(e.message || `Downloading (${Math.round(e.progress)}%)...`));
    try {
      await downloadAiModel();
      setAiReady(true);
      setAiProgressText("Model downloaded & ready offline!");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not download AI model.";
      setAiProgressText(msg);
      if (Platform.OS !== "web") Alert.alert("Download Failed", msg);
    } finally {
      unsub();
      setAiDownloading(false);
    }
  };

  const needsTextOnly = (id?: string) => id === "qr_generate" || id === "text_to_pdf";

  const handlePickToolFiles = async () => {
    if (!selectedTool) return;
    setBusy(true);
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: "*/*",
        multiple: selectedTool.multiple,
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets) return;
      const next: Array<{ uri: string; name: string; uploadedId?: string }> = [];
      for (const asset of res.assets) {
        if (engineMode === "local") {
          next.push({ uri: asset.uri, name: asset.name });
        } else {
          const up = await uploadFile({
            uri: asset.uri,
            name: asset.name,
            size: asset.size,
            mimeType: asset.mimeType,
            webFile: (asset as unknown as { file?: File }).file,
          });
          next.push({ uri: asset.uri, name: up.original_filename, uploadedId: up.id });
        }
      }
      setPickedFiles((prev) => [...prev, ...next]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not load file";
      if (Platform.OS !== "web") Alert.alert("Error", msg);
    } finally {
      setBusy(false);
    }
  };

  const handleRunTool = async () => {
    if (!selectedTool) return;
    setBusy(true);
    try {
      const options: Record<string, unknown> = {};
      if (selectedTool.id === "qr_generate" || selectedTool.id === "text_to_pdf") {
        options.content = textInput;
        options.target_format = extraOption;
      } else if (selectedTool.id === "pdf_protect" || selectedTool.id === "pdf_unlock") {
        options.password = textInput;
      } else if (selectedTool.id === "pdf_split") {
        options.page_range = textInput;
      } else if (selectedTool.id === "pdf_to_images") {
        options.image_format = extraOption;
      } else if (selectedTool.id === "archive_create") {
        options.target_format = extraOption;
        options.archive_name = textInput || "convertx_bundle";
      } else if (selectedTool.id === "image_compress") {
        options.quality = Number(textInput) || 60;
      }

      if (engineMode === "local") {
        const job = await runLocalToolJob(
          selectedTool.id,
          pickedFiles.map((f) => ({ uri: f.uri, name: f.name })),
          options
        );
        setSelectedTool(null);
        setActiveJob(job);
        await refreshHistory();
        router.push("/result");
      } else {
        const job = await runSpecialTool({
          tool_id: selectedTool.id,
          file_ids: pickedFiles.map((f) => f.uploadedId!).filter(Boolean),
          options,
        });
        setSelectedTool(null);
        setActiveJob(job);
        router.push("/progress");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Tool execution failed";
      if (Platform.OS !== "web") Alert.alert("Tool Error", msg);
      else alert(msg);
    } finally {
      setBusy(false);
    }
  };

  const canRun = needsTextOnly(selectedTool?.id)
    ? textInput.trim().length > 0
    : selectedTool?.id === "remove_bg" && engineMode === "local"
      ? pickedFiles.length > 0 && aiReady
      : pickedFiles.length > 0;

  return (
    <GlassBackdrop>
      <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 112, gap: 18 }}
          showsVerticalScrollIndicator={false}
        >
          <View style={{ gap: 4 }}>
            <Text style={{ fontSize: 26, fontWeight: "800", color: GLASS.text, letterSpacing: -0.5 }}>
              Utility Tools
            </Text>
            <Text style={{ fontSize: 13, color: GLASS.textSecondary }}>
              PDF suite, AI background cutout, archives, compression &amp; QR codes.
            </Text>
          </View>

          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 }}>
            {tools.map((tool, idx) => {
              const isPeach = idx % 2 === 1;
              return (
                <GlassPressableTile
                  key={tool.id}
                  tier="card"
                  radius={GLASS.radiusLg}
                  padding={15}
                  style={{ width: "48.2%" }}
                  onPress={() => openTool(tool)}
                >
                  <View style={{ gap: 10 }}>
                    <View
                      style={{
                        width: 42,
                        height: 42,
                        borderRadius: 14,
                        backgroundColor: isPeach ? GLASS.peachMist : GLASS.emeraldMist,
                        borderWidth: 1,
                        borderColor: isPeach ? GLASS.peachBorder : GLASS.emeraldBorder,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Feather
                        name={(tool.icon as keyof typeof Feather.glyphMap) || "tool"}
                        size={19}
                        color={isPeach ? GLASS.orangeDeep : GLASS.emerald}
                      />
                    </View>
                    <View style={{ gap: 3 }}>
                      <Text style={{ color: GLASS.text, fontWeight: "800", fontSize: 14 }}>{tool.title}</Text>
                      <Text style={{ color: GLASS.textSecondary, fontSize: 11, lineHeight: 15 }} numberOfLines={2}>
                        {tool.description}
                      </Text>
                    </View>
                  </View>
                </GlassPressableTile>
              );
            })}
          </View>
        </ScrollView>

        {/* Frosted Glass Bottom Sheet Modal */}
        <Modal
          visible={Boolean(selectedTool)}
          transparent
          animationType="slide"
          onRequestClose={() => setSelectedTool(null)}
        >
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
                  ? ({
                      backdropFilter: "blur(26px) saturate(150%)",
                      WebkitBackdropFilter: "blur(26px) saturate(150%)",
                    } as ViewStyle)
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
              <View style={{ padding: 22, paddingBottom: 32, gap: 14 }}>
                <View style={{ alignSelf: "center", width: 42, height: 4, borderRadius: 2, backgroundColor: "rgba(36,37,33,0.18)" }} />
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <Text style={{ fontSize: 20, fontWeight: "800", color: GLASS.text }}>{selectedTool?.title}</Text>
                  <TouchableOpacity
                    onPress={() => setSelectedTool(null)}
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 17,
                      backgroundColor: GLASS.surfaceElevated,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Feather name="x" size={18} color={GLASS.textSecondary} />
                  </TouchableOpacity>
                </View>
                <Text style={{ fontSize: 13, color: GLASS.textSecondary }}>{selectedTool?.description}</Text>

                {selectedTool?.id === "remove_bg" && engineMode === "local" ? (
                  <GlassCard tier={aiReady ? "emerald" : "peach"} radius={GLASS.radiusMd} padding={13}>
                    <View style={{ gap: 8 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                        <Text style={{ color: GLASS.text, fontWeight: "700", fontSize: 13 }}>
                          U2-Netp Model (4.6 MB)
                        </Text>
                        <Text style={{ color: aiReady ? GLASS.emeraldDeep : GLASS.orangeDeep, fontWeight: "800", fontSize: 11 }}>
                          {aiReady ? "Ready offline" : "Not downloaded"}
                        </Text>
                      </View>
                      {aiProgressText ? (
                        <Text style={{ color: GLASS.textSecondary, fontSize: 11 }}>{aiProgressText}</Text>
                      ) : null}
                      {!aiReady ? (
                        <GlassButton
                          label={isAiModuleAvailable ? "Download AI Model (4.6 MB)" : "Requires Android APK"}
                          icon="download"
                          variant="peach"
                          compact
                          loading={aiDownloading}
                          disabled={!isAiModuleAvailable}
                          onPress={handleDownloadAiModel}
                        />
                      ) : null}
                    </View>
                  </GlassCard>
                ) : null}

                {selectedTool && !needsTextOnly(selectedTool.id) ? (
                  <TouchableOpacity onPress={handlePickToolFiles} disabled={busy} activeOpacity={0.85}>
                    <GlassCard tier={pickedFiles.length > 0 ? "emerald" : "subtle"} radius={GLASS.radiusMd} padding={16}>
                      <View style={{ alignItems: "center", gap: 6 }}>
                        <Feather name="upload" size={20} color={GLASS.emerald} />
                        <Text style={{ color: GLASS.text, fontWeight: "700", fontSize: 13 }}>
                          {pickedFiles.length > 0
                            ? `${pickedFiles.length} file(s) selected — tap to add more`
                            : selectedTool.multiple
                              ? "Select multiple files"
                              : "Select file"}
                        </Text>
                        {pickedFiles.length > 0 ? (
                          <Text style={{ color: GLASS.textSecondary, fontSize: 11 }} numberOfLines={2}>
                            {pickedFiles.map((f) => f.name).join(", ")}
                          </Text>
                        ) : null}
                      </View>
                    </GlassCard>
                  </TouchableOpacity>
                ) : null}

                {selectedTool?.id === "qr_generate" ? (
                  <GlassInput
                    icon="link"
                    value={textInput}
                    onChangeText={setTextInput}
                    placeholder="Enter URL or text to encode..."
                  />
                ) : null}

                {selectedTool?.id === "text_to_pdf" ? (
                  <GlassInput
                    value={textInput}
                    onChangeText={setTextInput}
                    multiline
                    numberOfLines={5}
                    textAlignVertical="top"
                    placeholder={"# My Notes\n\nWrite Markdown or plain text here..."}
                  />
                ) : null}

                {selectedTool?.id === "image_compress" ? (
                  <GlassInput
                    icon="sliders"
                    value={textInput}
                    onChangeText={setTextInput}
                    keyboardType="numeric"
                    placeholder="Quality 15 – 100 (default 60)"
                  />
                ) : null}

                {selectedTool?.id === "archive_create" ? (
                  <>
                    <GlassInput
                      icon="archive"
                      value={textInput}
                      onChangeText={setTextInput}
                      placeholder="Archive name (e.g. my_files)"
                    />
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      {["zip", "7z", "tar.gz"].map((fmt) => (
                        <GlassChip
                          key={fmt}
                          label={fmt.toUpperCase()}
                          active={extraOption === fmt}
                          onPress={() => setExtraOption(fmt)}
                          style={{ flex: 1, justifyContent: "center" }}
                        />
                      ))}
                    </View>
                  </>
                ) : null}

                {selectedTool?.id === "pdf_protect" || selectedTool?.id === "pdf_unlock" ? (
                  <GlassInput
                    icon="lock"
                    value={textInput}
                    onChangeText={setTextInput}
                    secureTextEntry
                    placeholder={selectedTool.id === "pdf_protect" ? "Enter new PDF password" : "Enter current PDF password"}
                  />
                ) : null}

                {selectedTool?.id === "pdf_to_images" ? (
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    {["png", "jpg"].map((fmt) => (
                      <GlassChip
                        key={fmt}
                        label={fmt.toUpperCase()}
                        active={extraOption === fmt}
                        onPress={() => setExtraOption(fmt)}
                        style={{ flex: 1, justifyContent: "center" }}
                      />
                    ))}
                  </View>
                ) : null}

                {selectedTool?.id === "pdf_split" ? (
                  <GlassInput
                    icon="scissors"
                    value={textInput}
                    onChangeText={setTextInput}
                    placeholder="Page range (e.g. 1-3, 5)"
                  />
                ) : null}

                <GlassButton
                  label="Run Tool"
                  icon="play"
                  variant="primary"
                  loading={busy}
                  disabled={!canRun}
                  onPress={handleRunTool}
                />
              </View>
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    </GlassBackdrop>
  );
}
