import { Feather } from "@expo/vector-icons";
import * as Sharing from "expo-sharing";
import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  Alert,
  Linking,
  Platform,
  RefreshControl,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { FormatBadge } from "@/components/Brand";
import { GlassBackdrop } from "@/components/GlassBackdrop";
import { GlassButton, GlassCard, GlassChip, GlassInput } from "@/components/GlassUI";
import { useConversion } from "@/context/ConversionContext";
import { resolveAbsoluteUrl } from "@/services/api";
import { GLASS } from "@/theme/glass";
import { formatBytes, formatRelativeDate } from "@/utils/format";

const FILTERS = ["all", "completed", "failed"] as const;

export default function HistoryScreen() {
  const router = useRouter();
  const { history, refreshHistory, deleteJob, clearAllHistory, setActiveJob } = useConversion();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const [search, setSearch] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    refreshHistory(filter, search);
  }, [filter]);

  const onRefresh = async () => {
    setRefreshing(true);
    await refreshHistory(filter, search);
    setRefreshing(false);
  };

  const handleClearAll = async () => {
    if (Platform.OS === "web") {
      await clearAllHistory();
    } else {
      Alert.alert("Clear History", "Delete all conversion records and saved output files?", [
        { text: "Cancel", style: "cancel" },
        { text: "Clear", style: "destructive", onPress: () => clearAllHistory() },
      ]);
    }
  };

  const handleOpenOrShare = async (url?: string | null) => {
    if (!url) return;
    if (url.startsWith("file://") && Platform.OS !== "web") {
      const ok = await Sharing.isAvailableAsync();
      if (ok) {
        await Sharing.shareAsync(url);
        return;
      }
    }
    const abs = await resolveAbsoluteUrl(url);
    await Linking.openURL(abs);
  };

  const filtered = history.filter((j) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      j.source_filename.toLowerCase().includes(q) ||
      (j.output_filename || "").toLowerCase().includes(q) ||
      j.source_format.toLowerCase().includes(q) ||
      j.target_format.toLowerCase().includes(q)
    );
  });

  return (
    <GlassBackdrop>
      <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 112, gap: 16 }}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={GLASS.emerald} colors={[GLASS.emerald]} />
          }
          showsVerticalScrollIndicator={false}
        >
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={{ fontSize: 26, fontWeight: "800", color: GLASS.text, letterSpacing: -0.5 }}>
              History
            </Text>
            {history.length > 0 ? (
              <TouchableOpacity
                onPress={handleClearAll}
                style={{
                  paddingHorizontal: 12,
                  paddingVertical: 6,
                  borderRadius: GLASS.radiusPill,
                  backgroundColor: GLASS.dangerMist,
                  borderWidth: 1,
                  borderColor: GLASS.dangerBorder,
                }}
              >
                <Text style={{ color: GLASS.danger, fontSize: 12, fontWeight: "700" }}>Clear All</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {/* Floating Glass Search Bar */}
          <GlassInput
            icon="search"
            value={search}
            onChangeText={setSearch}
            onClear={() => setSearch("")}
            placeholder="Filter by file name or format..."
          />

          {/* Glass Filter Pills */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {FILTERS.map((f) => (
              <GlassChip
                key={f}
                label={f.charAt(0).toUpperCase() + f.slice(1)}
                active={filter === f}
                tone={f === "failed" ? "peach" : "emerald"}
                onPress={() => setFilter(f)}
              />
            ))}
          </ScrollView>

          {filtered.length === 0 ? (
            <GlassCard tier="card" radius={GLASS.radiusXl} padding={34}>
              <View style={{ alignItems: "center", gap: 10 }}>
                <View
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: 18,
                    backgroundColor: GLASS.emeraldMist,
                    borderWidth: 1,
                    borderColor: GLASS.emeraldBorder,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Feather name="clock" size={26} color={GLASS.emerald} />
                </View>
                <Text style={{ color: GLASS.text, fontWeight: "800", fontSize: 16 }}>No matching conversions</Text>
                <Text style={{ color: GLASS.textSecondary, fontSize: 12, textAlign: "center", lineHeight: 18 }}>
                  Your on-device conversion history is saved privately in local SQLite.
                </Text>
                <GlassButton
                  label="Convert a File"
                  icon="upload"
                  compact
                  onPress={() => {
                    setSearch("");
                    setFilter("all");
                    router.push("/(tabs)/convert");
                  }}
                  style={{ marginTop: 4 }}
                />
              </View>
            </GlassCard>
          ) : (
            <GlassCard tier="card" radius={GLASS.radiusLg} padding={6}>
              {filtered.map((job, idx) => (
                <View
                  key={job.id}
                  style={{
                    padding: 14,
                    gap: 10,
                    borderBottomWidth: idx < filtered.length - 1 ? 1 : 0,
                    borderBottomColor: GLASS.warmOutline,
                  }}
                >
                  <TouchableOpacity
                    onPress={() => {
                      setActiveJob(job);
                      router.push(job.status === "completed" ? "/result" : "/progress");
                    }}
                    style={{ gap: 7 }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                      <Text style={{ color: GLASS.text, fontWeight: "800", fontSize: 14, flex: 1 }} numberOfLines={1}>
                        {job.output_filename || job.source_filename}
                      </Text>
                      <View
                        style={{
                          paddingHorizontal: 8,
                          paddingVertical: 3,
                          borderRadius: 99,
                          backgroundColor: job.status === "completed" ? GLASS.emeraldMist : GLASS.dangerMist,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 10,
                            fontWeight: "800",
                            textTransform: "uppercase",
                            color: job.status === "completed" ? GLASS.emeraldDeep : GLASS.danger,
                          }}
                        >
                          {job.status}
                        </Text>
                      </View>
                    </View>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                      <FormatBadge format={job.source_format} size="sm" />
                      <Feather name="arrow-right" size={11} color={GLASS.emerald} />
                      <FormatBadge format={job.target_format} category="image" size="sm" />
                      <Text style={{ fontSize: 11, color: GLASS.textSecondary }}>
                        {formatBytes(job.output_size_bytes)} · {formatRelativeDate(job.created_at)}
                      </Text>
                    </View>
                  </TouchableOpacity>

                  <View style={{ flexDirection: "row", gap: 8 }}>
                    {job.status === "completed" && job.download_url ? (
                      <TouchableOpacity
                        onPress={() => handleOpenOrShare(job.download_url)}
                        style={{
                          flex: 1,
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 6,
                          paddingVertical: 8,
                          borderRadius: GLASS.radiusSm,
                          backgroundColor: GLASS.emeraldMist,
                          borderWidth: 1,
                          borderColor: GLASS.emeraldBorder,
                        }}
                      >
                        <Feather name="share-2" size={13} color={GLASS.emeraldDeep} />
                        <Text style={{ color: GLASS.emeraldDeep, fontWeight: "700", fontSize: 12 }}>
                          Download / Share
                        </Text>
                      </TouchableOpacity>
                    ) : null}
                    <TouchableOpacity
                      onPress={() => deleteJob(job.id)}
                      style={{
                        paddingHorizontal: 13,
                        paddingVertical: 8,
                        borderRadius: GLASS.radiusSm,
                        backgroundColor: GLASS.dangerMist,
                        borderWidth: 1,
                        borderColor: GLASS.dangerBorder,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Feather name="trash-2" size={14} color={GLASS.danger} />
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </GlassCard>
          )}
        </ScrollView>
      </SafeAreaView>
    </GlassBackdrop>
  );
}
