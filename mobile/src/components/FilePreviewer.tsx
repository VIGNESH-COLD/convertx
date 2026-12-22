import { Feather } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Image, ScrollView, Text, View } from "react-native";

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
  const [url, setUrl] = useState<string | null>(localUri || null);
  const [textSnippet, setTextSnippet] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    if (localUri && isPreviewableImage(format)) {
      setUrl(localUri);
      return;
    }
    if (!previewPath) return;

    (async () => {
      const abs = await resolveAbsoluteUrl(previewPath);
      if (!active) return;
      setUrl(abs);
      if (isPreviewableText(format)) {
        setLoading(true);
        try {
          const res = await fetch(abs);
          const txt = await res.text();
          if (active) setTextSnippet(txt.slice(0, 1200));
        } catch {
          // ignore preview fetch failures
        } finally {
          if (active) setLoading(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [previewPath, format, localUri]);

  if (isPreviewableImage(format) && url) {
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

  if (isPreviewableText(format) && (loading || textSnippet !== null)) {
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
      }}
    >
      <Feather name="file" size={28} color={colors.primary} />
      <Text style={{ color: colors.muted, fontSize: 12 }}>
        Live preview not embedded for {format.toUpperCase()} — download or open externally
      </Text>
    </View>
  );
}
