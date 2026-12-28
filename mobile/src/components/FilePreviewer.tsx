import { Feather } from "@expo/vector-icons";
import * as FileSystem from "expo-file-system";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Image, Platform, ScrollView, Text, View } from "react-native";
import { SvgXml } from "react-native-svg";

import { Card } from "@/components/UI";
import { useTheme } from "@/context/ThemeContext";
import { FONT, RADIUS } from "@/theme/design";
import { isPreviewableImage, isPreviewableText } from "@/utils/format";

export function FilePreviewer({
  previewPath,
  format,
  localUri,
  height = 200,
}: {
  previewPath?: string | null;
  format: string;
  localUri?: string;
  height?: number;
}) {
  const { colors } = useTheme();
  const fmt = (format || "").toLowerCase();
  const [url, setUrl] = useState<string | null>(localUri || previewPath || null);
  const [textSnippet, setTextSnippet] = useState<string | null>(null);
  const [svgXml, setSvgXml] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [hasImageError, setHasImageError] = useState(false);

  useEffect(() => {
    let active = true;
    const candidate = localUri || previewPath || "";
    setTextSnippet(null);
    setSvgXml(null);
    setHasImageError(false);
    setLoading(false);
    setUrl(candidate || null);
    if (!candidate) return;

    (async () => {
      if (!active) return;

      if (fmt === "svg") {
        setLoading(true);
        try {
          const content =
            Platform.OS !== "web" && (candidate.startsWith("file://") || candidate.startsWith("content://"))
              ? await FileSystem.readAsStringAsync(candidate, { encoding: FileSystem.EncodingType.UTF8 })
              : await (await fetch(candidate)).text();
          if (active) setSvgXml(content);
        } catch {
          // ignore and fall back to placeholder card
        } finally {
          if (active) setLoading(false);
        }
        return;
      }

      if (isPreviewableText(fmt)) {
        setLoading(true);
        try {
          const content =
            Platform.OS !== "web" && (candidate.startsWith("file://") || candidate.startsWith("content://"))
              ? await FileSystem.readAsStringAsync(candidate, { encoding: FileSystem.EncodingType.UTF8 })
              : await (await fetch(candidate)).text();
          if (active) setTextSnippet(content.slice(0, 1400));
        } catch {
          // ignore and fall back to placeholder card
        } finally {
          if (active) setLoading(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [previewPath, fmt, localUri]);

  if (fmt === "svg" && (svgXml || loading)) {
    return (
      <Card padding={16}>
        <View style={{ height: height - 32, alignItems: "center", justifyContent: "center" }}>
          {loading || !svgXml ? (
            <ActivityIndicator color={colors.acc} />
          ) : (
            <SvgXml xml={svgXml} width="85%" height="85%" />
          )}
        </View>
      </Card>
    );
  }

  if (isPreviewableImage(fmt) && url && !hasImageError) {
    return (
      <Card padding={0} style={{ overflow: "hidden" }}>
        <View style={{ height, overflow: "hidden", borderRadius: RADIUS.card }}>
          <Image
            source={{ uri: url }}
            style={{ width: "100%", height: "100%" }}
            resizeMode="contain"
            onError={() => setHasImageError(true)}
          />
        </View>
      </Card>
    );
  }

  if (isPreviewableText(fmt) && (loading || textSnippet !== null)) {
    return (
      <Card padding={14}>
        <View style={{ maxHeight: height }}>
          {loading ? (
            <ActivityIndicator color={colors.acc} />
          ) : (
            <ScrollView nestedScrollEnabled>
              <Text style={{ fontFamily: "monospace", fontSize: 12, color: colors.text, lineHeight: 18 }}>
                {textSnippet || "(Empty file)"}
              </Text>
            </ScrollView>
          )}
        </View>
      </Card>
    );
  }

  return (
    <Card padding={20}>
      <View style={{ height: 84, alignItems: "center", justifyContent: "center", gap: 8 }}>
        <View
          style={{
            width: 44,
            height: 44,
            borderRadius: RADIUS.chip,
            backgroundColor: colors.soft,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Feather name="file" size={20} color={colors.acc} />
        </View>
        <Text style={{ fontFamily: FONT.regular, color: colors.mute, fontSize: 12.5, textAlign: "center" }}>
          Tap Share or Save to view this {fmt.toUpperCase()} file
        </Text>
      </View>
    </Card>
  );
}
