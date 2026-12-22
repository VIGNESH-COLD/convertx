import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ConvertXLogo } from "@/components/Brand";
import { AppButton, AppInput, Card, GridTile, StatusPill } from "@/components/UI";
import { useConversion } from "@/context/ConversionContext";
import { COLORS, FONT, RADIUS, SPACE } from "@/theme/design";
import { formatBytes, formatRelativeDate } from "@/utils/format";

const HOME_POPULAR = [
  { id: "pdf-docx", source: "pdf", target: "docx", label: "PDF to Word", category: "document" },
  { id: "docx-pdf", source: "docx", target: "pdf", label: "Word to PDF", category: "document" },
  { id: "svg-png", source: "svg", target: "png", label: "SVG to PNG", category: "image" },
  { id: "jpg-png", source: "jpg", target: "png", label: "JPG to PNG", category: "image" },
  { id: "mp4-m4a", source: "mp4", target: "m4a", label: "MP4 to Audio", category: "video" },
  { id: "png-pdf", source: "png", target: "pdf", label: "PNG to PDF", category: "image" },
  { id: "mp4-gif", source: "mp4", target: "gif", label: "MP4 to GIF", category: "video" },
  { id: "rar-zip", source: "rar", target: "zip", label: "RAR to ZIP", category: "archive" },
];

