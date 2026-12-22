import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ConvertXLogo, FormatBadge } from "@/components/Brand";
import { useConversion } from "@/context/ConversionContext";
import { useTheme } from "@/context/ThemeContext";
import { formatBytes, formatRelativeDate, getCategoryColor } from "@/utils/format";

export default function HomeScreen() {
  const router = useRouter();
  const { colors, isDark, toggleTheme } = useTheme();
  const {
    engineMode,
    capabilities,
    apiOnline,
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
  const popular = useMemo(() => {
    const items = capabilities.popular;
    if (!query.trim()) return items;
    const q = query.trim().toLowerCase();
    return items.filter(
      (p) =>
        p.label.toLowerCase().includes(q) ||
        p.source.toLowerCase().includes(q) ||
        p.target.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
    );
  }, [capabilities, query]);

  const recentJobs = history.slice(0, 4);

  const handleShortcutPress = (source: string, target: string) => {
    setPresetShortcut(source, target);
    router.push("/(tabs)/convert");
  };

  const badgeLabel = engineMode === "local" ? "On-Device" : apiOnline ? "Cloud Live" : "Offline";
  const badgeColor = engineMode === "local" || apiOnline ? "#00C2A8" : "#EF4444";

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={["top"]}>
      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: 32, gap: 20 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <ConvertXLogo />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <TouchableOpacity
              onPress={() => router.push("/(tabs)/settings")}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                backgroundColor: `${badgeColor}1F`,
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 99,
              }}
            >
              <View style={{ width: 7, height: 7, borderRadius: 99, backgroundColor: badgeColor }} />
              <Text style={{ fontSize: 11, fontWeight: "700", color: badgeColor }}>{badgeLabel}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={toggleTheme}
              style={{
                width: 38,
                height: 38,
                borderRadius: 12,
                backgroundColor: colors.card,
                borderWidth: 1,
                borderColor: colors.border,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Feather name={isDark ? "sun" : "moon"} size={18} color={colors.text} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Search */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            backgroundColor: colors.card,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: colors.border,
            paddingHorizontal: 14,
            height: 48,
            gap: 10,
          }}
        >
          <Feather name="search" size={18} color={colors.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search formats (PDF, DOCX, GIF, SVG, FLAC, RAR)..."
            placeholderTextColor={colors.muted}
            style={{ flex: 1, color: colors.text, fontSize: 14 }}
          />
          {query ? (
            <TouchableOpacity onPress={() => setQuery("")}>
              <Feather name="x" size={16} color={colors.muted} />
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Hero Upload Banner */}
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={() => {
            setPresetShortcut(null, null);
            router.push("/(tabs)/convert");
          }}
        >
          <LinearGradient
            colors={["#6C63FF", "#4F46E5", "#00C2A8"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{
              borderRadius: 24,
              padding: 22,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <View style={{ flex: 1, gap: 6, paddingRight: 12 }}>
              <Text style={{ color: "#E0E7FF", fontSize: 12, fontWeight: "700", letterSpacing: 0.8 }}>
                {engineMode === "local" ? "24/7 OFFLINE CONVERTER" : "UNIVERSAL CONVERTER"}
              </Text>
              <Text style={{ color: "#FFFFFF", fontSize: 22, fontWeight: "800", lineHeight: 28 }}>
                Pick any file.{"\n"}Convert on device.
              </Text>
              <Text style={{ color: "#E0E7FF", fontSize: 13 }}>
                PDF, DOCX, EPUB, Video, GIF, Audio, SVG, Images &amp; Archives — 100% offline.
              </Text>
              <View
                style={{
                  alignSelf: "flex-start",
                  marginTop: 10,
                  backgroundColor: "rgba(255,255,255,0.22)",
                  paddingHorizontal: 14,
                  paddingVertical: 8,
                  borderRadius: 12,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <Feather name="upload-cloud" size={16} color="#FFFFFF" />
                <Text style={{ color: "#FFFFFF", fontWeight: "700", fontSize: 13 }}>Pick File</Text>
              </View>
            </View>
            <View
              style={{
                width: 64,
                height: 64,
                borderRadius: 20,
                backgroundColor: "rgba(255,255,255,0.18)",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Feather name="plus" size={32} color="#FFFFFF" />
            </View>
          </LinearGradient>
        </TouchableOpacity>

        {/* Favorites */}
        {favorites.length > 0 ? (
          <View style={{ gap: 10 }}>
            <Text style={{ fontSize: 16, fontWeight: "700", color: colors.text }}>Favourites</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
              {favorites.map((fav) => (
                <TouchableOpacity
                  key={fav.favorite_key}
                  onPress={() =>
                    fav.source_format && fav.target_format
                      ? handleShortcutPress(fav.source_format, fav.target_format)
                      : router.push("/(tabs)/tools")
                  }
                  style={{
                    backgroundColor: colors.card,
                    borderWidth: 1,
                    borderColor: colors.border,
                    borderRadius: 14,
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <Feather name="star" size={14} color="#F59E0B" />
                  <Text style={{ color: colors.text, fontWeight: "600", fontSize: 13 }}>{fav.label}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        ) : null}

        {/* Categories Grid */}
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={{ fontSize: 16, fontWeight: "700", color: colors.text }}>Categories</Text>
            <TouchableOpacity onPress={() => router.push("/(tabs)/tools")}>
              <Text style={{ fontSize: 13, fontWeight: "600", color: colors.primary }}>All Tools →</Text>
            </TouchableOpacity>
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 }}>
            {categories.map((cat) => (
              <TouchableOpacity
                key={cat.id}
                onPress={() =>
                  cat.id === "other" || cat.id === "archive"
                    ? router.push("/(tabs)/tools")
                    : router.push("/(tabs)/convert")
                }
                style={{
                  width: "48.2%",
                  backgroundColor: colors.card,
                  borderRadius: 18,
                  borderWidth: 1,
                  borderColor: colors.border,
                  padding: 15,
                  gap: 10,
                }}
              >
                <View
                  style={{
                    width: 42,
                    height: 42,
                    borderRadius: 13,
                    backgroundColor: `${cat.color}1C`,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Feather name={(cat.icon as keyof typeof Feather.glyphMap) || "file"} size={20} color={cat.color} />
                </View>
                <View style={{ gap: 2 }}>
                  <Text style={{ fontSize: 15, fontWeight: "700", color: colors.text }}>{cat.title}</Text>
                  <Text style={{ fontSize: 11, color: colors.muted }} numberOfLines={1}>
                    {cat.subtitle}
                  </Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Popular Conversions */}
        <View style={{ gap: 12 }}>
          <Text style={{ fontSize: 16, fontWeight: "700", color: colors.text }}>
            {query ? "Matching Conversions" : "Popular Conversions"}
          </Text>
          {popular.length === 0 ? (
            <View
              style={{
                backgroundColor: colors.card,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: colors.border,
                padding: 16,
                alignItems: "center",
                gap: 6,
              }}
            >
              <Text style={{ color: colors.muted, fontSize: 13 }}>No popular shortcut matches &quot;{query.trim()}&quot;.</Text>
              <TouchableOpacity onPress={() => setQuery("")}>
                <Text style={{ color: colors.primary, fontWeight: "700", fontSize: 12 }}>Clear search</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
              {popular.map((item) => {
                const fav = isFavorite(item.id);
                const color = getCategoryColor(item.category);
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => handleShortcutPress(item.source, item.target)}
                    style={({ pressed }) => ({
                      backgroundColor: colors.card,
                      borderRadius: 14,
                      borderWidth: 1,
                      borderColor: pressed ? colors.primary : colors.border,
                      paddingVertical: 10,
                      paddingHorizontal: 12,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                      opacity: pressed ? 0.85 : 1,
                    })}
                  >
                    <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
                    <Text style={{ color: colors.text, fontWeight: "600", fontSize: 13 }}>
                      {item.source.toUpperCase()} → {item.target.toUpperCase()}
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
                      <Feather name="star" size={14} color={fav ? "#F59E0B" : colors.muted} />
                    </TouchableOpacity>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>

        {/* Recent Conversions */}
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={{ fontSize: 16, fontWeight: "700", color: colors.text }}>Recent Conversions</Text>
            {history.length > 0 ? (
              <TouchableOpacity onPress={() => router.push("/(tabs)/history")}>
                <Text style={{ fontSize: 13, fontWeight: "600", color: colors.primary }}>See All</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {recentJobs.length === 0 ? (
            <View
              style={{
                backgroundColor: colors.card,
                borderRadius: 18,
                borderWidth: 1,
                borderColor: colors.border,
                padding: 22,
                alignItems: "center",
                gap: 8,
              }}
            >
              <Feather name="inbox" size={26} color={colors.muted} />
              <Text style={{ color: colors.text, fontWeight: "700", fontSize: 14 }}>No conversions yet</Text>
              <Text style={{ color: colors.muted, fontSize: 12, textAlign: "center", lineHeight: 17 }}>
                Pick a PDF, DOCX, video, audio, SVG, image, or archive to convert privately on device.
              </Text>
              <TouchableOpacity
                onPress={() => router.push("/(tabs)/convert")}
                style={{
                  marginTop: 4,
                  backgroundColor: `${colors.primary}1A`,
                  paddingHorizontal: 14,
                  paddingVertical: 8,
                  borderRadius: 10,
                }}
              >
                <Text style={{ color: colors.primary, fontWeight: "700", fontSize: 12 }}>Start Converting</Text>
              </TouchableOpacity>
            </View>
          ) : (
            recentJobs.map((job) => (
              <TouchableOpacity
                key={job.id}
                onPress={() => {
                  setActiveJob(job);
                  router.push(job.status === "completed" ? "/result" : "/progress");
                }}
                style={{
                  backgroundColor: colors.card,
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: colors.border,
                  padding: 14,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                }}
              >
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={{ color: colors.text, fontWeight: "600", fontSize: 14 }} numberOfLines={1}>
                    {job.output_filename || job.source_filename}
                  </Text>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <FormatBadge format={job.source_format} size="sm" />
                    <Feather name="arrow-right" size={12} color={colors.muted} />
                    <FormatBadge format={job.target_format} size="sm" category="image" />
                    <Text style={{ fontSize: 11, color: colors.muted }}>
                      {formatBytes(job.output_size_bytes)} • {formatRelativeDate(job.created_at)}
                    </Text>
                  </View>
                </View>
                <Feather
                  name={job.status === "completed" ? "check-circle" : job.status === "failed" ? "alert-circle" : "loader"}
                  size={20}
                  color={job.status === "completed" ? colors.secondary : job.status === "failed" ? colors.danger : colors.primary}
                />
              </TouchableOpacity>
            ))
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
