import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Haptics from "expo-haptics";
import React, { useEffect, useState } from "react";
import { Platform, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppButton, AppInput, Card, Chip, ToggleSwitch } from "@/components/UI";
import { useConversion } from "@/context/ConversionContext";
import { checkHealth, getApiBaseUrl, setApiBaseUrl } from "@/services/api";
import { clearTempCache, getStorageUsageBytes } from "@/services/localStorage";
import { COLORS, FONT, RADIUS, SPACE } from "@/theme/design";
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
      setAiMsg("AI model deleted to free storage.");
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
      setSavedNotice("Saved, but cloud server is currently unreachable.");
    }
    setTimeout(() => setSavedNotice(""), 3500);
  };

  const handleClearCache = async () => {
    await clearTempCache();
    await refreshStorage();
    if (Platform.OS !== "web") {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
    setSavedNotice("Temporary cache cleared.");
    setTimeout(() => setSavedNotice(""), 2500);
  };

  const deviceUsedPct =
    storageStats.totalBytes > 0
      ? Math.max(4, Math.min(100, Math.round(((storageStats.totalBytes - storageStats.freeBytes) / storageStats.totalBytes) * 100)))
      : storageStats.outputsBytes + storageStats.tempBytes > 0
        ? 12
        : 0;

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
          Settings
        </Text>

        {/* Profile Card */}
        <Card padding={14} paddingVertical={4}>
          <View style={{ minHeight: 54, justifyContent: "center", paddingVertical: 8 }}>
            <Text style={{ fontFamily: FONT.semibold, fontSize: 13, color: COLORS.text }}>
              On-device profile
            </Text>
            <Text style={{ fontFamily: FONT.regular, fontSize: 12, color: COLORS.muted, marginTop: 2 }}>
              No sign-in. Files stay on your phone.
            </Text>
          </View>
        </Card>

        {/* Conversion Mode */}
        <Text style={{ fontFamily: FONT.bold, fontSize: 15, color: COLORS.text }}>
          Conversion mode
        </Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Chip
            label="On-device"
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
        <Text style={{ fontFamily: FONT.bold, fontSize: 15, color: COLORS.text }}>
          Storage
        </Text>
        <Card padding={14}>
          <Text style={{ fontFamily: FONT.bold, fontSize: 15, color: COLORS.text }}>
            {storageStats.totalBytes > 0
              ? `${formatBytes(storageStats.freeBytes)} free of ${formatBytes(storageStats.totalBytes)}`
              : `App storage used: ${formatBytes(storageStats.outputsBytes + storageStats.tempBytes)}`}
          </Text>
          <View
            style={{
              height: 8,
              borderRadius: RADIUS.bar,
              backgroundColor: COLORS.soft,
              marginVertical: 10,
              overflow: "hidden",
            }}
          >
            {deviceUsedPct > 0 ? (
              <View
                style={{
                  width: `${deviceUsedPct}%`,
                  height: 8,
                  borderRadius: RADIUS.bar,
                  backgroundColor: COLORS.primary,
                }}
              />
            ) : null}
          </View>
          <View style={{ minHeight: 54, justifyContent: "center" }}>
            <Text style={{ fontFamily: FONT.semibold, fontSize: 13, color: COLORS.text }}>
              Saved outputs
            </Text>
            <Text style={{ fontFamily: FONT.regular, fontSize: 12, color: COLORS.muted, marginTop: 2 }}>
              {formatBytes(storageStats.outputsBytes)}
            </Text>
          </View>
          <View
            style={{
              minHeight: 54,
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
              borderTopWidth: 1,
              borderTopColor: COLORS.divider,
              gap: 10,
            }}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: FONT.semibold, fontSize: 13, color: COLORS.text }}>
                Temp cache
              </Text>
              <Text style={{ fontFamily: FONT.regular, fontSize: 12, color: COLORS.muted, marginTop: 2 }}>
                {formatBytes(storageStats.tempBytes)}
              </Text>
            </View>
            <AppButton label="Clear" variant="soft" compact onPress={handleClearCache} />
          </View>
        </Card>

        {/* Toggles Card */}
        <Card padding={14} paddingVertical={4}>
          <View
            style={{
              minHeight: 54,
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 10,
              paddingVertical: 8,
            }}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: FONT.semibold, fontSize: 13, color: COLORS.text }}>
                Auto-clean temp files
              </Text>
              <Text style={{ fontFamily: FONT.regular, fontSize: 12, color: COLORS.muted, marginTop: 2 }}>
                Older than 2 hours
              </Text>
            </View>
            <ToggleSwitch
              value={autoCleanup}
              onValueChange={toggleAutoCleanup}
              accessibilityLabel="Auto-clean"
            />
          </View>
          <View
            style={{
              minHeight: 54,
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 10,
              paddingVertical: 8,
              borderTopWidth: 1,
              borderTopColor: COLORS.divider,
            }}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: FONT.semibold, fontSize: 13, color: COLORS.text }}>
                Notifications
              </Text>
              <Text style={{ fontFamily: FONT.regular, fontSize: 12, color: COLORS.muted, marginTop: 2 }}>
                When background jobs finish
              </Text>
            </View>
            <ToggleSwitch
              value={notificationsEnabled}
              onValueChange={toggleNotifications}
              accessibilityLabel="Notifications"
            />
          </View>
        </Card>

        {/* AI Model Card */}
        <Card padding={14} paddingVertical={4}>
          <View
            style={{
              minHeight: 54,
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 10,
              paddingVertical: 8,
            }}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: FONT.semibold, fontSize: 13, color: COLORS.text }}>
                Background removal model
              </Text>
              <Text style={{ fontFamily: FONT.regular, fontSize: 12, color: COLORS.muted, marginTop: 2 }}>
                {aiStatus?.downloaded
                  ? `Installed · U2-Netp · ${formatBytes(aiStatus.sizeBytes)}`
                  : isAiModuleAvailable
                    ? "Optional · U2-Netp · 4.6 MB"
                    : "Requires Android APK"}
              </Text>
            </View>
            {aiStatus?.downloaded ? (
              <TouchableOpacity
                disabled={aiBusy}
                onPress={handleDeleteModel}
                style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 8 }}
              >
                <Text style={{ fontFamily: FONT.semibold, fontSize: 13, color: COLORS.danger }}>
                  Delete
                </Text>
              </TouchableOpacity>
            ) : (
              <AppButton
                label="Download"
                variant="soft"
                compact
                loading={aiBusy}
                disabled={!isAiModuleAvailable}
                onPress={handleDownloadModel}
              />
            )}
          </View>
          {aiMsg ? (
            <Text style={{ fontFamily: FONT.regular, fontSize: 12, color: COLORS.primary, paddingBottom: 10 }}>
              {aiMsg}
            </Text>
          ) : null}
        </Card>

        {/* Optional Cloud Server URL */}
        {engineMode === "cloud" ? (
          <Card padding={14}>
            <View style={{ gap: 10 }}>
              <Text style={{ fontFamily: FONT.bold, fontSize: 15, color: COLORS.text }}>
                Cloud server URL
              </Text>
              <AppInput
                icon="globe"
                value={apiUrl}
                onChangeText={setApiUrl}
                autoCapitalize="none"
                placeholder="https://your-convertx-api.example.com"
              />
              <AppButton label="Save and test" variant="primary" onPress={handleSaveUrl} />
              {Object.keys(engines).length > 0 ? (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {Object.entries(engines).map(([name, ok]) => (
                    <Text
                      key={name}
                      style={{
                        fontFamily: FONT.semibold,
                        fontSize: 12,
                        color: ok ? COLORS.primary : COLORS.danger,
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
          <Text style={{ fontFamily: FONT.semibold, fontSize: 12, color: COLORS.primary, textAlign: "center" }}>
            {savedNotice}
          </Text>
        ) : null}

        <Text style={{ fontFamily: FONT.regular, fontSize: 12, color: COLORS.muted, textAlign: "center", paddingTop: 4 }}>
          ConvertX v1.0.0
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}