export default function HomeScreen() {
  const router = useRouter();
  const {
    engineMode,
    capabilities,
    history,
    favorites,
    toggleFavorite,
    isFavorite,
    refreshCapabilities,
    refreshHistory,
    setPresetShortcut,
    setActiveJob,
  } = useConversion();

  const [query, setQuery] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([refreshCapabilities(), refreshHistory()]);
    setRefreshing(false);
  };

  const categories = capabilities.categories;

  const matchingShortcuts = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const pool = [...HOME_POPULAR, ...capabilities.popular];
    const seen = new Set<string>();
    return pool.filter((item) => {
      const key = `${item.source}-${item.target}`;
      if (seen.has(key)) return false;
      const hit =
        item.label.toLowerCase().includes(q) ||
        item.source.toLowerCase().includes(q) ||
        item.target.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q);
      if (hit) seen.add(key);
      return hit;
    });
  }, [query, capabilities.popular]);

  const favChips = useMemo(() => {
    if (favorites.length > 0) return favorites;
    return [
      { favorite_key: "pdf-docx", label: "PDF to Word", category: "document", source_format: "pdf", target_format: "docx" },
      { favorite_key: "svg-png", label: "SVG to PNG", category: "image", source_format: "svg", target_format: "png" },
    ];
  }, [favorites]);

  const recentJobs = history.slice(0, 4);

  const handleShortcutPress = (source: string, target: string) => {
    setPresetShortcut(source, target);
    router.push("/(tabs)/convert");
  };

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
        {/* Header */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            minHeight: 44,
          }}
        >
          <ConvertXLogo />
          <StatusPill
            label={engineMode === "local" ? "On-device" : "Cloud"}
            onPress={() => router.push("/(tabs)/settings")}
          />
        </View>

        {/* Deep Forest Hero Card */}
        <Card variant="hero" padding={20}>
          <View style={{ gap: 14 }}>
            <Text
              style={{
                fontFamily: FONT.bold,
                fontSize: 26,
                lineHeight: 32,
                letterSpacing: -0.4,
                color: COLORS.white,
              }}
            >
              {"Every format.\nOne place."}
            </Text>
            <AppButton
              label="+ Choose a file"
              variant="white"
              onPress={() => {
                setPresetShortcut(null, null);
                router.push("/(tabs)/convert");
              }}
            />
          </View>
        </Card>

        {/* Search Input */}
        <AppInput
          value={query}
          onChangeText={setQuery}
          onClear={() => setQuery("")}
          placeholder="Search formats: PDF, JPG, FLAC"
          accessibilityLabel="Search formats"
        />

        {/* Live Search Matches */}
        {query.trim().length > 0 ? (
          matchingShortcuts.length === 0 ? (
            <Card padding={14}>
              <Text style={{ fontFamily: FONT.regular, fontSize: 12, color: COLORS.muted }}>
                No shortcut matches "{query.trim()}".
              </Text>
            </Card>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {matchingShortcuts.map((item) => {
                const fav = isFavorite(item.id);
                return (
                  <Pressable
                    key={`${item.source}-${item.target}`}
                    onPress={() => handleShortcutPress(item.source, item.target)}
                    style={({ pressed }) => ({
                      minHeight: 44,
                      paddingHorizontal: 12,
                      borderRadius: RADIUS.button,
                      backgroundColor: pressed ? COLORS.softPressed : COLORS.soft,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 6,
                    })}
                  >
                    <Text style={{ fontFamily: FONT.semibold, fontSize: 13, color: COLORS.primary }}>
                      {item.label}
                    </Text>
                    <TouchableOpacity
                      hitSlop={8}
                      onPress={() =>
                        toggleFavorite({
                          favorite_key: item.id,
                          label: item.label,
                          category: item.category,
                          source_format: item.source,
                          target_format: item.target,
                        })
                      }
                    >
                      <Text style={{ fontSize: 13, color: COLORS.primary }}>{fav ? "★" : "☆"}</Text>
                    </TouchableOpacity>
                  </Pressable>
                );
              })}
            </ScrollView>
          )
        ) : (
          /* Favorite Quick Chips */
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {favChips.map((fav) => (
              <Pressable
                key={fav.favorite_key}
                onPress={() =>
                  fav.source_format && fav.target_format
                    ? handleShortcutPress(fav.source_format, fav.target_format)
                    : router.push("/(tabs)/tools")
                }
                style={({ pressed }) => ({
                  minHeight: 44,
                  paddingHorizontal: 12,
                  borderRadius: RADIUS.button,
                  backgroundColor: pressed ? COLORS.softPressed : COLORS.soft,
                  justifyContent: "center",
                })}
              >
                <Text style={{ fontFamily: FONT.semibold, fontSize: 13, color: COLORS.primary }}>
                  ★ {fav.label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        )}

        {/* 6-Tile 2-Column Category Grid */}
        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: SPACE.gridGap }}>
          {categories.map((cat) => (
            <GridTile
              key={cat.id}
              title={cat.title}
              subtitle={cat.subtitle}
              style={{ width: "48.8%" }}
              onPress={() =>
                cat.id === "other" || cat.id === "archive"
                  ? router.push("/(tabs)/tools")
                  : router.push("/(tabs)/convert")
              }
            />
          ))}
        </View>

        {/* Recent Conversions Card */}
        <Card padding={14} paddingVertical={4}>
          {recentJobs.length === 0 ? (
            <View style={{ paddingVertical: 14, gap: 4 }}>
              <Text style={{ fontFamily: FONT.semibold, fontSize: 13, color: COLORS.text }}>
                No conversions yet
              </Text>
              <Text style={{ fontFamily: FONT.regular, fontSize: 12, color: COLORS.muted }}>
                Choose a file above to convert privately on your device.
              </Text>
            </View>
          ) : (
            recentJobs.map((job, idx) => (
              <TouchableOpacity
                key={job.id}
                onPress={() => {
                  setActiveJob(job);
                  router.push(job.status === "completed" ? "/result" : "/progress");
                }}
                style={{
                  minHeight: 54,
                  justifyContent: "center",
                  paddingVertical: 8,
                  borderTopWidth: idx > 0 ? 1 : 0,
                  borderTopColor: COLORS.divider,
                }}
              >
                <Text
                  style={{ fontFamily: FONT.semibold, fontSize: 13, color: COLORS.text }}
                  numberOfLines={1}
                >
                  {job.output_filename || job.source_filename}
                </Text>
                <Text
                  style={{
                    fontFamily: FONT.regular,
                    fontSize: 12,
                    color: job.status === "failed" ? COLORS.danger : COLORS.muted,
                    marginTop: 2,
                  }}
                  numberOfLines={1}
                >
                  {`${job.source_format.toUpperCase()} to ${job.target_format.toUpperCase()} · ${formatBytes(job.output_size_bytes)} · ${formatRelativeDate(job.created_at)}`}
                </Text>
              </TouchableOpacity>
            ))
          )}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}
