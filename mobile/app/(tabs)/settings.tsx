import AsyncStorage from "@react-native-async-storage/async-storage";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useEffect, useState } from "react";
import { Platform, ScrollView, Switch, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { GlassBackdrop } from "@/components/GlassBackdrop";
import { GlassButton, GlassCard, GlassChip, GlassInput } from "@/components/GlassUI";
import { useConversion } from "@/context/ConversionContext";
import { checkHealth, getApiBaseUrl, setApiBaseUrl } from "@/services/api";
import { clearTempCache, getStorageUsageBytes } from "@/services/localStorage";
import { GLASS } from "@/theme/glass";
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

  const localCapabilitiesList = [
    "Media3 Video",
    "Video → GIF89a",
    "WAV & FLAC",
    "Audio → MP4",
    "SVG Vector",
    "PDF Suite",
    "AES-256 PDF",
    "DOCX & EPUB",
    "ZIP / 7Z / TAR",
    "RAR4 Extract",
    "HEIC / AVIF / ICO",
    "XLSX & Data",
    "QR SVG",
    "AI Cutout (ONNX)",
  ];

  const appTotal = storageStats.outputsBytes + storageStats.tempBytes;
  const denom = Math.max(appTotal, 1);
  const outPct = appTotal > 0 ? Math.max(4, Math.round((storageStats.outputsBytes / denom) * 100)) : 0;
  const tmpPct = appTotal > 0 ? Math.max(storageStats.tempBytes > 0 ? 4 : 0, Math.round((storageStats.tempBytes / denom) * 100)) : 0;

  return (
    <GlassBackdrop>
      <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 112, gap: 18 }}
          showsVerticalScrollIndicator={false}
        >
          <Text style={{ fontSize: 26, fontWeight: "800", color: GLASS.text, letterSpacing: -0.5 }}>
            Settings
          </Text>

          {/* Account Info Glass Card */}
          <GlassCard tier="hero" blur blurIntensity={24} radius={GLASS.radiusLg} padding={16}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
              <View
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: 26,
                  backgroundColor: "rgba(248, 215, 189, 0.65)",
                  borderWidth: 1.5,
                  borderColor: GLASS.borderStrong,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Feather name="user" size={24} color={GLASS.orangeDeep} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontSize: 16, fontWeight: "800", color: GLASS.text }}>On-Device Profile</Text>
                <Text style={{ fontSize: 12, color: GLASS.textSecondary }}>
                  No sign-in required · Files never leave your phone
                </Text>
              </View>
            </View>
          </GlassCard>

          {/* Conversion Preferences */}
          <GlassCard tier="card" radius={GLASS.radiusLg} padding={16}>
            <View style={{ gap: 12 }}>
              <Text style={{ fontSize: 15, fontWeight: "800", color: GLASS.text }}>Conversion Mode</Text>
              <View style={{ flexDirection: "row", gap: 9 }}>
                <GlassChip
                  label="On-Device (24/7)"
                  icon="smartphone"
                  active={engineMode === "local"}
                  onPress={() => setEngineMode("local")}
                  style={{ flex: 1, justifyContent: "center", paddingVertical: 11 }}
                />
                <GlassChip
                  label="Optional Cloud"
                  icon="cloud"
                  tone="peach"
                  active={engineMode === "cloud"}
                  onPress={() => setEngineMode("cloud")}
                  style={{ flex: 1, justifyContent: "center", paddingVertical: 11 }}
                />
              </View>
              <Text style={{ fontSize: 12, color: GLASS.textSecondary, lineHeight: 17 }}>
                {engineMode === "local"
                  ? "Runs 100% locally inside your Android phone with zero server dependency."
                  : "Connects to a self-hosted FastAPI backend for desktop LibreOffice & RAR5."}
              </Text>
            </View>
          </GlassCard>

          {/* Storage Management */}
          <GlassCard tier="card" radius={GLASS.radiusLg} padding={16}>
            <View style={{ gap: 12 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={{ fontSize: 15, fontWeight: "800", color: GLASS.text }}>Storage Management</Text>
                {storageStats.freeBytes > 0 ? (
                  <Text style={{ fontSize: 11, fontWeight: "800", color: GLASS.emeraldDeep }}>
                    {formatBytes(storageStats.freeBytes)} free
                  </Text>
                ) : null}
              </View>

              <View style={{ gap: 6 }}>
                <View
                  style={{
                    height: 10,
                    borderRadius: 99,
                    backgroundColor: "rgba(36, 37, 33, 0.08)",
                    overflow: "hidden",
                    flexDirection: "row",
                  }}
                >
                  {outPct > 0 ? <View style={{ width: `${outPct}%`, backgroundColor: GLASS.emerald }} /> : null}
                  {tmpPct > 0 ? <View style={{ width: `${tmpPct}%`, backgroundColor: GLASS.orange }} /> : null}
                </View>
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <Text style={{ fontSize: 11, color: GLASS.textSecondary }}>Used: {formatBytes(appTotal)}</Text>
                  {storageStats.totalBytes > 0 ? (
                    <Text style={{ fontSize: 11, color: GLASS.textSecondary }}>
                      Device: {formatBytes(storageStats.totalBytes)}
                    </Text>
                  ) : null}
                </View>
              </View>

              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: GLASS.emerald }} />
                  <Text style={{ fontSize: 13, color: GLASS.textSecondary }}>Saved Outputs</Text>
                </View>
                <Text style={{ fontSize: 13, fontWeight: "800", color: GLASS.text }}>
                  {formatBytes(storageStats.outputsBytes)}
                </Text>
              </View>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: GLASS.orange }} />
                  <Text style={{ fontSize: 13, color: GLASS.textSecondary }}>Temp Cache</Text>
                </View>
                <Text style={{ fontSize: 13, fontWeight: "800", color: GLASS.text }}>
                  {formatBytes(storageStats.tempBytes)}
                </Text>
              </View>

              <GlassButton
                label="Clear Temp Cache"
                icon="trash-2"
                variant="secondary"
                compact
                onPress={handleClearCache}
              />
            </View>
          </GlassCard>

          {/* File Cleanup & Notifications */}
          <GlassCard tier="card" radius={GLASS.radiusLg} padding={16}>
            <View style={{ gap: 14 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 14, fontWeight: "700", color: GLASS.text }}>Auto-Clean Temp Files</Text>
                  <Text style={{ fontSize: 11, color: GLASS.textSecondary }}>
                    Sweep working files older than 2 hours
                  </Text>
                </View>
                <Switch
                  value={autoCleanup}
                  onValueChange={toggleAutoCleanup}
                  trackColor={{ false: "rgba(36,37,33,0.16)", true: GLASS.softGreen }}
                  thumbColor={autoCleanup ? GLASS.emerald : GLASS.cream}
                />
              </View>
              <View style={{ height: 1, backgroundColor: GLASS.warmOutline }} />
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 14, fontWeight: "700", color: GLASS.text }}>Conversion Notifications</Text>
                  <Text style={{ fontSize: 11, color: GLASS.textSecondary }}>
                    Alert when background media jobs complete
                  </Text>
                </View>
                <Switch
                  value={notificationsEnabled}
                  onValueChange={toggleNotifications}
                  trackColor={{ false: "rgba(36,37,33,0.16)", true: GLASS.softGreen }}
                  thumbColor={notificationsEnabled ? GLASS.emerald : GLASS.cream}
                />
              </View>
            </View>
          </GlassCard>

          {/* Optional On-Device AI Model */}
          <GlassCard tier="card" radius={GLASS.radiusLg} padding={16}>
            <View style={{ gap: 10 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={{ fontSize: 15, fontWeight: "800", color: GLASS.text }}>On-Device AI Model</Text>
                <Text style={{ fontSize: 11, fontWeight: "800", color: aiStatus?.downloaded ? GLASS.emeraldDeep : GLASS.orangeDeep }}>
                  {aiStatus?.downloaded ? "Installed" : "Optional · 4.6 MB"}
                </Text>
              </View>
              <Text style={{ fontSize: 12, color: GLASS.textSecondary, lineHeight: 17 }}>
                {aiStatus?.modelName || "U2-Netp (Apache-2.0)"} powers offline background removal and downloads only on demand.
                {aiStatus?.downloaded ? ` Size: ${formatBytes(aiStatus.sizeBytes)}.` : ""}
              </Text>
              {aiMsg ? <Text style={{ fontSize: 11, color: GLASS.emeraldDeep, fontWeight: "600" }}>{aiMsg}</Text> : null}
              {aiStatus?.downloaded ? (
                <GlassButton label="Delete AI Model" icon="trash-2" variant="danger" compact loading={aiBusy} onPress={handleDeleteModel} />
              ) : (
                <GlassButton
                  label={isAiModuleAvailable ? "Download Model (4.6 MB)" : "Requires Android APK"}
                  icon="download"
                  variant="peach"
                  compact
                  loading={aiBusy}
                  disabled={!isAiModuleAvailable}
                  onPress={handleDownloadModel}
                />
              )}
            </View>
          </GlassCard>

          {/* Active Engines Summary */}
          <GlassCard tier="subtle" radius={GLASS.radiusLg} padding={16}>
            <View style={{ gap: 10 }}>
              <Text style={{ fontSize: 14, fontWeight: "800", color: GLASS.text }}>Active On-Device Engines</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 7 }}>
                {localCapabilitiesList.map((label) => (
                  <View
                    key={label}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 5,
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                      borderRadius: GLASS.radiusPill,
                      backgroundColor: GLASS.emeraldMist,
                      borderWidth: 1,
                      borderColor: GLASS.emeraldBorder,
                    }}
                  >
                    <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: GLASS.emerald }} />
                    <Text style={{ fontSize: 11, fontWeight: "700", color: GLASS.emeraldDeep }}>{label}</Text>
                  </View>
                ))}
              </View>
            </View>
          </GlassCard>

          {/* Optional Cloud Backend URL */}
          {engineMode === "cloud" ? (
            <GlassCard tier="card" radius={GLASS.radiusLg} padding={16}>
              <View style={{ gap: 10 }}>
                <Text style={{ fontSize: 15, fontWeight: "800", color: GLASS.text }}>Cloud Backend Server URL</Text>
                <GlassInput
                  icon="globe"
                  value={apiUrl}
                  onChangeText={setApiUrl}
                  autoCapitalize="none"
                  placeholder="https://your-convertx-api.example.com"
                />
                <GlassButton label="Save & Test Connection" icon="check" compact onPress={handleSaveUrl} />
                {Object.keys(engines).length > 0 ? (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, paddingTop: 4 }}>
                    {Object.entries(engines).map(([name, ok]) => (
                      <Text
                        key={name}
                        style={{
                          fontSize: 11,
                          fontWeight: "700",
                          color: ok ? GLASS.emeraldDeep : GLASS.danger,
                        }}
                      >
                        {ok ? "✓" : "✕"} {name}
                      </Text>
                    ))}
                  </View>
                ) : null}
              </View>
            </GlassCard>
          ) : null}

          {savedNotice ? (
            <Text style={{ fontSize: 12, color: GLASS.emeraldDeep, textAlign: "center", fontWeight: "700" }}>
              {savedNotice}
            </Text>
          ) : null}

          {/* About ConvertX */}
          <View style={{ alignItems: "center", gap: 3, paddingTop: 4 }}>
            <Text style={{ fontSize: 12, fontWeight: "800", color: GLASS.text }}>
              ConvertX v1.0.0 · Liquid Glass Edition
            </Text>
            <Text style={{ fontSize: 11, color: GLASS.textSecondary, textAlign: "center" }}>
              Media3 · PDFBox-Android · Commons Compress &amp; Junrar · ONNX Runtime
            </Text>
          </View>
        </ScrollView>
      </SafeAreaView>
    </GlassBackdrop>
  );
}
