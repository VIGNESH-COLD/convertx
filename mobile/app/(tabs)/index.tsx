import * as Sharing from "expo-sharing";
import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  Keyboard,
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

const CATEGORY_FILTERS = [
  { id: "all", label: "All" },
  { id: "document", label: "Documents" },
  { id: "image", label: "Images" },
  { id: "video", label: "Video" },
  { id: "audio", label: "Audio" },
  { id: "archive", label: "Archives" },
  { id: "other", label: "Data" },
] as const;

type CategoryFilterId = (typeof CATEGORY_FILTERS)[number]["id"];

export default function HomeScreen() {
  const router = useRouter();
  const { colors, isDark, toggleTheme } = useTheme();
  const {
    capabilities,
    history,
    refreshCapabilities,
    refreshHistory,
    setPresetShortcut,
    setActiveJob,
  } = useConversion();

  const [query, setQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilterId>("all");
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([refreshCapabilities(), refreshHistory()]);
    setRefreshing(false);
  };

  const allConversions = useMemo(() => {
    const items: Array<{
      key: string;
      source: string;
      target: string;
      label: string;
      category: string;
    }> = [];
    for (const [source, targets] of Object.entries(capabilities.matrix)) {
      const category = capabilities.formats[source]?.category || "other";
      for (const target of targets) {
        items.push({
          key: `${source}->${target}`,
          source,
          target,
          label: `${source.toUpperCase()} → ${target.toUpperCase()}`,
          category,
        });
      }
    }
    return items;
  }, [capabilities.matrix, capabilities.formats]);

  const filteredConversions = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allConversions.filter((item) => {
      if (selectedCategory !== "all" && item.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        item.source.toLowerCase().includes(q) ||
        item.target.toLowerCase().includes(q) ||
        `${item.source} to ${item.target}`.includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [allConversions, query, selectedCategory]);

  const latestJob = history[0] || null;

  const handleShortcutPress = (source: string, target: string) => {
    Keyboard.dismiss();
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

        {/* All Conversions with Category Chips */}
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 6 }}>
          <Text style={{ fontFamily: FONT.extrabold, fontSize: 15, color: colors.text }}>
            All conversions
          </Text>
          <Text style={{ fontFamily: FONT.regular, fontSize: 12.5, color: colors.mute }}>
            {filteredConversions.length} pairs
          </Text>
        </View>

        <ScrollView
          horizontal
          keyboardShouldPersistTaps="handled"
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingVertical: 2 }}
        >
          {CATEGORY_FILTERS.map((cat) => (
            <Chip
              key={cat.id}
              label={cat.label}
              compact
              active={selectedCategory === cat.id}
              onPress={() => setSelectedCategory(cat.id)}
              style={{ paddingHorizontal: 14, minWidth: 52 }}
            />
          ))}
        </ScrollView>

        {filteredConversions.length === 0 ? (
          <Card>
            <Text style={{ fontFamily: FONT.regular, fontSize: 12.5, color: colors.mute }}>
              No conversion matches "{query.trim()}".
            </Text>
          </Card>
        ) : (
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: SPACE.gridGap }}>
            {filteredConversions.map((item) => (
              <GridTile
                key={item.key}
                title={item.label}
                centered
                style={{ width: "48.8%" }}
                onPress={() => handleShortcutPress(item.source, item.target)}
              />
            ))}
          </View>
        )}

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
