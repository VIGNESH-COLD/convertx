import * as Haptics from "expo-haptics";
import Constants from "expo-constants";
import React, { useEffect, useState } from "react";
import { Platform, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Card, CheckBox, Chip } from "@/components/UI";
import { ThemeMode, useTheme } from "@/context/ThemeContext";
import { clearTempCache, getStorageUsageBytes } from "@/services/localStorage";
import {
  AUTO_CLEANUP_PREFERENCE,
  COMPLETION_VIBRATION_PREFERENCE,
  isPreferenceEnabled,
  setPreferenceEnabled,
} from "@/services/preferences";
import { FONT, RADIUS, SPACE } from "@/theme/design";
import { formatBytes } from "@/utils/format";
import {
  AiModelStatus,
  deleteAiModel,
  downloadAiModel,
  getAiModelStatus,
  isAiModuleAvailable,
  subscribeAiProgress,
} from "../../modules/convertx-ai";
import mobilePackage from "../../package.json";

export default function SettingsScreen() {
  const { colors, mode, setMode } = useTheme();

  const [savedNotice, setSavedNotice] = useState("");
  const [storageStats, setStorageStats] = useState({ outputsBytes: 0, tempBytes: 0, freeBytes: 0, totalBytes: 0 });
  const [aiStatus, setAiStatus] = useState<AiModelStatus | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMsg, setAiMsg] = useState("");
  const [autoCleanup, setAutoCleanup] = useState(true);
  const [completionVibration, setCompletionVibration] = useState(true);

  const refreshStorage = async () => {
    setStorageStats(await getStorageUsageBytes());
  };

  const refreshAiStatus = async () => {
    try {
      setAiStatus(await getAiModelStatus());
    } catch {
      setAiStatus(null);
    }
  };

  useEffect(() => {
    refreshStorage();
    refreshAiStatus();
    void isPreferenceEnabled(AUTO_CLEANUP_PREFERENCE).then(setAutoCleanup);
    void isPreferenceEnabled(COMPLETION_VIBRATION_PREFERENCE).then(setCompletionVibration);
  }, []);

  const toggleAutoCleanup = (val: boolean) => {
    setAutoCleanup(val);
    setPreferenceEnabled(AUTO_CLEANUP_PREFERENCE, val).catch(() => {});
  };

  const toggleCompletionVibration = (val: boolean) => {
    setCompletionVibration(val);
    setPreferenceEnabled(COMPLETION_VIBRATION_PREFERENCE, val).catch(() => {});
  };

  const handleDownloadModel = async () => {
    setAiBusy(true);
    setAiMsg("Connecting to model mirror...");
    const unsub = subscribeAiProgress((e) => setAiMsg(e.message || `Downloading (${Math.round(e.progress)}%)...`));
    try {
      await downloadAiModel();
      await refreshAiStatus();
      setAiMsg("AI model ready offline!");
    } catch (err) {
      setAiMsg(err instanceof Error ? err.message : "Model download failed.");
    } finally {
      unsub();
      setAiBusy(false);
    }
  };

  const handleDeleteModel = async () => {
    setAiBusy(true);
    try {
      await deleteAiModel();
      await refreshAiStatus();
      setAiMsg("AI model deleted.");
    } finally {
      setAiBusy(false);
    }
  };

  const handleClearCache = async () => {
    await clearTempCache();
    await refreshStorage();
    if (Platform.OS !== "web") {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
    setSavedNotice("Cache cleared.");
    setTimeout(() => setSavedNotice(""), 2500);
  };

  const deviceUsedPct =
    storageStats.totalBytes > 0
      ? Math.max(4, Math.min(100, Math.round(((storageStats.totalBytes - storageStats.freeBytes) / storageStats.totalBytes) * 100)))
      : storageStats.outputsBytes + storageStats.tempBytes > 0
        ? 12
        : 0;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={["top"]}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: SPACE.pageTop,
          paddingHorizontal: SPACE.pageX,
          paddingBottom: SPACE.pageBottom,
          gap: SPACE.gap,
        }}
        showsVerticalScrollIndicator={false}
      >
        <Text style={{ fontFamily: FONT.extrabold, fontSize: 28, lineHeight: 34, color: colors.text }}>
          Settings
        </Text>

        {/* Appearance: System / Light / Dark */}
        <Text style={{ fontFamily: FONT.extrabold, fontSize: 15, color: colors.text, marginTop: 6 }}>
          Appearance
        </Text>
        <View style={{ flexDirection: "row", gap: SPACE.segGap }}>
          {(["system", "light", "dark"] as ThemeMode[]).map((m) => (
            <Chip
              key={m}
              label={m.charAt(0).toUpperCase() + m.slice(1)}
              active={mode === m}
              onPress={() => setMode(m)}
              style={{ flex: 1 }}
            />
          ))}
        </View>

        {/* Storage */}
        <Text style={{ fontFamily: FONT.extrabold, fontSize: 15, color: colors.text, marginTop: 6 }}>
          Storage
        </Text>
        <Card>
          <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.text }}>
            {storageStats.totalBytes > 0
              ? `${formatBytes(storageStats.freeBytes)} free of ${formatBytes(storageStats.totalBytes)}`
              : `Saved ${formatBytes(storageStats.outputsBytes)}, temporary ${formatBytes(storageStats.tempBytes)}`}
          </Text>
          <View
            style={{
              height: 8,
              borderRadius: RADIUS.bar,
              backgroundColor: colors.soft,
              marginVertical: 8,
              overflow: "hidden",
            }}
          >
            {deviceUsedPct > 0 ? (
              <View
                style={{
                  width: `${deviceUsedPct}%`,
                  height: 8,
                  borderRadius: RADIUS.bar,
                  backgroundColor: colors.acc,
                }}
              />
            ) : null}
          </View>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <Text style={{ fontFamily: FONT.regular, fontSize: 12.5, color: colors.mute, flex: 1 }}>
              {`Saved ${formatBytes(storageStats.outputsBytes)}, temporary ${formatBytes(storageStats.tempBytes)}`}
            </Text>
            <TouchableOpacity onPress={handleClearCache} style={{ minHeight: 44, justifyContent: "center" }}>
              <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.acc }}>
                Clear cache
              </Text>
            </TouchableOpacity>
          </View>
        </Card>

        <Card>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => toggleAutoCleanup(!autoCleanup)}
            style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 52, gap: 12 }}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.text }}>
                Auto-clean temp files
              </Text>
              <Text style={{ fontFamily: FONT.regular, fontSize: 12.5, color: colors.mute }}>
                Older than 2 hours
              </Text>
            </View>
            <CheckBox
              value={autoCleanup}
              onValueChange={toggleAutoCleanup}
              accessibilityLabel="Auto-clean temp files"
            />
          </TouchableOpacity>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => toggleCompletionVibration(!completionVibration)}
            style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 52, gap: 12 }}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.text }}>
                Completion vibration
              </Text>
              <Text style={{ fontFamily: FONT.regular, fontSize: 12.5, color: colors.mute }}>
                When a conversion succeeds
              </Text>
            </View>
            <CheckBox
              value={completionVibration}
              onValueChange={toggleCompletionVibration}
              accessibilityLabel="Completion vibration"
            />
          </TouchableOpacity>
        </Card>

        {/* Background remover AI model */}
        <Card>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.text }}>
                Background remover
              </Text>
              <Text style={{ fontFamily: FONT.regular, fontSize: 12.5, color: colors.mute }}>
                {aiStatus?.downloaded
                  ? `Installed, ${formatBytes(aiStatus.sizeBytes)}`
                  : isAiModuleAvailable
                    ? "Optional, 4.6 MB"
                    : "Requires Android APK"}
              </Text>
            </View>
            {aiStatus?.downloaded ? (
              <TouchableOpacity
                disabled={aiBusy}
                onPress={handleDeleteModel}
                style={{ minHeight: 44, justifyContent: "center" }}
              >
                <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.bad }}>
                  Delete
                </Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                disabled={aiBusy || !isAiModuleAvailable}
                onPress={handleDownloadModel}
                style={{ minHeight: 44, justifyContent: "center", opacity: !isAiModuleAvailable ? 0.5 : 1 }}
              >
                <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.acc }}>
                  {aiBusy ? "Downloading..." : "Download"}
                </Text>
              </TouchableOpacity>
            )}
          </View>
          {aiMsg ? (
            <Text style={{ fontFamily: FONT.regular, fontSize: 12.5, color: colors.acc, marginTop: 4 }}>
              {aiMsg}
            </Text>
          ) : null}
        </Card>

        {savedNotice ? (
          <Text style={{ fontFamily: FONT.semibold, fontSize: 12.5, color: colors.acc, textAlign: "center" }}>
            {savedNotice}
          </Text>
        ) : null}

        <Text style={{ fontFamily: FONT.regular, fontSize: 12.5, color: colors.mute, textAlign: "center", marginTop: 4 }}>
          ConvertX v{Constants.expoConfig?.version ?? mobilePackage.version}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}
