import { Feather } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { FormatBadge } from "@/components/Brand";
import { FilePreviewer } from "@/components/FilePreviewer";
import { AppButton, Card, Chip } from "@/components/UI";
import { useConversion } from "@/context/ConversionContext";
import { validateAndRegisterLocalFile } from "@/core/fileValidation";
import { deleteUploadedFile, uploadFile } from "@/services/api";
import { COLORS, FONT, RADIUS, SPACE } from "@/theme/design";
import { PickedLocalFile } from "@/types/api";
import { formatBytes } from "@/utils/format";

const TYPE_FILTERS = ["all", "document", "image", "video", "audio", "archive"] as const;

export default function ConvertScreen() {
  const router = useRouter();
  const {
    engineMode,
    selectedFiles,
    addSelectedFiles,
    removeSelectedFile,
    clearSelectedFiles,
    presetFilterSource,
    presetFilterTarget,
    setPresetShortcut,
  } = useConversion();

  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<(typeof TYPE_FILTERS)[number]>("all");

  const ingestPickedFiles = async (picked: PickedLocalFile[]) => {
    if (!picked.length) return;
    setUploading(true);
    setError(null);
    const registered = [];
    try {
      for (let i = 0; i < picked.length; i++) {
        const f = picked[i];
        setUploadStatus(
          engineMode === "local"
            ? `Inspecting ${f.name} (${i + 1}/${picked.length})...`
            : `Uploading ${f.name} (${i + 1}/${picked.length})...`
        );
        const meta =
          engineMode === "local"
            ? await validateAndRegisterLocalFile(f)
            : await uploadFile(f);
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

  const handlePickDocuments = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: "*/*",
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets) return;
      const picked: PickedLocalFile[] = result.assets.map((asset) => ({
        uri: asset.uri,
        name: asset.name,
        size: asset.size,
        mimeType: asset.mimeType,
        webFile: (asset as unknown as { file?: File }).file,
      }));
      await ingestPickedFiles(picked);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open file picker.");
    }
  };

  const handlePickMedia = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.All,
        allowsMultipleSelection: true,
        quality: 1,
      });
      if (result.canceled || !result.assets) return;
      const picked: PickedLocalFile[] = result.assets.map((asset, i) => ({
        uri: asset.uri,
        name: asset.fileName || `media_${Date.now()}_${i}.${asset.type === "video" ? "mp4" : "jpg"}`,
        size: asset.fileSize,
        mimeType: asset.mimeType,
      }));
      await ingestPickedFiles(picked);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open photo library.");
    }
  };

  const handleRemove = async (fileId: string) => {
    removeSelectedFile(fileId);
    if (engineMode === "cloud") {
      try {
        await deleteUploadedFile(fileId);
      } catch {
        // ignore
      }
    }
  };

  const displayedFiles = useMemo(() => {
    if (typeFilter === "all") return selectedFiles;
    return selectedFiles.filter((f) => f.category === typeFilter);
  }, [selectedFiles, typeFilter]);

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
        {/* Header */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 }}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={{
              width: 44,
              height: 44,
              borderRadius: RADIUS.button,
              backgroundColor: COLORS.surface,
              borderWidth: 1,
              borderColor: COLORS.border,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Feather name="arrow-left" size={18} color={COLORS.text} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: FONT.bold, fontSize: 22, color: COLORS.text }}>
              Select files
            </Text>
            <Text style={{ fontFamily: FONT.regular, fontSize: 12, color: COLORS.muted }}>
              {engineMode === "local"
                ? "On-device signature detection"
                : "Upload to connected backend"}
            </Text>
          </View>
        </View>

        {presetFilterSource && presetFilterTarget ? (
          <Card variant="soft" padding={12}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={{ fontFamily: FONT.semibold, color: COLORS.primary, fontSize: 13 }}>
                Shortcut: {presetFilterSource.toUpperCase()} → {presetFilterTarget.toUpperCase()}
              </Text>
              <TouchableOpacity onPress={() => setPresetShortcut(null, null)} hitSlop={8}>
                <Feather name="x" size={16} color={COLORS.primary} />
              </TouchableOpacity>
            </View>
          </Card>
        ) : null}

        {/* Upload Hero Panel */}
        <TouchableOpacity activeOpacity={0.9} disabled={uploading} onPress={handlePickDocuments}>
          <Card variant="hero" padding={22}>
            <View style={{ alignItems: "center", gap: 10 }}>
              {uploading ? (
                <>
                  <ActivityIndicator size="large" color={COLORS.white} />
                  <Text style={{ fontFamily: FONT.semibold, color: COLORS.white, textAlign: "center", fontSize: 13 }}>
                    {uploadStatus}
                  </Text>
                </>
              ) : (
                <>
                  <Feather name="upload-cloud" size={28} color={COLORS.white} />
                  <Text style={{ fontFamily: FONT.bold, fontSize: 17, color: COLORS.white }}>
                    Tap to choose files
                  </Text>
                  <Text style={{ fontFamily: FONT.regular, fontSize: 12, color: COLORS.soft, textAlign: "center", lineHeight: 17 }}>
                    PDF, DOCX, DOC, PPTX, PPT, ODT, RTF, EPUB, XLSX, MP4, MKV, AVI, MOV, WebM, GIF, MP3, WAV, FLAC, OGG, AVIF, TIFF, ICO, SVG, ZIP, 7Z, RAR4
                  </Text>
                </>
              )}
            </View>
          </Card>
        </TouchableOpacity>

        {/* Source Buttons */}
        <View style={{ flexDirection: "row", gap: 8 }}>
          <AppButton
            label="Browse storage"
            icon="folder"
            variant="soft"
            compact
            disabled={uploading}
            style={{ flex: 1 }}
            onPress={handlePickDocuments}
          />
          <AppButton
            label="Photos and video"
            icon="image"
            variant="soft"
            compact
            disabled={uploading}
            style={{ flex: 1 }}
            onPress={handlePickMedia}
          />
        </View>

        {error ? (
          <Card variant="danger" padding={12}>
            <Text style={{ fontFamily: FONT.semibold, color: COLORS.danger, fontSize: 13 }}>{error}</Text>
          </Card>
        ) : null}

        {/* Type Filter Chips */}
        {selectedFiles.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {TYPE_FILTERS.map((f) => (
              <Chip
                key={f}
                label={f === "all" ? `All (${selectedFiles.length})` : f.charAt(0).toUpperCase() + f.slice(1)}
                active={typeFilter === f}
                onPress={() => setTypeFilter(f)}
              />
            ))}
          </ScrollView>
        ) : null}

        {/* Selected Files */}
        {selectedFiles.length > 0 ? (
          <View style={{ gap: 10 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ fontFamily: FONT.bold, fontSize: 15, color: COLORS.text }}>
                Selected ({displayedFiles.length})
              </Text>
              <TouchableOpacity onPress={clearSelectedFiles} style={{ minHeight: 44, justifyContent: "center" }}>
                <Text style={{ fontFamily: FONT.semibold, color: COLORS.danger, fontSize: 13 }}>Clear all</Text>
              </TouchableOpacity>
            </View>

            {displayedFiles.map((file) => (
              <Card key={file.id} padding={14}>
                <View style={{ gap: 10 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text style={{ fontFamily: FONT.semibold, color: COLORS.text, fontSize: 13 }} numberOfLines={1}>
                        {file.original_filename}
                      </Text>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <FormatBadge format={file.detected_format} size="sm" />
                        <Text style={{ fontFamily: FONT.regular, fontSize: 12, color: COLORS.muted }}>
                          {formatBytes(file.size_bytes)} · {file.detection_method}
                        </Text>
                      </View>
                    </View>
                    <TouchableOpacity
                      onPress={() => handleRemove(file.id)}
                      style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 8 }}
                    >
                      <Text style={{ fontFamily: FONT.semibold, fontSize: 13, color: COLORS.danger }}>Remove</Text>
                    </TouchableOpacity>
                  </View>

                  {file.warning ? (
                    <Text style={{ fontFamily: FONT.regular, color: COLORS.warning, fontSize: 12 }}>
                      ⚠ {file.warning}
                    </Text>
                  ) : null}

                  {selectedFiles.length === 1 ? (
                    <FilePreviewer
                      localUri={file.localUri}
                      previewPath={file.preview_url}
                      format={file.detected_format}
                      height={150}
                    />
                  ) : null}
                </View>
              </Card>
            ))}

            <AppButton
              label={
                selectedFiles.length > 1
                  ? `Configure batch (${selectedFiles.length} files)`
                  : "Choose output format"
              }
              variant="primary"
              onPress={() => router.push("/configure")}
            />
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
