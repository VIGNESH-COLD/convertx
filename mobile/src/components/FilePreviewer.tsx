import { Feather } from "@expo/vector-icons";
import * as FileSystem from "expo-file-system";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Image, Platform, ScrollView, Text, View } from "react-native";
import { SvgXml } from "react-native-svg";

import { useTheme } from "@/context/ThemeContext";
import { resolveAbsoluteUrl } from "@/services/api";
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
  const [url, setUrl] = useState<string | null>(localUri || null);
  const [textSnippet, setTextSnippet] = useState<string | null>(null);
  const [svgXml, setSvgXml] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    const candidate = localUri || previewPath || "";
    if (!candidate) return;

    const isLocalFile = candidate.startsWith("file://") || candidate.startsWith("content://") || candidate.startsWith("blob:");

    (async () => {
      const targetUrl = isLocalFile ? candidate : await resolveAbsoluteUrl(candidate);
      if (!active) return;
      setUrl(targetUrl);

      if (fmt === "svg") {
        setLoading(true);
        try {
          const content =
            Platform.OS !== "web" && targetUrl.startsWith("file://")
              ? await FileSystem.readAsStringAsync(targetUrl, { encoding: FileSystem.EncodingType.UTF8 })
              : await (await fetch(targetUrl)).text();
          if (active) setSvgXml(content);
        } catch {
          // ignore
        } finally {
          if (active) setLoading(false);
        }
        return;
      }

      if (isPreviewableText(fmt)) {
        setLoading(true);
        try {
          const content =
            Platform.OS !== "web" && targetUrl.startsWith("file://")
              ? await FileSystem.readAsStringAsync(targetUrl, { encoding: FileSystem.EncodingType.UTF8 })
              : await (await fetch(targetUrl)).text();
          if (active) setTextSnippet(content.slice(0, 1400));
        } catch {
          // ignore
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
      <View
        style={{
          height,
          borderRadius: 16,
          backgroundColor: "#FFFFFF",
          borderWidth: 1,
          borderColor: colors.border,
          alignItems: "center",
          justifyContent: "center",
          padding: 16,
        }}
      >
        {loading || !svgXml ? (
          <ActivityIndicator color={colors.primary} />
        ) : (
          <SvgXml xml={svgXml} width="85%" height="85%" />
        )}
      </View>
    );
  }

  if (isPreviewableImage(fmt) && url) {
    return (
      <View
        style={{
          height,
          borderRadius: 16,
          overflow: "hidden",
          backgroundColor: colors.elevated,
          borderWidth: 1,
          borderColor: colors.border,
        }}
      >
        <Image source={{ uri: url }} style={{ width: "100%", height: "100%" }} resizeMode="contain" />
      </View>
    );
  }

  if (isPreviewableText(fmt) && (loading || textSnippet !== null)) {
    return (
      <View
        style={{
          maxHeight: height,
          borderRadius: 16,
          backgroundColor: colors.elevated,
          borderWidth: 1,
          borderColor: colors.border,
          padding: 12,
        }}
      >
        {loading ? (
          <ActivityIndicator color={colors.primary} />
        ) : (
          <ScrollView nestedScrollEnabled>
            <Text style={{ fontFamily: "monospace", fontSize: 12, color: colors.text, lineHeight: 18 }}>
              {textSnippet || "(Empty file)"}
            </Text>
          </ScrollView>
        )}
      </View>
    );
  }

  return (
    <View
      style={{
        height: 110,
        borderRadius: 16,
        backgroundColor: colors.elevated,
        borderWidth: 1,
        borderColor: colors.border,
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        paddingHorizontal: 16,
      }}
    >
      <Feather name="file" size={28} color={colors.primary} />
      <Text style={{ color: colors.muted, fontSize: 12, textAlign: "center" }}>
        Tap Share or Open to view this {fmt.toUpperCase()} file
      </Text>
    </View>
  );
}
