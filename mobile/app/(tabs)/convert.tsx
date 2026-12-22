import { Feather } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import React, { useState } from "react";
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
import { validateAndRegisterLocalFile } from "@/core/fileValidation";
import { useConversion } from "@/context/ConversionContext";
import { useTheme } from "@/context/ThemeContext";
import { deleteUploadedFile, uploadFile } from "@/services/api";
import { PickedLocalFile } from "@/types/api";
import { formatBytes } from "@/utils/format";

export default function ConvertScreen() {
  const router = useRouter();
  const { colors } = useTheme();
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
            ? `Inspecting ${f.name} on device (${i + 1}/${picked.length})...`
            : `Uploading & validating ${f.name} (${i + 1}/${picked.length})...`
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

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={["top"]}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 18, paddingBottom: 40 }}>
        {/* Header */}
        <View style={{ gap: 4 }}>
          <Text style={{ fontSize: 24, fontWeight: "800", color: colors.text }}>
            {engineMode === "local" ? "Pick Files (On-Device)" : "Upload Files (Cloud)"}
          </Text>
          <Text style={{ fontSize: 13, color: colors.muted }}>
            {engineMode === "local"
              ? "Works 24/7 offline • Magic-byte check • Files never leave your phone"
              : "Magic-byte format detection • Multi-file batch ready"}
          </Text>
        </View>

        {presetFilterSource && presetFilterTarget ? (
          <View
            style={{
              backgroundColor: `${colors.primary}18`,
              borderColor: `${colors.primary}45`,
              borderWidth: 1,
              borderRadius: 14,
              padding: 12,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <Text style={{ color: colors.primary, fontWeight: "600", fontSize: 13 }}>
              Quick shortcut: {presetFilterSource.toUpperCase()} → {presetFilterTarget.toUpperCase()}
            </Text>
            <TouchableOpacity onPress={() => setPresetShortcut(null, null)}>
              <Feather name="x" size={16} color={colors.primary} />
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Dropzone */}
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={handlePickDocuments}
          disabled={uploading}
          style={{
            backgroundColor: colors.card,
            borderRadius: 22,
            borderWidth: 2,
            borderStyle: "dashed",
            borderColor: colors.primary,
            padding: 28,
            alignItems: "center",
            gap: 10,
          }}
        >
          {uploading ? (
            <>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={{ color: colors.text, fontWeight: "600", textAlign: "center" }}>
                {uploadStatus}
              </Text>
            </>
          ) : (
            <>
              <View
                style={{
                  width: 60,
                  height: 60,
                  borderRadius: 20,
                  backgroundColor: `${colors.primary}18`,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Feather name="smartphone" size={28} color={colors.primary} />
              </View>
              <Text style={{ fontSize: 17, fontWeight: "700", color: colors.text }}>
                Tap to select files
              </Text>
              <Text style={{ fontSize: 12, color: colors.muted, textAlign: "center", lineHeight: 18 }}>
                Offline ready: PDF, DOCX, EPUB, ZIP/7Z/TAR.GZ/RAR4, MP4/MOV/MKV/GIF, MP3/WAV/FLAC, SVG &amp; Images, XLSX, CSV, JSON, XML, MD &amp; HTML
              </Text>
            </>
          )}
        </TouchableOpacity>

        {/* Quick source buttons */}
        <View style={{ flexDirection: "row", gap: 10 }}>
          <TouchableOpacity
            onPress={handlePickDocuments}
            disabled={uploading}
            style={{
              flex: 1,
              backgroundColor: colors.card,
              borderRadius: 14,
              borderWidth: 1,
              borderColor: colors.border,
              padding: 13,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
            }}
          >
            <Feather name="folder" size={18} color={colors.primary} />
            <Text style={{ color: colors.text, fontWeight: "600", fontSize: 13 }}>Files</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={handlePickMedia}
            disabled={uploading}
            style={{
              flex: 1,
              backgroundColor: colors.card,
              borderRadius: 14,
              borderWidth: 1,
              borderColor: colors.border,
              padding: 13,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
            }}
          >
            <Feather name="image" size={18} color={colors.secondary} />
            <Text style={{ color: colors.text, fontWeight: "600", fontSize: 13 }}>Photos &amp; Video</Text>
          </TouchableOpacity>
        </View>

        {error ? (
          <View
            style={{
              backgroundColor: "#EF444418",
              borderColor: "#EF444445",
              borderWidth: 1,
              borderRadius: 14,
              padding: 12,
              flexDirection: "row",
              gap: 8,
              alignItems: "center",
            }}
          >
            <Feather name="alert-triangle" size={18} color={colors.danger} />
            <Text style={{ color: colors.danger, fontSize: 13, flex: 1 }}>{error}</Text>
          </View>
        ) : null}

        {/* Selected queue */}
        {selectedFiles.length > 0 ? (
          <View style={{ gap: 12 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ fontSize: 16, fontWeight: "700", color: colors.text }}>
                Selected Files ({selectedFiles.length})
              </Text>
              <TouchableOpacity onPress={clearSelectedFiles}>
                <Text style={{ color: colors.danger, fontSize: 13, fontWeight: "600" }}>Clear All</Text>
              </TouchableOpacity>
            </View>

            {selectedFiles.map((file) => (
              <View
                key={file.id}
                style={{
                  backgroundColor: colors.card,
                  borderRadius: 18,
                  borderWidth: 1,
                  borderColor: colors.border,
                  padding: 14,
                  gap: 10,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text }} numberOfLines={1}>
                      {file.original_filename}
                    </Text>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <FormatBadge format={file.detected_format} category={file.category} size="sm" />
                      <Text style={{ fontSize: 12, color: colors.muted }}>{formatBytes(file.size_bytes)}</Text>
                      <Text style={{ fontSize: 11, color: file.compatible_targets.length ? colors.secondary : colors.warning }}>
                        {file.compatible_targets.length ? `✓ ${file.compatible_targets.length} formats` : "Not in Phase 1"}
                      </Text>
                    </View>
                  </View>
                  <TouchableOpacity
                    onPress={() => handleRemove(file.id)}
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 10,
                      backgroundColor: "#EF444415",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Feather name="trash-2" size={16} color={colors.danger} />
                  </TouchableOpacity>
                </View>

                {file.warning ? (
                  <Text style={{ fontSize: 11, color: colors.warning }}>⚠ {file.warning}</Text>
                ) : null}

                {selectedFiles.length === 1 ? (
                  <FilePreviewer
                    previewPath={file.preview_url}
                    format={file.detected_format}
                    localUri={file.localUri}
                    height={160}
                  />
                ) : null}
              </View>
            ))}

            <TouchableOpacity
              onPress={() => router.push("/configure")}
              style={{
                backgroundColor: colors.primary,
                borderRadius: 16,
                paddingVertical: 16,
                alignItems: "center",
                flexDirection: "row",
                justifyContent: "center",
                gap: 8,
                marginTop: 4,
              }}
            >
              <Text style={{ color: "#FFFFFF", fontSize: 16, fontWeight: "700" }}>
                Choose Output Format ({selectedFiles.length})
              </Text>
              <Feather name="arrow-right" size={18} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
