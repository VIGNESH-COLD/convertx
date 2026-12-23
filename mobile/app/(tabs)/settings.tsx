import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Haptics from "expo-haptics";
import Constants from "expo-constants";
import React, { useEffect, useState } from "react";
import { Platform, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppButton, AppInput, Card, CheckBox, Chip } from "@/components/UI";
import { useConversion } from "@/context/ConversionContext";
import { ThemeMode, useTheme } from "@/context/ThemeContext";
import { checkHealth, getApiBaseUrl, setApiBaseUrl } from "@/services/api";
import { clearTempCache, getStorageUsageBytes } from "@/services/localStorage";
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

const PREF_CLEANUP_KEY = "convertx_pref_auto_cleanup";
const PREF_NOTIFY_KEY = "convertx_pref_notifications";

export default function SettingsScreen() {
  const { colors, mode, setMode } = useTheme();
  const { engineMode, setEngineMode, refreshCapabilities } = useConversion();

  const [apiUrl, setApiUrl] = useState("");
  const [savedNotice, setSavedNotice] = useState("");
  const [storageStats, setStorageStats] = useState({ outputsBytes: 0, tempBytes: 0, freeBytes: 0, totalBytes: 0 });
  const [engines, setEngines] = useState<Record<string, boolean>>({});
  const [aiStatus, setAiStatus] = useState<AiModelStatus | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMsg, setAiMsg] = useState("");
  const [autoCleanup, setAutoCleanup] = useState(true);
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);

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
    getApiBaseUrl().then(setApiUrl);
    refreshStorage();
    refreshAiStatus();
    AsyncStorage.getItem(PREF_CLEANUP_KEY).then((v) => {
      if (v === "0") setAutoCleanup(false);
    }).catch(() => {});
    AsyncStorage.getItem(PREF_NOTIFY_KEY).then((v) => {
      if (v === "0") setNotificationsEnabled(false);
    }).catch(() => {});
    if (engineMode === "cloud") {
      checkHealth()
        .then((h) => setEngines(h.engines || {}))
        .catch(() => {});
    }
  }, [engineMode]);

  const toggleAutoCleanup = (val: boolean) => {
    setAutoCleanup(val);
    AsyncStorage.setItem(PREF_CLEANUP_KEY, val ? "1" : "0").catch(() => {});
  };

  const toggleNotifications = (val: boolean) => {
    setNotificationsEnabled(val);
    AsyncStorage.setItem(PREF_NOTIFY_KEY, val ? "1" : "0").catch(() => {});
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

  const handleSaveUrl = async () => {
    await setApiBaseUrl(apiUrl);
    await refreshCapabilities();
    try {
      const h = await checkHealth();
      setEngines(h.engines || {});
      setSavedNotice("Connected to cloud backend!");
    } catch {
      setSavedNotice("Saved, but cloud server is unreachable.");
    }
    setTimeout(() => setSavedNotice(""), 3500);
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

        {/* Where files convert */}
        <Text style={{ fontFamily: FONT.extrabold, fontSize: 15, color: colors.text, marginTop: 6 }}>
          Where files convert
        </Text>
        <View style={{ flexDirection: "row", gap: SPACE.segGap }}>
          <Chip
            label="On this phone"
            active={engineMode === "local"}
            onPress={() => setEngineMode("local")}
            style={{ flex: 1 }}
          />
          <Chip
            label="Optional cloud"
            active={engineMode === "cloud"}
            onPress={() => setEngineMode("cloud")}
            style={{ flex: 1 }}
          />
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

        {/* Auto-clean & Notifications Checkboxes */}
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
            onPress={() => toggleNotifications(!notificationsEnabled)}
            style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 52, gap: 12 }}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.text }}>
                Notifications
              </Text>
              <Text style={{ fontFamily: FONT.regular, fontSize: 12.5, color: colors.mute }}>
                When background jobs finish
              </Text>
            </View>
            <CheckBox
              value={notificationsEnabled}
              onValueChange={toggleNotifications}
              accessibilityLabel="Notifications"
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

        {/* Optional Cloud Server URL */}
        {engineMode === "cloud" ? (
          <Card padding={16}>
            <View style={{ gap: 10 }}>
              <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.text }}>
                Cloud server URL
              </Text>
              <AppInput
                value={apiUrl}
                onChangeText={setApiUrl}
                autoCapitalize="none"
                placeholder="https://your-convertx-api.example.com"
              />
              <AppButton label="Save and test" onPress={handleSaveUrl} />
              {Object.keys(engines).length > 0 ? (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {Object.entries(engines).map(([name, ok]) => (
                    <Text
                      key={name}
                      style={{
                        fontFamily: FONT.semibold,
                        fontSize: 12.5,
                        color: ok ? colors.acc : colors.bad,
                      }}
                    >
                      {ok ? "✓" : "✕"} {name}
                    </Text>
                  ))}
                </View>
              ) : null}
            </View>
          </Card>
        ) : null}

        {savedNotice ? (
          <Text style={{ fontFamily: FONT.semibold, fontSize: 12.5, color: colors.acc, textAlign: "center" }}>
            {savedNotice}
          </Text>
        ) : null}

        <Text style={{ fontFamily: FONT.regular, fontSize: 12.5, color: colors.mute, textAlign: "center", marginTop: 4 }}>
          ConvertX v{Constants.expoConfig?.version ?? "1.0.1"}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}
