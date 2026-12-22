import * as Sharing from "expo-sharing";
import { useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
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

import { AppButton, AppInput, Card, Chip } from "@/components/UI";
import { useConversion } from "@/context/ConversionContext";
import { resolveAbsoluteUrl } from "@/services/api";
import { COLORS, FONT, SPACE } from "@/theme/design";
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
      Alert.alert("Clear history", "Delete all conversion records and saved output files?", [
        { text: "Cancel", style: "cancel" },
        { text: "Clear all", style: "destructive", onPress: () => clearAllHistory() },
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

  const filtered = useMemo(() => {
    return history.filter((j) => {
      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      return (
        j.source_filename.toLowerCase().includes(q) ||
        (j.output_filename || "").toLowerCase().includes(q) ||
        j.source_format.toLowerCase().includes(q) ||
        j.target_format.toLowerCase().includes(q)
      );
    });
  }, [history, search]);

  const groups = useMemo(() => {
    const map: Record<string, typeof filtered> = {};
    for (const job of filtered) {
      const label = formatRelativeDate(job.created_at);
      if (!map[label]) map[label] = [];
      map[label].push(job);
    }
    return Object.entries(map);
  }, [filtered]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.bg }} edges={["top"]}>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: SPACE.screenX,
          paddingTop: 12,
          paddingBottom: 28,
          gap: SPACE.gap,
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={COLORS.primary}
            colors={[COLORS.primary]}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {/* Header Row */}
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
            minHeight: 44,
          }}
        >
          <Text style={{ fontFamily: FONT.bold, fontSize: 26, lineHeight: 32, letterSpacing: -0.4, color: COLORS.text }}>
            History
          </Text>
          {history.length > 0 ? (
            <TouchableOpacity onPress={handleClearAll} style={{ minHeight: 44, justifyContent: "center" }}>
              <Text style={{ fontFamily: FONT.semibold, fontSize: 13, color: COLORS.danger }}>
                Clear all
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Search Filter */}
        <AppInput
          value={search}
          onChangeText={setSearch}
          onClear={() => setSearch("")}
          placeholder="Filter by name or format"
          accessibilityLabel="Filter history"
        />

        {/* Filter Chips */}
        <View style={{ flexDirection: "row", gap: 8 }}>
          {FILTERS.map((f) => (
            <Chip
              key={f}
              label={f.charAt(0).toUpperCase() + f.slice(1)}
              active={filter === f}
              onPress={() => setFilter(f)}
            />
          ))}
        </View>

        {filtered.length === 0 ? (
          <Card padding={20}>
            <View style={{ alignItems: "center", gap: 10 }}>
              <Text style={{ fontFamily: FONT.bold, fontSize: 15, color: COLORS.text }}>
                No matching conversions
              </Text>
              <Text style={{ fontFamily: FONT.regular, fontSize: 12, color: COLORS.muted, textAlign: "center" }}>
                Your on-device conversion history is saved privately on your phone.
              </Text>
              <AppButton
                label="Choose a file"
                variant="primary"
                compact
                onPress={() => {
                  setSearch("");
                  setFilter("all");
                  router.push("/(tabs)/convert");
                }}
                style={{ marginTop: 4 }}
              />
            </View>
          </Card>
        ) : (
          groups.map(([groupLabel, jobs]) => (
            <View key={groupLabel} style={{ gap: 10 }}>
              <Text style={{ fontFamily: FONT.regular, fontSize: 12, color: COLORS.muted }}>
                {groupLabel}
              </Text>
              {jobs.map((job) => (
                <Card key={job.id} padding={14} paddingVertical={12}>
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() => {
                      setActiveJob(job);
                      router.push(job.status === "completed" ? "/result" : "/progress");
                    }}
                    style={{ gap: 3 }}
                  >
                    <Text
                      style={{ fontFamily: FONT.bold, fontSize: 13, color: COLORS.text }}
                      numberOfLines={1}
                    >
                      {job.output_filename || job.source_filename}
                    </Text>
                    <Text
                      style={{
                        fontFamily: FONT.regular,
                        fontSize: 12,
                        color: job.status === "failed" ? COLORS.danger : COLORS.muted,
                      }}
                    >
                      {`${job.source_format.toUpperCase()} to ${job.target_format.toUpperCase()} · ${formatBytes(job.output_size_bytes)} · ${
                        job.status === "completed"
                          ? "✓ Completed"
                          : job.status === "failed"
                            ? "✕ Failed"
                            : job.status
                      }`}
                    </Text>
                  </TouchableOpacity>
                  <View
                    style={{
                      flexDirection: "row",
                      justifyContent: "space-between",
                      alignItems: "center",
                      marginTop: 8,
                    }}
                  >
                    {job.status === "completed" && job.download_url ? (
                      <AppButton
                        label="Share or save"
                        variant="soft"
                        compact
                        onPress={() => handleOpenOrShare(job.download_url)}
                      />
                    ) : (
                      <View />
                    )}
                    <TouchableOpacity
                      onPress={() => deleteJob(job.id)}
                      style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 8 }}
                    >
                      <Text style={{ fontFamily: FONT.semibold, fontSize: 13, color: COLORS.danger }}>
                        Delete
                      </Text>
                    </TouchableOpacity>
                  </View>
                </Card>
              ))}
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
