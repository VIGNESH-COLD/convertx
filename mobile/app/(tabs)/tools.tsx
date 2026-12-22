import { Feather } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  Alert,
  Modal,
  Platform,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppButton, AppInput, Card, Chip, GridTile } from "@/components/UI";
import { useConversion } from "@/context/ConversionContext";
import { runSpecialTool, uploadFile } from "@/services/api";
import { runLocalToolJob } from "@/services/localConverters";
import { COLORS, FONT, RADIUS, SPACE } from "@/theme/design";
import { SpecialTool } from "@/types/api";
import {
  downloadAiModel,
  getAiModelStatus,
  isAiModuleAvailable,
  subscribeAiProgress,
} from "../../modules/convertx-ai";

const TOOL_GROUPS: Array<{
  title: string;
  items: Array<{ id: string; label: string; subtitle: string }>;
}> = [
  {
    title: "PDF",
    items: [
      { id: "pdf_merge", label: "Merge", subtitle: "Combine PDFs" },
      { id: "pdf_split", label: "Split", subtitle: "Pick page ranges" },
      { id: "pdf_compress", label: "Compress", subtitle: "Smaller file size" },
      { id: "pdf_protect", label: "Protect", subtitle: "Add a password" },
      { id: "pdf_unlock", label: "Unlock", subtitle: "Remove password" },
      { id: "pdf_to_images", label: "PDF to images", subtitle: "PNG or JPG" },
      { id: "images_to_pdf", label: "Images to PDF", subtitle: "Combine photos" },
      { id: "text_to_pdf", label: "Text to PDF", subtitle: "Notes or Markdown" },
    ],
  },
  {
    title: "Photos and video",
    items: [
      { id: "remove_bg", label: "Remove background", subtitle: "On-device AI" },
      { id: "image_compress", label: "Compress image", subtitle: "JPG, PNG, WebP" },
      { id: "video_compress", label: "Compress video", subtitle: "720p H.264" },
    ],
  },
  {
    title: "Files",
    items: [
      { id: "archive_create", label: "Create archive", subtitle: "ZIP, 7Z, TAR.GZ" },
      { id: "archive_extract", label: "Extract archive", subtitle: "ZIP, 7Z, TAR, RAR4" },
      { id: "qr_generate", label: "QR code", subtitle: "SVG, PNG, or JPG" },
    ],
  },
];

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

  const toolsById = useMemo(() => {
    const map: Record<string, SpecialTool> = {};
    for (const t of capabilities.tools) map[t.id] = t;
    return map;
  }, [capabilities.tools]);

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
    <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.bg }} edges={["top"]}>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: SPACE.screenX,
          paddingTop: 12,
          paddingBottom: 28,
          gap: SPACE.gap,
        }}
        showsVerticalScrollIndicator={false}
      >
        <Text style={{ fontFamily: FONT.bold, fontSize: 26, lineHeight: 32, letterSpacing: -0.4, color: COLORS.text }}>
          Tools
        </Text>

        {TOOL_GROUPS.map((group) => (
          <View key={group.title} style={{ gap: 10 }}>
            <Text style={{ fontFamily: FONT.bold, fontSize: 15, lineHeight: 20, color: COLORS.text }}>
              {group.title}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: SPACE.gridGap }}>
              {group.items.map((item) => {
                const tool = toolsById[item.id];
                if (!tool) return null;
                return (
                  <GridTile
                    key={item.id}
                    title={item.label}
                    subtitle={item.subtitle}
                    style={{ width: "48.8%" }}
                    onPress={() => openTool(tool)}
                  />
                );
              })}
            </View>
          </View>
        ))}
      </ScrollView>

      {/* Tool Action Bottom Sheet */}
      <Modal
        visible={Boolean(selectedTool)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedTool(null)}
      >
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
              <Text style={{ fontFamily: FONT.bold, fontSize: 18, color: COLORS.text }}>
                {selectedTool?.title}
              </Text>
              <TouchableOpacity
                onPress={() => setSelectedTool(null)}
                hitSlop={8}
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

            <Text style={{ fontFamily: FONT.regular, fontSize: 12, color: COLORS.muted, lineHeight: 17 }}>
              {selectedTool?.description}
            </Text>

            {selectedTool?.id === "remove_bg" && engineMode === "local" ? (
              <Card variant={aiReady ? "soft" : "warning"} padding={12}>
                <View style={{ gap: 8 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                    <Text style={{ fontFamily: FONT.semibold, color: COLORS.text, fontSize: 13 }}>
                      U2-Netp Model (4.6 MB)
                    </Text>
                    <Text style={{ fontFamily: FONT.semibold, color: aiReady ? COLORS.primary : COLORS.warning, fontSize: 12 }}>
                      {aiReady ? "Ready offline" : "Not installed"}
                    </Text>
                  </View>
                  {aiProgressText ? (
                    <Text style={{ fontFamily: FONT.regular, color: COLORS.muted, fontSize: 12 }}>
                      {aiProgressText}
                    </Text>
                  ) : null}
                  {!aiReady ? (
                    <AppButton
                      label={isAiModuleAvailable ? "Download AI Model (4.6 MB)" : "Requires Android APK"}
                      icon="download"
                      variant="primary"
                      compact
                      loading={aiDownloading}
                      disabled={!isAiModuleAvailable}
                      onPress={handleDownloadAiModel}
                    />
                  ) : null}
                </View>
              </Card>
            ) : null}

            {selectedTool && !needsTextOnly(selectedTool.id) ? (
              <TouchableOpacity onPress={handlePickToolFiles} disabled={busy} activeOpacity={0.85}>
                <Card variant={pickedFiles.length > 0 ? "soft" : "surface"} padding={16}>
                  <View style={{ alignItems: "center", gap: 6 }}>
                    <Feather name="upload" size={20} color={COLORS.primary} />
                    <Text style={{ fontFamily: FONT.semibold, color: COLORS.text, fontSize: 13 }}>
                      {pickedFiles.length > 0
                        ? `${pickedFiles.length} file(s) selected — tap to add more`
                        : selectedTool.multiple
                          ? "Select multiple files"
                          : "Select file"}
                    </Text>
                    {pickedFiles.length > 0 ? (
                      <Text style={{ fontFamily: FONT.regular, color: COLORS.muted, fontSize: 12 }} numberOfLines={2}>
                        {pickedFiles.map((f) => f.name).join(", ")}
                      </Text>
                    ) : null}
                  </View>
                </Card>
              </TouchableOpacity>
            ) : null}

            {selectedTool?.id === "qr_generate" ? (
              <>
                <AppInput
                  icon="link"
                  value={textInput}
                  onChangeText={setTextInput}
                  placeholder="Enter URL or text to encode..."
                />
                <View style={{ flexDirection: "row", gap: 8 }}>
                  {["svg", "png", "jpg"].map((fmt) => (
                    <Chip
                      key={fmt}
                      label={fmt.toUpperCase()}
                      active={extraOption === fmt}
                      onPress={() => setExtraOption(fmt)}
                      style={{ flex: 1 }}
                    />
                  ))}
                </View>
              </>
            ) : null}

            {selectedTool?.id === "text_to_pdf" ? (
              <AppInput
                value={textInput}
                onChangeText={setTextInput}
                multiline
                numberOfLines={5}
                textAlignVertical="top"
                placeholder={"# My Notes\n\nWrite Markdown or plain text here..."}
              />
            ) : null}

            {selectedTool?.id === "image_compress" ? (
              <AppInput
                icon="sliders"
                value={textInput}
                onChangeText={setTextInput}
                keyboardType="numeric"
                placeholder="Quality 15 – 100 (default 60)"
              />
            ) : null}

            {selectedTool?.id === "archive_create" ? (
              <>
                <AppInput
                  icon="archive"
                  value={textInput}
                  onChangeText={setTextInput}
                  placeholder="Archive name (e.g. my_files)"
                />
                <View style={{ flexDirection: "row", gap: 8 }}>
                  {["zip", "7z", "tar.gz"].map((fmt) => (
                    <Chip
                      key={fmt}
                      label={fmt.toUpperCase()}
                      active={extraOption === fmt}
                      onPress={() => setExtraOption(fmt)}
                      style={{ flex: 1 }}
                    />
                  ))}
                </View>
              </>
            ) : null}

            {selectedTool?.id === "pdf_protect" || selectedTool?.id === "pdf_unlock" ? (
              <AppInput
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
                  <Chip
                    key={fmt}
                    label={fmt.toUpperCase()}
                    active={extraOption === fmt}
                    onPress={() => setExtraOption(fmt)}
                    style={{ flex: 1 }}
                  />
                ))}
              </View>
            ) : null}

            {selectedTool?.id === "pdf_split" ? (
              <AppInput
                icon="scissors"
                value={textInput}
                onChangeText={setTextInput}
                placeholder="Page range (e.g. 1-3, 5)"
              />
            ) : null}

            <AppButton
              label="Run tool"
              variant="primary"
              loading={busy}
              disabled={!canRun}
              onPress={handleRunTool}
            />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
