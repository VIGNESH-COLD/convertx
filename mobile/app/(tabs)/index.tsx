import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

import { ConvertXLogo, FormatBadge } from "@/components/Brand";
import { GlassBackdrop } from "@/components/GlassBackdrop";
import { GlassButton, GlassCard, GlassInput, GlassPressableTile } from "@/components/GlassUI";
import { useConversion } from "@/context/ConversionContext";
import { GLASS, GLASS_SHADOW } from "@/theme/glass";
import { formatBytes, formatRelativeDate, getCategoryColor } from "@/utils/format";

const HOME_POPULAR = [
  { id: "pdf-docx", source: "pdf", target: "docx", label: "PDF → Word", category: "document" },
  { id: "docx-pdf", source: "docx", target: "pdf", label: "Word → PDF", category: "document" },
  { id: "jpg-png", source: "jpg", target: "png", label: "JPG → PNG", category: "image" },
  { id: "mp4-m4a", source: "mp4", target: "m4a", label: "MP4 → Audio", category: "video" },
  { id: "png-pdf", source: "png", target: "pdf", label: "PNG → PDF", category: "image" },
  { id: "mp4-gif", source: "mp4", target: "gif", label: "MP4 → GIF", category: "video" },
  { id: "svg-png", source: "svg", target: "png", label: "SVG → PNG", category: "image" },
  { id: "rar-zip", source: "rar", target: "zip", label: "RAR → ZIP", category: "archive" },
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

  // Subtle floating decoration inside hero glass panel
  const floatY = useSharedValue(0);
  useEffect(() => {
    floatY.value = withRepeat(
      withSequence(
        withTiming(-5, { duration: 2400, easing: Easing.inOut(Easing.sin) }),
        withTiming(5, { duration: 2400, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      false
    );
  }, []);

  const floatStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: floatY.value }],
  }));

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([refreshCapabilities(), refreshHistory()]);
    setRefreshing(false);
  };

  const categories = capabilities.categories;

  const popular = useMemo(() => {
    if (!query.trim()) return HOME_POPULAR;
    const q = query.trim().toLowerCase();
    return HOME_POPULAR.filter(
      (p) =>
        p.label.toLowerCase().includes(q) ||
        p.source.toLowerCase().includes(q) ||
        p.target.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
    );
  }, [query]);

  const recentJobs = history.slice(0, 4);

  const handleShortcutPress = (source: string, target: string) => {
    setPresetShortcut(source, target);
    router.push("/(tabs)/convert");
  };

  return (
    <GlassBackdrop>
      <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 112, gap: 22 }}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={GLASS.emerald} colors={[GLASS.emerald]} />
          }
          showsVerticalScrollIndicator={false}
        >
          {/* Header */}
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <ConvertXLogo size={38} />
            <View style={{ flexDirection: "row", alignItems: "center", gap: 9 }}>
              <TouchableOpacity
                onPress={() => router.push("/(tabs)/settings")}
                style={[
                  GLASS_SHADOW.soft,
                  {
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    paddingHorizontal: 11,
                    paddingVertical: 7,
                    borderRadius: GLASS.radiusPill,
                    backgroundColor: GLASS.surfaceCard,
                    borderWidth: 1,
                    borderColor: GLASS.borderStrong,
                  },
                ]}
              >
                <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: GLASS.emerald }} />
                <Text style={{ fontSize: 11, fontWeight: "700", color: GLASS.emeraldDeep }}>
                  {engineMode === "local" ? "On-Device" : "Cloud"}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => router.push("/(tabs)/settings")}
                style={[
                  GLASS_SHADOW.soft,
                  {
                    width: 38,
                    height: 38,
                    borderRadius: 19,
                    backgroundColor: "rgba(248, 215, 189, 0.55)",
                    borderWidth: 1,
                    borderColor: GLASS.borderStrong,
                    alignItems: "center",
                    justifyContent: "center",
                  },
                ]}
              >
                <Feather name="user" size={17} color={GLASS.orangeDeep} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Hero Liquid Glass Panel */}
          <GlassCard tier="hero" blur blurIntensity={30} radius={GLASS.radiusXl} padding={22}>
            <View style={{ gap: 16 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                <View style={{ flex: 1, gap: 6 }}>
                  <View
                    style={{
                      alignSelf: "flex-start",
                      paddingHorizontal: 10,
                      paddingVertical: 4,
                      borderRadius: GLASS.radiusPill,
                      backgroundColor: GLASS.emeraldMist,
                      borderWidth: 1,
                      borderColor: GLASS.emeraldBorder,
                    }}
                  >
                    <Text style={{ fontSize: 10, fontWeight: "800", letterSpacing: 0.7, color: GLASS.emeraldDeep }}>
                      LIQUID GLASS · 24/7 OFFLINE
                    </Text>
                  </View>
                  <Text style={{ fontSize: 27, fontWeight: "800", letterSpacing: -0.7, lineHeight: 32, color: GLASS.text }}>
                    Every format.{"\n"}One place.
                  </Text>
                  <Text style={{ fontSize: 14, color: GLASS.textSecondary, lineHeight: 20 }}>
                    Your files, converted effortlessly.
                  </Text>
                </View>

                {/* Subtle floating glass upload ornament */}
                <Animated.View style={floatStyle}>
                  <View
                    style={[
                      GLASS_SHADOW.emerald,
                      {
                        width: 68,
                        height: 68,
                        borderRadius: 24,
                        backgroundColor: "rgba(168, 213, 186, 0.42)",
                        borderWidth: 1.5,
                        borderColor: GLASS.borderStrong,
                        alignItems: "center",
                        justifyContent: "center",
                      },
                    ]}
                  >
                    <Feather name="upload-cloud" size={28} color={GLASS.emeraldDeep} />
                  </View>
                </Animated.View>
              </View>

              <View style={{ flexDirection: "row", gap: 10 }}>
                <GlassButton
                  label="Choose a file"
                  icon="plus-circle"
                  variant="primary"
                  style={{ flex: 1.25 }}
                  onPress={() => {
                    setPresetShortcut(null, null);
                    router.push("/(tabs)/convert");
                  }}
                />
                <GlassButton
                  label="Browse"
                  icon="folder"
                  variant="secondary"
                  style={{ flex: 0.85 }}
                  onPress={() => {
                    setPresetShortcut(null, null);
                    router.push("/(tabs)/convert");
                  }}
                />
              </View>
            </View>
          </GlassCard>

          {/* Glass Search Field */}
          <GlassInput
            icon="search"
            value={query}
            onChangeText={setQuery}
            onClear={() => setQuery("")}
            placeholder="Search formats (PDF, DOCX, JPG, GIF, FLAC)..."
          />

          {/* Favorites Row */}
          {favorites.length > 0 ? (
            <View style={{ gap: 10 }}>
              <Text style={{ fontSize: 16, fontWeight: "800", color: GLASS.text, letterSpacing: -0.2 }}>
                Favourites
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                {favorites.map((fav) => (
                  <GlassPressableTile
                    key={fav.favorite_key}
                    tier="elevated"
                    radius={GLASS.radiusPill}
                    padding={10}
                    onPress={() =>
                      fav.source_format && fav.target_format
                        ? handleShortcutPress(fav.source_format, fav.target_format)
                        : router.push("/(tabs)/tools")
                    }
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 4 }}>
                      <Feather name="star" size={13} color={GLASS.orange} />
                      <Text style={{ color: GLASS.text, fontWeight: "700", fontSize: 12 }}>{fav.label}</Text>
                    </View>
                  </GlassPressableTile>
                ))}
              </ScrollView>
            </View>
          ) : null}

          {/* 6 Glass Category Cards */}
          <View style={{ gap: 12 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ fontSize: 17, fontWeight: "800", color: GLASS.text, letterSpacing: -0.3 }}>
                Categories
              </Text>
              <TouchableOpacity onPress={() => router.push("/(tabs)/tools")}>
                <Text style={{ fontSize: 13, fontWeight: "700", color: GLASS.emerald }}>All Tools →</Text>
              </TouchableOpacity>
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 }}>
              {categories.map((cat, idx) => {
                const isPeachTone = idx % 2 === 1;
                const badgeBg = isPeachTone ? GLASS.peachMist : GLASS.emeraldMist;
                const iconColor = isPeachTone ? GLASS.orangeDeep : GLASS.emerald;
                return (
                  <GlassPressableTile
                    key={cat.id}
                    tier="card"
                    radius={GLASS.radiusLg}
                    padding={15}
                    style={{ width: "48.2%" }}
                    onPress={() =>
                      cat.id === "other" || cat.id === "archive"
                        ? router.push("/(tabs)/tools")
                        : router.push("/(tabs)/convert")
                    }
                  >
                    <View style={{ gap: 10 }}>
                      <View
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: 15,
                          backgroundColor: badgeBg,
                          borderWidth: 1,
                          borderColor: isPeachTone ? GLASS.peachBorder : GLASS.emeraldBorder,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Feather
                          name={(cat.icon as keyof typeof Feather.glyphMap) || "file"}
                          size={20}
                          color={iconColor}
                        />
                      </View>
                      <View style={{ gap: 2 }}>
                        <Text style={{ fontSize: 15, fontWeight: "800", color: GLASS.text }}>{cat.title}</Text>
                        <Text style={{ fontSize: 11, color: GLASS.textSecondary }} numberOfLines={1}>
                          {cat.subtitle}
                        </Text>
                      </View>
                    </View>
                  </GlassPressableTile>
                );
              })}
            </View>
          </View>

          {/* Popular Conversions */}
          <View style={{ gap: 12 }}>
            <Text style={{ fontSize: 17, fontWeight: "800", color: GLASS.text, letterSpacing: -0.3 }}>
              {query ? "Matching Conversions" : "Popular Conversions"}
            </Text>
            {popular.length === 0 ? (
              <GlassCard tier="subtle" radius={GLASS.radiusMd} padding={18}>
                <View style={{ alignItems: "center", gap: 6 }}>
                  <Text style={{ color: GLASS.textSecondary, fontSize: 13 }}>
                    No shortcut matches &quot;{query.trim()}&quot;.
                  </Text>
                  <TouchableOpacity onPress={() => setQuery("")}>
                    <Text style={{ color: GLASS.emerald, fontWeight: "700", fontSize: 12 }}>Clear search</Text>
                  </TouchableOpacity>
                </View>
              </GlassCard>
            ) : (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 9 }}>
                {popular.map((item) => {
                  const fav = isFavorite(item.id);
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => handleShortcutPress(item.source, item.target)}
                      style={({ pressed }) => [
                        GLASS_SHADOW.soft,
                        {
                          backgroundColor: pressed ? GLASS.surfaceElevated : GLASS.surfaceCard,
                          borderRadius: GLASS.radiusPill,
                          borderWidth: 1,
                          borderColor: pressed ? GLASS.emeraldBorder : GLASS.borderStrong,
                          paddingVertical: 9,
                          paddingHorizontal: 13,
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 7,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 12, fontWeight: "800", color: GLASS.text }}>
                        {item.source.toUpperCase()}
                      </Text>
                      <Feather name="arrow-right" size={12} color={GLASS.emerald} />
                      <Text style={{ fontSize: 12, fontWeight: "800", color: getCategoryColor(item.category) }}>
                        {item.target.toUpperCase()}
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
                        <Feather
                          name="star"
                          size={13}
                          color={fav ? GLASS.orange : GLASS.textMuted}
                        />
                      </TouchableOpacity>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>

          {/* Recent Conversions Glass Container */}
          <View style={{ gap: 12 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ fontSize: 17, fontWeight: "800", color: GLASS.text, letterSpacing: -0.3 }}>
                Recent Conversions
              </Text>
              {history.length > 0 ? (
                <TouchableOpacity onPress={() => router.push("/(tabs)/history")}>
                  <Text style={{ fontSize: 13, fontWeight: "700", color: GLASS.emerald }}>See All</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            <GlassCard tier="card" radius={GLASS.radiusLg} padding={recentJobs.length === 0 ? 22 : 6}>
              {recentJobs.length === 0 ? (
                <View style={{ alignItems: "center", gap: 8 }}>
                  <View
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: 16,
                      backgroundColor: GLASS.emeraldMist,
                      borderWidth: 1,
                      borderColor: GLASS.emeraldBorder,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Feather name="inbox" size={22} color={GLASS.emerald} />
                  </View>
                  <Text style={{ color: GLASS.text, fontWeight: "800", fontSize: 15 }}>No conversions yet</Text>
                  <Text style={{ color: GLASS.textSecondary, fontSize: 12, textAlign: "center", lineHeight: 18 }}>
                    Choose a PDF, image, video, audio, or archive to convert privately on device.
                  </Text>
                  <GlassButton
                    label="Choose a file"
                    icon="upload"
                    compact
                    onPress={() => router.push("/(tabs)/convert")}
                    style={{ marginTop: 4 }}
                  />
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
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 12,
                      paddingHorizontal: 14,
                      paddingVertical: 13,
                      borderBottomWidth: idx < recentJobs.length - 1 ? 1 : 0,
                      borderBottomColor: GLASS.warmOutline,
                    }}
                  >
                    <View
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 13,
                        backgroundColor: job.status === "failed" ? GLASS.dangerMist : GLASS.emeraldMist,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Feather
                        name={job.status === "failed" ? "alert-circle" : "file-text"}
                        size={18}
                        color={job.status === "failed" ? GLASS.danger : GLASS.emerald}
                      />
                    </View>
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text style={{ color: GLASS.text, fontWeight: "700", fontSize: 14 }} numberOfLines={1}>
                        {job.output_filename || job.source_filename}
                      </Text>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                        <FormatBadge format={job.source_format} size="sm" />
                        <Feather name="arrow-right" size={11} color={GLASS.emerald} />
                        <FormatBadge format={job.target_format} category="image" size="sm" />
                        <Text style={{ fontSize: 11, color: GLASS.textSecondary }} numberOfLines={1}>
                          {formatBytes(job.output_size_bytes)} · {formatRelativeDate(job.created_at)}
                        </Text>
                      </View>
                    </View>
                    <Feather
                      name={job.status === "completed" ? "check-circle" : job.status === "failed" ? "x-circle" : "more-horizontal"}
                      size={18}
                      color={job.status === "completed" ? GLASS.emerald : job.status === "failed" ? GLASS.danger : GLASS.textSecondary}
                    />
                  </TouchableOpacity>
                ))
              )}
            </GlassCard>
          </View>
        </ScrollView>
      </SafeAreaView>
    </GlassBackdrop>
  );
}
