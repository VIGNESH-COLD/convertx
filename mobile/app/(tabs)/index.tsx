import * as Sharing from "expo-sharing";
import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  Linking,
  Platform,
  RefreshControl,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ConvertXLogo } from "@/components/Brand";
import { AppButton, AppInput, Card, Chip, GridTile } from "@/components/UI";
import { useConversion } from "@/context/ConversionContext";
import { useTheme } from "@/context/ThemeContext";
import { resolveAbsoluteUrl } from "@/services/api";
import { FONT, RADIUS, SPACE } from "@/theme/design";
import { formatBytes, formatRelativeDate } from "@/utils/format";

const DEFAULT_FAVS = [
  { favorite_key: "pdf-docx", label: "PDF to Word", category: "document", source_format: "pdf", target_format: "docx" },
  { favorite_key: "docx-pdf", label: "Word to PDF", category: "document", source_format: "docx", target_format: "pdf" },
  { favorite_key: "heic-jpg", label: "HEIC to JPG", category: "image", source_format: "heic", target_format: "jpg" },
  { favorite_key: "mp4-mp3", label: "Video to MP3", category: "video", source_format: "mp4", target_format: "mp3" },
];

export default function HomeScreen() {
  const router = useRouter();
  const { colors, isDark, toggleTheme } = useTheme();
  const {
    capabilities,
    history,
    favorites,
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

  const favTiles = useMemo(() => {
    if (favorites.length >= 4) return favorites.slice(0, 4);
    const seen = new Set(favorites.map((f) => f.favorite_key));
    return [...favorites, ...DEFAULT_FAVS.filter((d) => !seen.has(d.favorite_key))].slice(0, 4);
  }, [favorites]);

  const matchingShortcuts = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const pool = [...DEFAULT_FAVS.map((d) => ({ id: d.favorite_key, source: d.source_format, target: d.target_format, label: d.label, category: d.category })), ...capabilities.popular];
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

  const latestJob = history[0] || null;

  const handleShortcutPress = (source: string, target: string) => {
    setPresetShortcut(source, target);
    router.push("/(tabs)/convert");
  };

  const handleShareLatest = async () => {
    if (!latestJob?.download_url) return;
    if (latestJob.download_url.startsWith("file://") && Platform.OS !== "web") {
      const ok = await Sharing.isAvailableAsync();
      if (ok) {
        await Sharing.shareAsync(latestJob.download_url);
        return;
      }
    }
    const abs = await resolveAbsoluteUrl(latestJob.download_url);
    await Linking.openURL(abs);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={["top"]}>
      <ScrollView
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
        {/* Header Row: <h1>ConvertX</h1> + theme flip chip */}
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <ConvertXLogo />
          <Chip
            label={isDark ? "Light mode" : "Dark mode"}
            onPress={toggleTheme}
          />
        </View>

        {/* Hero Soft Card */}
        <View
          style={{
            backgroundColor: colors.soft,
            borderRadius: RADIUS.hero,
            padding: 22,
            gap: 10,
          }}
        >
          <Text style={{ fontFamily: FONT.semibold, fontSize: 20, lineHeight: 26, color: colors.text }}>
            What do you want to convert?
          </Text>
          <Text style={{ fontFamily: FONT.regular, fontSize: 12.5, lineHeight: 17, color: colors.mute }}>
            Pick one or more files. We show only the formats that work.
          </Text>
          <AppButton
            label="Choose files"
            onPress={() => {
              setPresetShortcut(null, null);
              router.push("/(tabs)/convert");
            }}
          />
        </View>

        {/* Search Conversions */}
        <AppInput
          value={query}
          onChangeText={setQuery}
          onClear={() => setQuery("")}
          placeholder="Search, e.g. PDF to Word"
          accessibilityLabel="Search conversions"
        />

        {query.trim().length > 0 ? (
          matchingShortcuts.length === 0 ? (
            <Card>
              <Text style={{ fontFamily: FONT.regular, fontSize: 12.5, color: colors.mute }}>
                No conversion matches "{query.trim()}".
              </Text>
            </Card>
          ) : (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE.gridGap }}>
              {matchingShortcuts.slice(0, 6).map((item) => (
                <GridTile
                  key={`${item.source}-${item.target}`}
                  title={item.label}
                  style={{ width: "48.8%" }}
                  centered
                  onPress={() => handleShortcutPress(item.source, item.target)}
                />
              ))}
            </View>
          )
        ) : null}

        {/* Favourites 2x2 Grid */}
        <Text style={{ fontFamily: FONT.extrabold, fontSize: 15, color: colors.text, marginTop: 6 }}>
          Favourites
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: SPACE.gridGap }}>
          {favTiles.map((fav) => (
            <GridTile
              key={fav.favorite_key}
              title={fav.label}
              centered
              style={{ width: "48.8%" }}
              onPress={() =>
                fav.source_format && fav.target_format
                  ? handleShortcutPress(fav.source_format, fav.target_format)
                  : router.push("/(tabs)/tools")
              }
            />
          ))}
        </View>

        {/* Recent Card */}
        <Text style={{ fontFamily: FONT.extrabold, fontSize: 15, color: colors.text, marginTop: 6 }}>
          Recent
        </Text>
        {latestJob ? (
          <Card>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <TouchableOpacity
                style={{ flex: 1 }}
                onPress={() => {
                  setActiveJob(latestJob);
                  router.push(latestJob.status === "completed" ? "/result" : "/progress");
                }}
              >
                <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.text }} numberOfLines={1}>
                  {latestJob.output_filename || latestJob.source_filename}
                </Text>
                <Text style={{ fontFamily: FONT.regular, fontSize: 12.5, color: colors.mute }} numberOfLines={1}>
                  {`From ${latestJob.source_format.toUpperCase()}, ${formatBytes(latestJob.output_size_bytes)}, ${formatRelativeDate(latestJob.created_at).toLowerCase()}`}
                </Text>
              </TouchableOpacity>
              {latestJob.status === "completed" && latestJob.download_url ? (
                <TouchableOpacity onPress={handleShareLatest} style={{ minHeight: 44, justifyContent: "center" }}>
                  <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.acc }}>
                    Share
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </Card>
        ) : (
          <Card>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.text }}>
                  No recent files
                </Text>
                <Text style={{ fontFamily: FONT.regular, fontSize: 12.5, color: colors.mute }}>
                  Converted files will appear here
                </Text>
              </View>
              <TouchableOpacity onPress={() => router.push("/(tabs)/convert")} style={{ minHeight: 44, justifyContent: "center" }}>
                <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.acc }}>
                  Convert
                </Text>
              </TouchableOpacity>
            </View>
          </Card>
        )}

        {/* Footer note */}
        <Text style={{ fontFamily: FONT.regular, fontSize: 12.5, color: colors.mute, textAlign: "center", marginTop: 4 }}>
          Files stay on your phone
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}
