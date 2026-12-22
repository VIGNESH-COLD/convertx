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
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { FormatBadge } from "@/components/Brand";
import { useConversion } from "@/context/ConversionContext";
import { useTheme } from "@/context/ThemeContext";
import { resolveAbsoluteUrl } from "@/services/api";
import { formatBytes, formatRelativeDate } from "@/utils/format";

const FILTERS = ["all", "completed", "failed"] as const;

export default function HistoryScreen() {
  const router = useRouter();
  const { colors } = useTheme();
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
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={["top"]}>
      <ScrollView
        contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={{ fontSize: 24, fontWeight: "800", color: colors.text }}>History</Text>
          {history.length > 0 ? (
            <TouchableOpacity onPress={handleClearAll}>
              <Text style={{ color: colors.danger, fontSize: 13, fontWeight: "600" }}>Clear All</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            backgroundColor: colors.card,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: colors.border,
            paddingHorizontal: 12,
            height: 44,
            gap: 8,
          }}
        >
          <Feather name="search" size={16} color={colors.muted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Filter by file name or format..."
            placeholderTextColor={colors.muted}
            style={{ flex: 1, color: colors.text, fontSize: 13 }}
          />
          {search ? (
            <TouchableOpacity onPress={() => setSearch("")}>
              <Feather name="x" size={16} color={colors.muted} />
            </TouchableOpacity>
          ) : null}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {FILTERS.map((f) => {
            const active = filter === f;
            return (
              <TouchableOpacity
                key={f}
                onPress={() => setFilter(f)}
                style={{
                  paddingHorizontal: 14,
                  paddingVertical: 7,
                  borderRadius: 99,
                  backgroundColor: active ? colors.primary : colors.card,
                  borderWidth: 1,
                  borderColor: active ? colors.primary : colors.border,
                }}
              >
                <Text style={{ color: active ? "#FFFFFF" : colors.text, fontSize: 12, fontWeight: "600", textTransform: "capitalize" }}>
                  {f}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {filtered.length === 0 ? (
          <View
            style={{
              backgroundColor: colors.card,
              borderRadius: 18,
              borderWidth: 1,
              borderColor: colors.border,
              padding: 36,
              alignItems: "center",
              gap: 10,
            }}
          >
            <Feather name="clock" size={28} color={colors.muted} />
            <Text style={{ color: colors.text, fontWeight: "700", fontSize: 15 }}>No matching conversions</Text>
            <Text style={{ color: colors.muted, fontSize: 12, textAlign: "center", lineHeight: 17 }}>
              Your on-device conversion history is saved privately in local SQLite.
            </Text>
            <TouchableOpacity
              onPress={() => {
                setSearch("");
                setFilter("all");
                router.push("/(tabs)/convert");
              }}
              style={{
                marginTop: 4,
                backgroundColor: colors.primary,
                paddingHorizontal: 16,
                paddingVertical: 9,
                borderRadius: 12,
              }}
            >
              <Text style={{ color: "#FFFFFF", fontWeight: "700", fontSize: 13 }}>Convert a File</Text>
            </TouchableOpacity>
          </View>
        ) : (
          filtered.map((job) => (
            <View
              key={job.id}
              style={{
                backgroundColor: colors.card,
                borderRadius: 18,
                borderWidth: 1,
                borderColor: colors.border,
                padding: 15,
                gap: 10,
              }}
            >
              <TouchableOpacity
                onPress={() => {
                  setActiveJob(job);
                  router.push(job.status === "completed" ? "/result" : "/progress");
                }}
                style={{ gap: 6 }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <Text style={{ color: colors.text, fontWeight: "700", fontSize: 14, flex: 1 }} numberOfLines={1}>
                    {job.output_filename || job.source_filename}
                  </Text>
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: "700",
                      color:
                        job.status === "completed"
                          ? colors.secondary
                          : job.status === "failed"
                            ? colors.danger
                            : colors.primary,
                      textTransform: "capitalize",
                    }}
                  >
                    {job.status}
                  </Text>
                </View>

                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <FormatBadge format={job.source_format} size="sm" />
                  <Feather name="arrow-right" size={12} color={colors.muted} />
                  <FormatBadge format={job.target_format} size="sm" category="image" />
                  <Text style={{ fontSize: 11, color: colors.muted }}>
                    {formatBytes(job.output_size_bytes)} • {formatRelativeDate(job.created_at)}
                  </Text>
                </View>
              </TouchableOpacity>

              <View style={{ flexDirection: "row", gap: 8, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 }}>
                {job.status === "completed" && job.download_url ? (
                  <TouchableOpacity
                    onPress={() => handleOpenOrShare(job.download_url)}
                    style={{
                      flex: 1,
                      backgroundColor: `${colors.primary}18`,
                      borderRadius: 10,
                      paddingVertical: 8,
                      alignItems: "center",
                      flexDirection: "row",
                      justifyContent: "center",
                      gap: 6,
                    }}
                  >
                    <Feather name="share-2" size={14} color={colors.primary} />
                    <Text style={{ color: colors.primary, fontWeight: "600", fontSize: 12 }}>Share / Save</Text>
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity
                  onPress={() => deleteJob(job.id)}
                  style={{
                    flex: 1,
                    backgroundColor: "#EF444414",
                    borderRadius: 10,
                    paddingVertical: 8,
                    alignItems: "center",
                    flexDirection: "row",
                    justifyContent: "center",
                    gap: 6,
                  }}
                >
                  <Feather name="trash-2" size={14} color={colors.danger} />
                  <Text style={{ color: colors.danger, fontWeight: "600", fontSize: 12 }}>Delete</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
