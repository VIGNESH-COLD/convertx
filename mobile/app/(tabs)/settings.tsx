import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useEffect, useState } from "react";
import { Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useConversion } from "@/context/ConversionContext";
import { useTheme } from "@/context/ThemeContext";
import { checkHealth, getApiBaseUrl, setApiBaseUrl } from "@/services/api";
import { clearTempCache, getStorageUsageBytes } from "@/services/localStorage";
import { formatBytes } from "@/utils/format";
import {
  AiModelStatus,
  deleteAiModel,
  downloadAiModel,
  getAiModelStatus,
  isAiModuleAvailable,
  subscribeAiProgress,
} from "../../modules/convertx-ai";

export default function SettingsScreen() {
  const { mode, setMode, colors } = useTheme();
  const { engineMode, setEngineMode, refreshCapabilities } = useConversion();

  const [apiUrl, setApiUrl] = useState("");
  const [savedNotice, setSavedNotice] = useState("");
  const [storageStats, setStorageStats] = useState({ outputsBytes: 0, tempBytes: 0, freeBytes: 0, totalBytes: 0 });
  const [engines, setEngines] = useState<Record<string, boolean>>({});
  const [aiStatus, setAiStatus] = useState<AiModelStatus | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMsg, setAiMsg] = useState("");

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
    if (engineMode === "cloud") {
      checkHealth()
        .then((h) => setEngines(h.engines || {}))
        .catch(() => {});
    }
  }, [engineMode]);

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
    "Media3 Hardware Video",
    "Video → GIF89a",
    "Video/Audio → WAV & FLAC",
    "Video → M4A/AAC",
    "Audio → MP4 Cover",
    "SVG Vector Rendering",
    "PDF Merge / Split / Compress",
    "PDF AES-256 Protect / Unlock",
    "PDF → PNG / JPG / TXT / DOCX",
    "DOCX & EPUB ↔ HTML/PDF/TXT",
    "ZIP ↔ 7Z ↔ TAR ↔ TAR.GZ",
    "RAR4 Read-Only Extract",
    "Images (JPG/PNG/WebP/HEIC/AVIF/BMP/ICO)",
    "Images → PDF",
    "Excel (XLSX ↔ CSV/JSON/PDF)",
    "Data (JSON ↔ CSV ↔ XML)",
    "QR Code (SVG)",
    "Optional AI Cutout (ONNX)",
    "SQLite History",
  ];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={["top"]}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 18, paddingBottom: 40 }}>
        <Text style={{ fontSize: 24, fontWeight: "800", color: colors.text }}>Settings</Text>

        {/* Conversion Engine Mode */}
        <View style={{ backgroundColor: colors.card, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 12 }}>
          <Text style={{ fontSize: 15, fontWeight: "700", color: colors.text }}>Conversion Mode</Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {[
              { id: "local" as const, label: "On-Device (24/7)", icon: "smartphone" as const },
              { id: "cloud" as const, label: "Optional Cloud", icon: "cloud" as const },
            ].map((opt) => {
              const active = engineMode === opt.id;
              return (
                <TouchableOpacity
                  key={opt.id}
                  onPress={() => setEngineMode(opt.id)}
                  style={{
                    flex: 1,
                    paddingVertical: 11,
                    borderRadius: 12,
                    backgroundColor: active ? colors.primary : colors.elevated,
                    alignItems: "center",
                    flexDirection: "row",
                    justifyContent: "center",
                    gap: 6,
                  }}
                >
                  <Feather name={opt.icon} size={15} color={active ? "#FFF" : colors.text} />
                  <Text style={{ color: active ? "#FFF" : colors.text, fontWeight: "700", fontSize: 12 }}>
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <Text style={{ fontSize: 12, color: colors.muted, lineHeight: 17 }}>
            {engineMode === "local"
              ? "Runs completely inside your phone with no server, no login, and no internet required."
              : "Connects to a self-hosted FastAPI backend for LibreOffice, FFmpeg, Ghostscript & RAR."}
          </Text>
        </View>

        {/* Active On-Device Engines */}
        <View style={{ backgroundColor: colors.card, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 10 }}>
          <Text style={{ fontSize: 15, fontWeight: "700", color: colors.text }}>Active On-Device Engines</Text>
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
                  borderRadius: 99,
                  backgroundColor: "#00C2A81A",
                }}
              >
                <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: "#00C2A8" }} />
                <Text style={{ fontSize: 11, fontWeight: "600", color: "#00C2A8" }}>{label}</Text>
              </View>
            ))}
          </View>
          <Text style={{ fontSize: 11, color: colors.muted }}>
            All core on-device engines active offline 24/7 — zero server required.
          </Text>
        </View>

        {/* Optional On-Device AI Model */}
        <View style={{ backgroundColor: colors.card, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 10 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={{ fontSize: 15, fontWeight: "700", color: colors.text }}>On-Device AI Model</Text>
            <Text style={{ fontSize: 11, fontWeight: "700", color: aiStatus?.downloaded ? "#00C2A8" : "#F59E0B" }}>
              {aiStatus?.downloaded ? "Installed" : "Optional · 4.6 MB"}
            </Text>
          </View>
          <Text style={{ fontSize: 12, color: colors.muted, lineHeight: 17 }}>
            {aiStatus?.modelName || "U2-Netp (Apache-2.0)"} powers offline background removal and is downloaded only on demand.
            {aiStatus?.downloaded ? ` Size on disk: ${formatBytes(aiStatus.sizeBytes)}.` : ""}
          </Text>
          {aiMsg ? <Text style={{ fontSize: 11, color: colors.secondary }}>{aiMsg}</Text> : null}
          {aiStatus?.downloaded ? (
            <TouchableOpacity
              onPress={handleDeleteModel}
              disabled={aiBusy}
              style={{ backgroundColor: "#EF44441A", borderRadius: 12, paddingVertical: 11, alignItems: "center" }}
            >
              <Text style={{ color: "#EF4444", fontWeight: "700", fontSize: 13 }}>Delete AI Model</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              onPress={handleDownloadModel}
              disabled={aiBusy || !isAiModuleAvailable}
              style={{
                backgroundColor: aiBusy || !isAiModuleAvailable ? colors.elevated : colors.primary,
                borderRadius: 12,
                paddingVertical: 11,
                alignItems: "center",
              }}
            >
              <Text style={{ color: isAiModuleAvailable && !aiBusy ? "#FFF" : colors.muted, fontWeight: "700", fontSize: 13 }}>
                {aiBusy ? "Downloading..." : isAiModuleAvailable ? "Download Model (4.6 MB)" : "Requires Android APK"}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Storage Manager */}
        <View style={{ backgroundColor: colors.card, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 12 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={{ fontSize: 15, fontWeight: "700", color: colors.text }}>Local Storage</Text>
            {storageStats.freeBytes > 0 ? (
              <Text style={{ fontSize: 11, fontWeight: "700", color: "#00C2A8" }}>
                {formatBytes(storageStats.freeBytes)} free
              </Text>
            ) : null}
          </View>

          {(() => {
            const appTotal = storageStats.outputsBytes + storageStats.tempBytes;
            const denom = Math.max(appTotal, 1);
            const outPct = appTotal > 0 ? Math.max(4, Math.round((storageStats.outputsBytes / denom) * 100)) : 0;
            const tmpPct = appTotal > 0 ? Math.max(storageStats.tempBytes > 0 ? 4 : 0, Math.round((storageStats.tempBytes / denom) * 100)) : 0;
            return (
              <View style={{ gap: 6 }}>
                <View
                  style={{
                    height: 10,
                    borderRadius: 99,
                    backgroundColor: colors.elevated,
                    overflow: "hidden",
                    flexDirection: "row",
                  }}
                >
                  {outPct > 0 ? <View style={{ width: `${outPct}%`, backgroundColor: colors.primary }} /> : null}
                  {tmpPct > 0 ? <View style={{ width: `${tmpPct}%`, backgroundColor: colors.warning }} /> : null}
                </View>
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <Text style={{ fontSize: 11, color: colors.muted }}>ConvertX used: {formatBytes(appTotal)}</Text>
                  {storageStats.totalBytes > 0 ? (
                    <Text style={{ fontSize: 11, color: colors.muted }}>Device: {formatBytes(storageStats.totalBytes)}</Text>
                  ) : null}
                </View>
              </View>
            );
          })()}

          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary }} />
              <Text style={{ fontSize: 13, color: colors.muted }}>Saved Outputs</Text>
            </View>
            <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>{formatBytes(storageStats.outputsBytes)}</Text>
          </View>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.warning }} />
              <Text style={{ fontSize: 13, color: colors.muted }}>Temp Cache</Text>
            </View>
            <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>{formatBytes(storageStats.tempBytes)}</Text>
          </View>
          <TouchableOpacity
            onPress={handleClearCache}
            style={{
              backgroundColor: colors.elevated,
              borderRadius: 12,
              paddingVertical: 11,
              alignItems: "center",
              flexDirection: "row",
              justifyContent: "center",
              gap: 6,
            }}
          >
            <Feather name="trash-2" size={14} color={colors.text} />
            <Text style={{ color: colors.text, fontWeight: "600", fontSize: 13 }}>Clear Temp Cache</Text>
          </TouchableOpacity>
        </View>

        {/* Appearance */}
        <View style={{ backgroundColor: colors.card, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 12 }}>
          <Text style={{ fontSize: 15, fontWeight: "700", color: colors.text }}>Appearance</Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {(["light", "dark", "system"] as const).map((m) => {
              const active = mode === m;
              return (
                <TouchableOpacity
                  key={m}
                  onPress={() => setMode(m)}
                  style={{
                    flex: 1,
                    paddingVertical: 10,
                    borderRadius: 12,
                    backgroundColor: active ? colors.primary : colors.elevated,
                    alignItems: "center",
                    flexDirection: "row",
                    justifyContent: "center",
                    gap: 6,
                  }}
                >
                  <Feather
                    name={m === "light" ? "sun" : m === "dark" ? "moon" : "smartphone"}
                    size={14}
                    color={active ? "#FFF" : colors.text}
                  />
                  <Text style={{ color: active ? "#FFF" : colors.text, fontWeight: "600", textTransform: "capitalize" }}>
                    {m}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Optional Cloud Backend Config */}
        {engineMode === "cloud" ? (
          <View style={{ backgroundColor: colors.card, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 10 }}>
            <Text style={{ fontSize: 15, fontWeight: "700", color: colors.text }}>Cloud Backend Server URL</Text>
            <TextInput
              value={apiUrl}
              onChangeText={setApiUrl}
              autoCapitalize="none"
              placeholder="https://your-convertx-api.up.railway.app"
              placeholderTextColor={colors.muted}
              style={{ backgroundColor: colors.elevated, borderRadius: 12, padding: 12, color: colors.text, fontSize: 13 }}
            />
            <TouchableOpacity
              onPress={handleSaveUrl}
              style={{ backgroundColor: colors.primary, borderRadius: 12, paddingVertical: 11, alignItems: "center" }}
            >
              <Text style={{ color: "#FFF", fontWeight: "700" }}>Save &amp; Test Connection</Text>
            </TouchableOpacity>
            {Object.keys(engines).length > 0 ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, paddingTop: 4 }}>
                {Object.entries(engines).map(([name, ok]) => (
                  <Text key={name} style={{ fontSize: 11, fontWeight: "600", color: ok ? "#00C2A8" : "#EF4444" }}>
                    {ok ? "✓" : "✕"} {name}
                  </Text>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}

        {savedNotice ? <Text style={{ fontSize: 12, color: colors.secondary, textAlign: "center", fontWeight: "600" }}>{savedNotice}</Text> : null}

        {/* About */}
        <View style={{ alignItems: "center", gap: 3, paddingTop: 6 }}>
          <Text style={{ fontSize: 12, fontWeight: "700", color: colors.text }}>ConvertX v1.0.0 · 100% On-Device</Text>
          <Text style={{ fontSize: 11, color: colors.muted, textAlign: "center" }}>
            Media3 · PDFBox-Android · Commons Compress &amp; Junrar · ONNX Runtime
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
