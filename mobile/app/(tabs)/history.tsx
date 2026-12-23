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

import { AppInput, Card, Chip } from "@/components/UI";
import { useConversion } from "@/context/ConversionContext";
import { useTheme } from "@/context/ThemeContext";
import { resolveAbsoluteUrl } from "@/services/api";
import { listLocalHistory } from "@/services/localDb";
import { FONT, SPACE } from "@/theme/design";
import { formatBytes, formatRelativeDate } from "@/utils/format";

const FILTERS = ["all", "completed", "failed"] as const;

export default function HistoryScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { history, refreshHistory, deleteJob, clearAllHistory, setActiveJob } = useConversion();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const [search, setSearch] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [matchingHistory, setMatchingHistory] = useState<typeof history>([]);
  const hasFilter = filter !== "all" || search.trim().length > 0;

  useEffect(() => {
    if (!hasFilter) return;
    let current = true;
    void listLocalHistory(filter, search).then((items) => {
      if (current) setMatchingHistory(items);
    }).catch(() => {
      if (current) setMatchingHistory(history);
    });
    return () => { current = false; };
  }, [filter, hasFilter, history, search]);

  const onRefresh = async () => {
    setRefreshing(true);
    await refreshHistory();
    setRefreshing(false);
  };

  const handleClearAll = async () => {
    if (Platform.OS === "web") {
      await clearAllHistory();
    } else {
      Alert.alert("Clear all", "Delete all conversion records and saved output files?", [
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
    return (hasFilter ? matchingHistory : history).filter((j) => {
      if (filter !== "all" && j.status !== filter) return false;
      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      return (
        j.source_filename.toLowerCase().includes(q) ||
        (j.output_filename || "").toLowerCase().includes(q) ||
        j.source_format.toLowerCase().includes(q) ||
        j.target_format.toLowerCase().includes(q)
      );
    });
  }, [hasFilter, history, matchingHistory, filter, search]);

  const groups = useMemo(() => {
    const map: Record<string, typeof filtered> = {};
    for (const job of filtered) {
      const rel = formatRelativeDate(job.created_at);
      const label = rel === "Just now" || rel.endsWith("m ago") || rel.endsWith("h ago") ? "Today" : rel;
      if (!map[label]) map[label] = [];
      map[label].push(job);
    }
    return Object.entries(map);
  }, [filtered]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={["top"]}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingTop: SPACE.pageTop,
          paddingHorizontal: SPACE.pageX,
          paddingBottom: SPACE.pageBottom,
          gap: SPACE.gap,
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.acc}
            colors={[colors.acc]}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {/* Header Row */}
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <Text style={{ fontFamily: FONT.extrabold, fontSize: 28, lineHeight: 34, color: colors.text }}>
            History
          </Text>
          {history.length > 0 ? (
            <TouchableOpacity onPress={handleClearAll} style={{ minHeight: 44, justifyContent: "center" }}>
              <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.bad }}>
                Clear all
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Filter Input */}
        <AppInput
          value={search}
          onChangeText={setSearch}
          onClear={() => setSearch("")}
          placeholder="Filter by name or format"
          accessibilityLabel="Filter history"
        />

        {/* Segmented Filter Chips */}
        <View style={{ flexDirection: "row", gap: SPACE.segGap }}>
          {FILTERS.map((f) => (
            <Chip
              key={f}
              label={f.charAt(0).toUpperCase() + f.slice(1)}
              active={filter === f}
              onPress={() => setFilter(f)}
              style={{ flex: 1 }}
            />
          ))}
        </View>

        {filtered.length === 0 ? (
          <Card padding={20}>
            <View style={{ alignItems: "center", gap: 6 }}>
              <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.text }}>
                No matching conversions
              </Text>
              <Text style={{ fontFamily: FONT.regular, fontSize: 12.5, color: colors.mute, textAlign: "center" }}>
                Your conversions stay privately on your phone.
              </Text>
            </View>
          </Card>
        ) : (
          groups.map(([groupLabel, jobs]) => (
            <View key={groupLabel} style={{ gap: SPACE.gap }}>
              <Text style={{ fontFamily: FONT.extrabold, fontSize: 15, color: colors.text, marginTop: 6 }}>
                {groupLabel}
              </Text>
              {jobs.map((job) => {
                const isFailed = job.status === "failed";
                const info = isFailed
                  ? `${job.source_format.toUpperCase()} to ${job.target_format.toUpperCase()}, failed`
                  : `${job.source_format.toUpperCase()} to ${job.target_format.toUpperCase()}, ${formatBytes(job.output_size_bytes)}, ${job.status}`;
                return (
                  <Card key={job.id}>
                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={() => {
                        setActiveJob(job);
                        router.push(isFailed ? "/progress" : "/result");
                      }}
                    >
                      <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.text }} numberOfLines={1}>
                        {job.output_filename || job.source_filename}
                      </Text>
                      <Text style={{ fontFamily: FONT.regular, fontSize: 12.5, color: colors.mute, marginTop: 2 }}>
                        {info}
                      </Text>
                    </TouchableOpacity>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                      {isFailed ? (
                        <TouchableOpacity
                          onPress={() => router.push("/(tabs)/convert")}
                          style={{ minHeight: 44, justifyContent: "center" }}
                        >
                          <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.acc }}>
                            Try again
                          </Text>
                        </TouchableOpacity>
                      ) : job.download_url ? (
                        <TouchableOpacity
                          onPress={() => handleOpenOrShare(job.download_url)}
                          style={{ minHeight: 44, justifyContent: "center" }}
                        >
                          <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.acc }}>
                            Share or save
                          </Text>
                        </TouchableOpacity>
                      ) : (
                        <View />
                      )}
                      <TouchableOpacity
                        onPress={() => deleteJob(job.id)}
                        style={{ minHeight: 44, justifyContent: "center" }}
                      >
                        <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.bad }}>
                          Delete
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </Card>
                );
              })}
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
