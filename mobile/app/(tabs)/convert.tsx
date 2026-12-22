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
import { GlassBackdrop } from "@/components/GlassBackdrop";
import { GlassButton, GlassCard, GlassChip } from "@/components/GlassUI";
import { useConversion } from "@/context/ConversionContext";
import { validateAndRegisterLocalFile } from "@/core/fileValidation";
import { deleteUploadedFile, uploadFile } from "@/services/api";
import { GLASS } from "@/theme/glass";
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
    <GlassBackdrop>
      <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 112, gap: 18 }}
          showsVerticalScrollIndicator={false}
        >
          {/* Header */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <TouchableOpacity
              onPress={() => router.back()}
              style={{
                width: 40,
                height: 40,
                borderRadius: 14,
                backgroundColor: GLASS.surfaceCard,
                borderWidth: 1,
                borderColor: GLASS.borderStrong,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Feather name="arrow-left" size={18} color={GLASS.text} />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 23, fontWeight: "800", color: GLASS.text, letterSpacing: -0.4 }}>
                Select Files
              </Text>
              <Text style={{ fontSize: 12, color: GLASS.textSecondary }}>
                {engineMode === "local"
                  ? "Private on-device detection via file signatures"
                  : "Upload files to your connected backend"}
              </Text>
            </View>
          </View>

          {presetFilterSource && presetFilterTarget ? (
            <GlassCard tier="emerald" radius={GLASS.radiusMd} padding={12}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text style={{ color: GLASS.emeraldDeep, fontWeight: "700", fontSize: 13 }}>
                  Shortcut: {presetFilterSource.toUpperCase()} → {presetFilterTarget.toUpperCase()}
                </Text>
                <TouchableOpacity onPress={() => setPresetShortcut(null, null)}>
                  <Feather name="x" size={16} color={GLASS.emeraldDeep} />
                </TouchableOpacity>
              </View>
            </GlassCard>
          ) : null}

          {/* Large Glass Upload Panel */}
          <TouchableOpacity activeOpacity={0.88} disabled={uploading} onPress={handlePickDocuments}>
            <GlassCard tier="hero" blur blurIntensity={28} radius={GLASS.radiusXl} padding={28}>
              <View style={{ alignItems: "center", gap: 12 }}>
                {uploading ? (
                  <>
                    <ActivityIndicator size="large" color={GLASS.emerald} />
                    <Text style={{ color: GLASS.text, fontWeight: "700", textAlign: "center" }}>
                      {uploadStatus}
                    </Text>
                  </>
                ) : (
                  <>
                    <View
                      style={{
                        width: 66,
                        height: 66,
                        borderRadius: 22,
                        backgroundColor: GLASS.emeraldMist,
                        borderWidth: 1.5,
                        borderColor: GLASS.emeraldBorder,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Feather name="upload-cloud" size={30} color={GLASS.emerald} />
                    </View>
                    <Text style={{ fontSize: 18, fontWeight: "800", color: GLASS.text }}>
                      Tap to choose files
                    </Text>
                    <Text style={{ fontSize: 12, color: GLASS.textSecondary, textAlign: "center", lineHeight: 18 }}>
                      PDF, DOCX, EPUB, ZIP/7Z/TAR.GZ/RAR4, MP4/MOV/MKV/GIF, MP3/WAV/FLAC, SVG, Images &amp; Data
                    </Text>
                  </>
                )}
              </View>
            </GlassCard>
          </TouchableOpacity>

          {/* Source Actions */}
          <View style={{ flexDirection: "row", gap: 10 }}>
            <GlassButton
              label="Browse Storage"
              icon="folder"
              variant="secondary"
              compact
              disabled={uploading}
              style={{ flex: 1 }}
              onPress={handlePickDocuments}
            />
            <GlassButton
              label="Photos & Video"
              icon="image"
              variant="peach"
              compact
              disabled={uploading}
              style={{ flex: 1 }}
              onPress={handlePickMedia}
            />
          </View>

          {error ? (
            <GlassCard tier="subtle" radius={GLASS.radiusMd} padding={12} style={{ borderColor: GLASS.dangerBorder }}>
              <Text style={{ color: GLASS.danger, fontSize: 13, fontWeight: "600" }}>{error}</Text>
            </GlassCard>
          ) : null}

          {/* Type Filter Chips */}
          {selectedFiles.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {TYPE_FILTERS.map((f) => (
                <GlassChip
                  key={f}
                  label={f === "all" ? `All (${selectedFiles.length})` : f.charAt(0).toUpperCase() + f.slice(1)}
                  active={typeFilter === f}
                  onPress={() => setTypeFilter(f)}
                />
              ))}
            </ScrollView>
          ) : null}

          {/* Selected Files (Emerald Glass Highlight) */}
          {selectedFiles.length > 0 ? (
            <View style={{ gap: 12 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={{ fontSize: 16, fontWeight: "800", color: GLASS.text }}>
                  Selected ({displayedFiles.length})
                </Text>
                <TouchableOpacity onPress={clearSelectedFiles}>
                  <Text style={{ color: GLASS.danger, fontSize: 13, fontWeight: "700" }}>Clear All</Text>
                </TouchableOpacity>
              </View>

              {displayedFiles.map((file) => (
                <GlassCard key={file.id} tier="emerald" radius={GLASS.radiusLg} padding={14}>
                  <View style={{ gap: 10 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <View style={{ flex: 1, gap: 5 }}>
                        <Text style={{ color: GLASS.text, fontWeight: "800", fontSize: 14 }} numberOfLines={1}>
                          {file.original_filename}
                        </Text>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                          <FormatBadge format={file.detected_format} category={file.category} size="sm" />
                          <Text style={{ fontSize: 12, color: GLASS.textSecondary }}>
                            {formatBytes(file.size_bytes)}
                          </Text>
                          <Text style={{ fontSize: 10, color: GLASS.emeraldDeep, fontWeight: "700", textTransform: "uppercase" }}>
                            {file.detection_method}
                          </Text>
                        </View>
                      </View>
                      <TouchableOpacity
                        onPress={() => handleRemove(file.id)}
                        style={{
                          width: 34,
                          height: 34,
                          borderRadius: 11,
                          backgroundColor: GLASS.dangerMist,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Feather name="trash-2" size={15} color={GLASS.danger} />
                      </TouchableOpacity>
                    </View>

                    {file.warning ? (
                      <Text style={{ color: GLASS.warning, fontSize: 11, fontWeight: "600" }}>⚠ {file.warning}</Text>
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
                </GlassCard>
              ))}

              <GlassButton
                label={
                  selectedFiles.length > 1
                    ? `Configure Batch (${selectedFiles.length} Files)`
                    : "Choose Output Format"
                }
                icon="arrow-right"
                variant="primary"
                onPress={() => router.push("/configure")}
              />
            </View>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </GlassBackdrop>
  );
}
