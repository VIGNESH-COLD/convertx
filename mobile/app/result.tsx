import { Feather } from "@expo/vector-icons";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import { FormatBadge } from "@/components/Brand";
import { FilePreviewer } from "@/components/FilePreviewer";
import { useConversion } from "@/context/ConversionContext";
import { useTheme } from "@/context/ThemeContext";
import { resolveAbsoluteUrl } from "@/services/api";
import { formatBytes } from "@/utils/format";

export default function ResultScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { activeJob, clearSelectedFiles, deleteJob } = useConversion();
  const [busyAction, setBusyAction] = useState<string | null>(null);

  if (!activeJob) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" }}>
        <TouchableOpacity
          onPress={() => router.replace("/(tabs)")}
          style={{ backgroundColor: colors.primary, paddingHorizontal: 22, paddingVertical: 12, borderRadius: 12 }}
        >
          <Text style={{ color: "#FFF", fontWeight: "700" }}>Back Home</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const isLocalUri = Boolean(activeJob.download_url?.startsWith("file://") || activeJob.download_url?.startsWith("blob:"));

  const handleSaveOrOpen = async () => {
    if (!activeJob.download_url) return;
    setBusyAction("download");
    try {
      if (Platform.OS === "web") {
        await Linking.openURL(isLocalUri ? activeJob.download_url : await resolveAbsoluteUrl(activeJob.download_url));
      } else if (isLocalUri) {
        // Offer Android Storage Access Framework or direct share-to-save
        const canShare = await Sharing.isAvailableAsync();
        if (canShare) {
          await Sharing.shareAsync(activeJob.download_url, {
            dialogTitle: `Save ${activeJob.output_filename || "converted file"}`,
          });
        } else {
          Alert.alert("Saved on Device", `Output stored at:\n${activeJob.download_url}`);
        }
      } else {
        const absUrl = await resolveAbsoluteUrl(activeJob.download_url);
        const fileName = activeJob.output_filename || `convertx_output.${activeJob.target_format}`;
        const localDest = `${FileSystem.documentDirectory}${fileName}`;
        const downloaded = await FileSystem.downloadAsync(absUrl, localDest);
        Alert.alert("Saved", `File downloaded to:\n${downloaded.uri}`);
      }
    } catch (err) {
      Alert.alert("Save Failed", err instanceof Error ? err.message : "Unable to open file.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleShare = async () => {
    if (!activeJob.download_url) return;
    setBusyAction("share");
    try {
      if (Platform.OS === "web") {
        await Linking.openURL(isLocalUri ? activeJob.download_url : await resolveAbsoluteUrl(activeJob.download_url));
        return;
      }
      let shareUri = activeJob.download_url;
      if (!isLocalUri) {
        const absUrl = await resolveAbsoluteUrl(activeJob.download_url);
        const fileName = activeJob.output_filename || `convertx_output.${activeJob.target_format}`;
        const downloaded = await FileSystem.downloadAsync(absUrl, `${FileSystem.cacheDirectory}${fileName}`);
        shareUri = downloaded.uri;
      }
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(shareUri);
      } else {
        Alert.alert("Share Unavailable", "Native sharing is not supported on this device.");
      }
    } catch (err) {
      Alert.alert("Share Failed", err instanceof Error ? err.message : "Unable to share file.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteTemp = async () => {
    setBusyAction("delete");
    try {
      await deleteJob(activeJob.id);
      router.replace("/(tabs)");
    } catch {
      router.replace("/(tabs)");
    } finally {
      setBusyAction(null);
    }
  };

  const handleConvertAnother = () => {
    clearSelectedFiles();
    router.replace("/(tabs)/convert");
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: 20, gap: 18, paddingBottom: 40 }}
    >
      {/* Success Hero */}
      <View
        style={{
          backgroundColor: colors.card,
          borderRadius: 22,
          borderWidth: 1,
          borderColor: colors.border,
          padding: 24,
          alignItems: "center",
          gap: 10,
        }}
      >
        <View
          style={{
            width: 68,
            height: 68,
            borderRadius: 34,
            backgroundColor: "#00C2A81F",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Feather name="check-circle" size={38} color={colors.secondary} />
        </View>
        <Text style={{ fontSize: 22, fontWeight: "800", color: colors.text }}>Conversion Complete!</Text>
        <Text style={{ fontSize: 13, color: colors.muted, textAlign: "center" }} numberOfLines={2}>
          {activeJob.output_filename || activeJob.source_filename}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 }}>
          <FormatBadge format={activeJob.source_format} size="sm" />
          <Feather name="arrow-right" size={14} color={colors.muted} />
          <FormatBadge format={activeJob.target_format} category="image" size="sm" />
          <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>
            {formatBytes(activeJob.output_size_bytes)}
          </Text>
        </View>
      </View>

      {/* Preview */}
      {activeJob.preview_url ? (
        <View style={{ gap: 8 }}>
          <Text style={{ fontSize: 15, fontWeight: "700", color: colors.text }}>Output Preview</Text>
          <FilePreviewer previewPath={activeJob.preview_url} format={activeJob.target_format} height={240} />
        </View>
      ) : null}

      {/* Primary Actions */}
      <View style={{ flexDirection: "row", gap: 10 }}>
        <TouchableOpacity
          onPress={handleSaveOrOpen}
          disabled={Boolean(busyAction)}
          style={{
            flex: 1,
            backgroundColor: colors.primary,
            borderRadius: 14,
            paddingVertical: 15,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
          }}
        >
          {busyAction === "download" ? (
            <ActivityIndicator color="#FFF" />
          ) : (
            <>
              <Feather name="download" size={18} color="#FFF" />
              <Text style={{ color: "#FFF", fontWeight: "700", fontSize: 15 }}>
                {isLocalUri ? "Save / Open" : "Download"}
              </Text>
            </>
          )}
        </TouchableOpacity>
        <TouchableOpacity
          onPress={handleShare}
          disabled={Boolean(busyAction)}
          style={{
            flex: 1,
            backgroundColor: colors.secondary,
            borderRadius: 14,
            paddingVertical: 15,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
          }}
        >
          {busyAction === "share" ? (
            <ActivityIndicator color="#FFF" />
          ) : (
            <>
              <Feather name="share-2" size={18} color="#FFF" />
              <Text style={{ color: "#FFF", fontWeight: "700", fontSize: 15 }}>Share</Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      {/* Secondary Actions */}
      <TouchableOpacity
        onPress={handleConvertAnother}
        style={{
          backgroundColor: colors.card,
          borderRadius: 14,
          borderWidth: 1,
          borderColor: colors.border,
          paddingVertical: 14,
          alignItems: "center",
          flexDirection: "row",
          justifyContent: "center",
          gap: 8,
        }}
      >
        <Feather name="repeat" size={16} color={colors.text} />
        <Text style={{ color: colors.text, fontWeight: "700", fontSize: 14 }}>Convert Another File</Text>
      </TouchableOpacity>

      <TouchableOpacity
        onPress={handleDeleteTemp}
        disabled={Boolean(busyAction)}
        style={{
          backgroundColor: "#EF444414",
          borderRadius: 14,
          paddingVertical: 13,
          alignItems: "center",
          flexDirection: "row",
          justifyContent: "center",
          gap: 8,
        }}
      >
        <Feather name="trash-2" size={15} color={colors.danger} />
        <Text style={{ color: colors.danger, fontWeight: "600", fontSize: 13 }}>Delete Output File</Text>
      </TouchableOpacity>

      <TouchableOpacity onPress={() => router.replace("/(tabs)")} style={{ alignItems: "center", paddingVertical: 6 }}>
        <Text style={{ color: colors.muted, fontWeight: "600", fontSize: 13 }}>Return to Home</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}
