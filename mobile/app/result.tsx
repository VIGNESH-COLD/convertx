import { Feather } from "@expo/vector-icons";
import * as FileSystem from "expo-file-system";
import * as Haptics from "expo-haptics";
import * as Sharing from "expo-sharing";
import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import {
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
import { AppButton, Card } from "@/components/UI";
import { getLocalFormatInfo } from "@/core/capabilities";
import { useConversion } from "@/context/ConversionContext";
import { useTheme } from "@/context/ThemeContext";
import { resolveAbsoluteUrl } from "@/services/api";
import { COMPLETION_VIBRATION_PREFERENCE, isPreferenceEnabled } from "@/services/preferences";
import { FONT, SPACE } from "@/theme/design";
import { formatBytes } from "@/utils/format";
import { saveOutputDocument } from "../modules/convertx-media";

export default function ResultScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { activeJob, clearSelectedFiles, deleteJob } = useConversion();
  const [busyAction, setBusyAction] = useState<string | null>(null);

  useEffect(() => {
    if (Platform.OS === "web" || !activeJob) return;
    let current = true;
    void isPreferenceEnabled(COMPLETION_VIBRATION_PREFERENCE).then((enabled) => {
      if (current && enabled) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
    });
    return () => { current = false; };
  }, [activeJob?.id]);

  if (!activeJob) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center", padding: 24 }}>
        <AppButton label="Back home" onPress={() => router.replace("/(tabs)")} />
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
      } else if (Platform.OS === "android" && isLocalUri) {
        const filename = activeJob.output_filename || `convertx_output.${activeJob.target_format}`;
        const mimeType = getLocalFormatInfo(activeJob.target_format).mime;
        if (await saveOutputDocument(activeJob.download_url, filename, mimeType)) {
          Alert.alert("Saved", `${filename} was saved to the selected folder.`);
        }
      } else if (isLocalUri) {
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
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: SPACE.pageX,
          paddingTop: 12,
          paddingBottom: 36,
          gap: SPACE.gap,
        }}
        showsVerticalScrollIndicator={false}
      >
        <Card variant="soft" padding={22}>
          <View style={{ alignItems: "center", gap: 10 }}>
            <View
              style={{
                width: 56,
                height: 56,
                borderRadius: 28,
                backgroundColor: colors.card,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Feather name="check-circle" size={30} color={colors.acc} />
            </View>
            <Text style={{ fontFamily: FONT.extrabold, fontSize: 22, color: colors.text }}>
              Conversion complete
            </Text>
            <Text
              style={{ fontFamily: FONT.regular, fontSize: 12.5, color: colors.mute, textAlign: "center" }}
              numberOfLines={2}
            >
              {activeJob.output_filename || activeJob.source_filename}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2 }}>
              <FormatBadge format={activeJob.source_format} size="sm" />
              <Feather name="arrow-right" size={13} color={colors.acc} />
              <FormatBadge format={activeJob.target_format} size="sm" />
              <Text style={{ fontFamily: FONT.regular, fontSize: 12.5, color: colors.mute }}>
                {formatBytes(activeJob.output_size_bytes)}
              </Text>
            </View>
          </View>
        </Card>

        {activeJob.preview_url ? (
          <View style={{ gap: 8 }}>
            <Text style={{ fontFamily: FONT.extrabold, fontSize: 15, color: colors.text }}>Output preview</Text>
            <FilePreviewer previewPath={activeJob.preview_url} format={activeJob.target_format} height={240} />
          </View>
        ) : null}

        <AppButton
          label="Download file"
          loading={busyAction === "download"}
          disabled={Boolean(busyAction) && busyAction !== "download"}
          onPress={handleSaveOrOpen}
        />

        <View style={{ flexDirection: "row", gap: 8 }}>
          <AppButton
            label="Share"
            variant="chip"
            loading={busyAction === "share"}
            disabled={Boolean(busyAction) && busyAction !== "share"}
            style={{ flex: 1 }}
            onPress={handleShare}
          />
          <AppButton
            label="View history"
            variant="chip"
            style={{ flex: 1 }}
            onPress={() => router.replace("/(tabs)/history")}
          />
        </View>

        <AppButton
          label="Convert another"
          variant="chip"
          onPress={handleConvertAnother}
        />

        <TouchableOpacity
          disabled={busyAction === "delete"}
          onPress={handleDeleteTemp}
          style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}
        >
          <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.bad }}>
            {busyAction === "delete" ? "Deleting..." : "Delete output file"}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}
