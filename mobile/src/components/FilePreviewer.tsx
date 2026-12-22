import { Feather } from "@expo/vector-icons";
import * as FileSystem from "expo-file-system";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Image, Platform, ScrollView, Text, View } from "react-native";
import { SvgXml } from "react-native-svg";

import { GlassCard } from "@/components/GlassUI";
import { resolveAbsoluteUrl } from "@/services/api";
import { GLASS } from "@/theme/glass";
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
      <GlassCard tier="elevated" radius={GLASS.radiusMd} padding={16}>
        <View style={{ height: height - 32, alignItems: "center", justifyContent: "center" }}>
          {loading || !svgXml ? (
            <ActivityIndicator color={GLASS.emerald} />
          ) : (
            <SvgXml xml={svgXml} width="85%" height="85%" />
          )}
        </View>
      </GlassCard>
    );
  }

  if (isPreviewableImage(fmt) && url) {
    return (
      <GlassCard tier="elevated" radius={GLASS.radiusMd}>
        <View style={{ height, overflow: "hidden", borderRadius: GLASS.radiusMd }}>
          <Image source={{ uri: url }} style={{ width: "100%", height: "100%" }} resizeMode="contain" />
        </View>
      </GlassCard>
    );
  }

  if (isPreviewableText(fmt) && (loading || textSnippet !== null)) {
    return (
      <GlassCard tier="elevated" radius={GLASS.radiusMd} padding={14}>
        <View style={{ maxHeight: height }}>
          {loading ? (
            <ActivityIndicator color={GLASS.emerald} />
          ) : (
            <ScrollView nestedScrollEnabled>
              <Text style={{ fontFamily: "monospace", fontSize: 12, color: GLASS.text, lineHeight: 18 }}>
                {textSnippet || "(Empty file)"}
              </Text>
            </ScrollView>
          )}
        </View>
      </GlassCard>
    );
  }

  return (
    <GlassCard tier="subtle" radius={GLASS.radiusMd} padding={20}>
      <View style={{ height: 84, alignItems: "center", justifyContent: "center", gap: 8 }}>
        <View
          style={{
            width: 44,
            height: 44,
            borderRadius: 14,
            backgroundColor: GLASS.emeraldMist,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Feather name="file" size={22} color={GLASS.emerald} />
        </View>
        <Text style={{ color: GLASS.textSecondary, fontSize: 12, textAlign: "center", fontWeight: "600" }}>
          Tap Share or Save to view this {fmt.toUpperCase()} file
        </Text>
      </View>
    </GlassCard>
  );
}
