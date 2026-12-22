import { Feather } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useConversion } from "@/context/ConversionContext";
import { useTheme } from "@/context/ThemeContext";
import { runSpecialTool, uploadFile } from "@/services/api";
import { runLocalToolJob } from "@/services/localConverters";
import { SpecialTool } from "@/types/api";
import {
  downloadAiModel,
  getAiModelStatus,
  isAiModuleAvailable,
  subscribeAiProgress,
} from "../../modules/convertx-ai";

export default function ToolsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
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
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={["top"]}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 40 }}>
        <View style={{ gap: 4 }}>
          <Text style={{ fontSize: 24, fontWeight: "800", color: colors.text }}>Utility Tools</Text>
          <Text style={{ fontSize: 13, color: colors.muted }}>
            {engineMode === "local"
              ? "PDF suite, AI background cutout, Media3 video compression, ZIP/7Z/TAR/RAR4 & QR SVG"
              : "Full cloud PDF suite, archive packer, QR generator & media compressors"}
          </Text>
        </View>

        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 }}>
          {tools.map((tool) => (
            <TouchableOpacity
              key={tool.id}
              onPress={() => openTool(tool)}
              style={{
                width: "48.2%",
                backgroundColor: colors.card,
                borderRadius: 18,
                borderWidth: 1,
                borderColor: colors.border,
                padding: 15,
                gap: 10,
              }}
            >
              <View
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 12,
                  backgroundColor: `${colors.primary}18`,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Feather name={(tool.icon as keyof typeof Feather.glyphMap) || "tool"} size={19} color={colors.primary} />
              </View>
              <View style={{ gap: 3 }}>
                <Text style={{ color: colors.text, fontWeight: "700", fontSize: 14 }}>{tool.title}</Text>
                <Text style={{ color: colors.muted, fontSize: 11, lineHeight: 15 }} numberOfLines={2}>
                  {tool.description}
                </Text>
              </View>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>

      {/* Tool Action Modal */}
      <Modal visible={Boolean(selectedTool)} transparent animationType="slide" onRequestClose={() => setSelectedTool(null)}>
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" }}>
          <View
            style={{
              backgroundColor: colors.card,
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              padding: 22,
              gap: 14,
            }}
          >
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ fontSize: 19, fontWeight: "800", color: colors.text }}>{selectedTool?.title}</Text>
              <TouchableOpacity onPress={() => setSelectedTool(null)}>
                <Feather name="x" size={22} color={colors.muted} />
              </TouchableOpacity>
            </View>
            <Text style={{ fontSize: 13, color: colors.muted }}>{selectedTool?.description}</Text>

            {selectedTool?.id === "remove_bg" && engineMode === "local" ? (
              <View
                style={{
                  backgroundColor: colors.elevated,
                  borderRadius: 14,
                  padding: 12,
                  gap: 8,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <Text style={{ color: colors.text, fontWeight: "700", fontSize: 13 }}>
                    U2-Netp Model (4.6 MB)
                  </Text>
                  <Text style={{ color: aiReady ? "#00C2A8" : "#F59E0B", fontWeight: "700", fontSize: 11 }}>
                    {aiReady ? "Ready offline" : "Not downloaded"}
                  </Text>
                </View>
                {aiProgressText ? (
                  <Text style={{ color: colors.muted, fontSize: 11 }}>{aiProgressText}</Text>
                ) : null}
                {!aiReady ? (
                  <TouchableOpacity
                    onPress={handleDownloadAiModel}
                    disabled={aiDownloading || !isAiModuleAvailable}
                    style={{
                      backgroundColor: aiDownloading || !isAiModuleAvailable ? colors.border : "#00C2A8",
                      borderRadius: 10,
                      paddingVertical: 10,
                      alignItems: "center",
                    }}
                  >
                    {aiDownloading ? (
                      <ActivityIndicator color="#FFF" size="small" />
                    ) : (
                      <Text style={{ color: "#FFF", fontWeight: "700", fontSize: 13 }}>
                        {isAiModuleAvailable ? "Download AI Model (4.6 MB)" : "Requires Android APK"}
                      </Text>
                    )}
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}

            {selectedTool && !needsTextOnly(selectedTool.id) ? (
              <TouchableOpacity
                onPress={handlePickToolFiles}
                disabled={busy}
                style={{
                  borderWidth: 1.5,
                  borderStyle: "dashed",
                  borderColor: colors.primary,
                  borderRadius: 14,
                  padding: 16,
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <Feather name="upload" size={20} color={colors.primary} />
                <Text style={{ color: colors.text, fontWeight: "600", fontSize: 13 }}>
                  {pickedFiles.length > 0
                    ? `${pickedFiles.length} file(s) selected — tap to add more`
                    : selectedTool.multiple
                      ? "Select multiple files"
                      : "Select file"}
                </Text>
                {pickedFiles.length > 0 ? (
                  <Text style={{ color: colors.muted, fontSize: 11 }} numberOfLines={2}>
                    {pickedFiles.map((f) => f.name).join(", ")}
                  </Text>
                ) : null}
              </TouchableOpacity>
            ) : null}

            {selectedTool?.id === "qr_generate" ? (
              <TextInput
                value={textInput}
                onChangeText={setTextInput}
                placeholder="Enter URL or text to encode..."
                placeholderTextColor={colors.muted}
                style={{
                  backgroundColor: colors.elevated,
                  borderRadius: 12,
                  padding: 12,
                  color: colors.text,
                  fontSize: 14,
                }}
              />
            ) : null}

            {selectedTool?.id === "text_to_pdf" ? (
              <TextInput
                value={textInput}
                onChangeText={setTextInput}
                multiline
                numberOfLines={6}
                textAlignVertical="top"
                placeholder={"# My Notes\n\nWrite Markdown or plain text here..."}
                placeholderTextColor={colors.muted}
                style={{
                  backgroundColor: colors.elevated,
                  borderRadius: 12,
                  padding: 12,
                  color: colors.text,
                  fontSize: 13,
                  minHeight: 120,
                }}
              />
            ) : null}

            {selectedTool?.id === "image_compress" ? (
              <TextInput
                value={textInput}
                onChangeText={setTextInput}
                keyboardType="numeric"
                placeholder="Quality 15 – 100 (default 60)"
                placeholderTextColor={colors.muted}
                style={{
                  backgroundColor: colors.elevated,
                  borderRadius: 12,
                  padding: 12,
                  color: colors.text,
                  fontSize: 14,
                }}
              />
            ) : null}

            {selectedTool?.id === "archive_create" ? (
              <>
                <TextInput
                  value={textInput}
                  onChangeText={setTextInput}
                  placeholder="Archive name (e.g. my_files)"
                  placeholderTextColor={colors.muted}
                  style={{
                    backgroundColor: colors.elevated,
                    borderRadius: 12,
                    padding: 12,
                    color: colors.text,
                    fontSize: 14,
                  }}
                />
                <View style={{ flexDirection: "row", gap: 8 }}>
                  {["zip", "7z", "tar.gz"].map((fmt) => (
                    <TouchableOpacity
                      key={fmt}
                      onPress={() => setExtraOption(fmt)}
                      style={{
                        flex: 1,
                        paddingVertical: 10,
                        borderRadius: 10,
                        backgroundColor: extraOption === fmt ? colors.primary : colors.elevated,
                        alignItems: "center",
                      }}
                    >
                      <Text style={{ color: extraOption === fmt ? "#FFF" : colors.text, fontWeight: "700" }}>
                        {fmt.toUpperCase()}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            ) : null}

            {selectedTool?.id === "pdf_protect" || selectedTool?.id === "pdf_unlock" ? (
              <TextInput
                value={textInput}
                onChangeText={setTextInput}
                secureTextEntry
                placeholder={selectedTool.id === "pdf_protect" ? "Enter new PDF password" : "Enter current PDF password"}
                placeholderTextColor={colors.muted}
                style={{
                  backgroundColor: colors.elevated,
                  borderRadius: 12,
                  padding: 12,
                  color: colors.text,
                  fontSize: 14,
                }}
              />
            ) : null}

            {selectedTool?.id === "pdf_to_images" ? (
              <View style={{ flexDirection: "row", gap: 8 }}>
                {["png", "jpg"].map((fmt) => (
                  <TouchableOpacity
                    key={fmt}
                    onPress={() => setExtraOption(fmt)}
                    style={{
                      flex: 1,
                      paddingVertical: 10,
                      borderRadius: 10,
                      backgroundColor: extraOption === fmt ? colors.primary : colors.elevated,
                      alignItems: "center",
                    }}
                  >
                    <Text style={{ color: extraOption === fmt ? "#FFF" : colors.text, fontWeight: "700" }}>
                      {fmt.toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}

            {selectedTool?.id === "pdf_split" ? (
              <TextInput
                value={textInput}
                onChangeText={setTextInput}
                placeholder="Page range (e.g. 1-3, 5)"
                placeholderTextColor={colors.muted}
                style={{
                  backgroundColor: colors.elevated,
                  borderRadius: 12,
                  padding: 12,
                  color: colors.text,
                  fontSize: 14,
                }}
              />
            ) : null}

            <TouchableOpacity
              onPress={handleRunTool}
              disabled={busy || !canRun}
              style={{
                backgroundColor: busy || !canRun ? colors.elevated : colors.primary,
                borderRadius: 14,
                paddingVertical: 14,
                alignItems: "center",
              }}
            >
              {busy ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={{ color: canRun ? "#FFFFFF" : colors.muted, fontSize: 15, fontWeight: "700" }}>
                  Run Tool
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
