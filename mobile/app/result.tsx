import { Feather } from "@expo/vector-icons";
import { useHeaderHeight } from "@react-navigation/elements";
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
  View,
} from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";

import { FormatBadge } from "@/components/Brand";
import { FilePreviewer } from "@/components/FilePreviewer";
import { GlassBackdrop } from "@/components/GlassBackdrop";
import { GlassButton, GlassCard } from "@/components/GlassUI";
import { useConversion } from "@/context/ConversionContext";
import { resolveAbsoluteUrl } from "@/services/api";
import { GLASS, GLASS_SHADOW } from "@/theme/glass";
import { formatBytes } from "@/utils/format";

export default function ResultScreen() {
  const router = useRouter();
  const headerHeight = useHeaderHeight();
  const { activeJob, clearSelectedFiles, deleteJob } = useConversion();
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const badgeScale = useSharedValue(0.6);
  useEffect(() => {
    badgeScale.value = withSpring(1, { damping: 12, stiffness: 180 });
    if (Platform.OS !== "web" && activeJob) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
  }, [activeJob?.id]);

  const badgeStyle = useAnimatedStyle(() => ({
    transform: [{ scale: badgeScale.value }],
  }));

  if (!activeJob) {
    return (
      <GlassBackdrop>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
          <GlassButton label="Back Home" icon="home" onPress={() => router.replace("/(tabs)")} />
        </View>
      </GlassBackdrop>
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
    <GlassBackdrop>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: headerHeight + 12, paddingBottom: 42, gap: 18 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Success Hero Glass Panel */}
        <GlassCard tier="hero" blur blurIntensity={30} radius={GLASS.radiusXl} padding={24}>
          <View style={{ alignItems: "center", gap: 12 }}>
            <Animated.View style={badgeStyle}>
              <View
                style={[
                  GLASS_SHADOW.emerald,
                  {
                    width: 76,
                    height: 76,
                    borderRadius: 38,
                    backgroundColor: "rgba(22, 134, 91, 0.16)",
                    borderWidth: 1.5,
                    borderColor: GLASS.emeraldBorder,
                    alignItems: "center",
                    justifyContent: "center",
                  },
                ]}
              >
                <Feather name="check-circle" size={40} color={GLASS.emerald} />
              </View>
            </Animated.View>
            <Text style={{ fontSize: 23, fontWeight: "800", color: GLASS.text, letterSpacing: -0.4 }}>
              Conversion Complete
            </Text>
            <Text style={{ fontSize: 13, color: GLASS.textSecondary, textAlign: "center" }} numberOfLines={2}>
              {activeJob.output_filename || activeJob.source_filename}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 9, marginTop: 2 }}>
              <FormatBadge format={activeJob.source_format} size="sm" />
              <Feather name="arrow-right" size={14} color={GLASS.emerald} />
              <FormatBadge format={activeJob.target_format} category="image" size="sm" />
              <View
                style={{
                  backgroundColor: GLASS.peachMist,
                  borderColor: GLASS.peachBorder,
                  borderWidth: 1,
                  paddingHorizontal: 9,
                  paddingVertical: 3,
                  borderRadius: 8,
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: "800", color: GLASS.orangeDeep }}>
                  {formatBytes(activeJob.output_size_bytes)}
                </Text>
              </View>
            </View>
          </View>
        </GlassCard>

        {/* Preview */}
        {activeJob.preview_url ? (
          <View style={{ gap: 8 }}>
            <Text style={{ fontSize: 15, fontWeight: "800", color: GLASS.text }}>Output Preview</Text>
            <FilePreviewer previewPath={activeJob.preview_url} format={activeJob.target_format} height={240} />
          </View>
        ) : null}

        {/* Primary Download Button */}
        <GlassButton
          label="Download File"
          icon="download"
          variant="primary"
          loading={busyAction === "download"}
          disabled={Boolean(busyAction) && busyAction !== "download"}
          onPress={handleSaveOrOpen}
        />

        {/* Secondary Glass Actions */}
        <View style={{ flexDirection: "row", gap: 10 }}>
          <GlassButton
            label="Share"
            icon="share-2"
            variant="peach"
            loading={busyAction === "share"}
            disabled={Boolean(busyAction) && busyAction !== "share"}
            style={{ flex: 1 }}
            onPress={handleShare}
          />
          <GlassButton
            label="View History"
            icon="clock"
            variant="secondary"
            style={{ flex: 1 }}
            onPress={() => router.replace("/(tabs)/history")}
          />
        </View>

        <GlassButton
          label="Convert Another"
          icon="repeat"
          variant="secondary"
          onPress={handleConvertAnother}
        />

        <GlassButton
          label="Delete Output File"
          icon="trash-2"
          variant="danger"
          compact
          loading={busyAction === "delete"}
          disabled={Boolean(busyAction) && busyAction !== "delete"}
          onPress={handleDeleteTemp}
        />
      </ScrollView>
    </GlassBackdrop>
  );
}
