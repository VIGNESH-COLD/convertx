import { AVPlaybackStatus, ResizeMode, Video } from "expo-av";
import React, { useRef, useState } from "react";
import { Text, TextInput, TouchableOpacity, View } from "react-native";

import { Card } from "@/components/UI";
import { useTheme } from "@/context/ThemeContext";
import { FONT, RADIUS } from "@/theme/design";
import { formatTimecode } from "@/utils/timecode";

interface GifOptionsCardProps {
  videoUri?: string | null;
  trimStart: string;
  trimEnd: string;
  width: string;
  loopCount: string;
  onChangeTrimStart: (val: string) => void;
  onChangeTrimEnd: (val: string) => void;
  onChangeWidth: (val: string) => void;
  onChangeLoopCount: (val: string) => void;
}

export function GifOptionsCard({
  videoUri,
  trimStart,
  trimEnd,
  width,
  loopCount,
  onChangeTrimStart,
  onChangeTrimEnd,
  onChangeWidth,
  onChangeLoopCount,
}: GifOptionsCardProps) {
  const { colors } = useTheme();
  const videoRef = useRef<Video | null>(null);
  const [positionMs, setPositionMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);

  const handleStatusUpdate = (status: AVPlaybackStatus) => {
    if (!status.isLoaded) return;
    setPositionMs(status.positionMillis || 0);
    if (status.durationMillis) {
      setDurationMs(status.durationMillis);
    }
  };

  const handleCopyPlayerTime = async (target: "start" | "end") => {
    let currentMs = positionMs;
    if (videoRef.current) {
      try {
        const status = await videoRef.current.getStatusAsync();
        if (status.isLoaded) {
          currentMs = status.positionMillis || 0;
        }
      } catch {
        // Fallback to last tracked position
      }
    }
    const formatted = formatTimecode(currentMs);
    if (target === "start") {
      onChangeTrimStart(formatted);
    } else {
      onChangeTrimEnd(formatted);
    }
  };

  return (
    <Card padding={16}>
      <View style={{ gap: 14 }}>
        <Text style={{ fontFamily: FONT.extrabold, fontSize: 15, color: colors.text }}>
          GIF Options
        </Text>

        {videoUri ? (
          <View style={{ gap: 6 }}>
            <View
              style={{
                borderRadius: RADIUS.tile,
                overflow: "hidden",
                backgroundColor: "#000000",
                borderWidth: 1,
                borderColor: colors.line,
              }}
            >
              <Video
                ref={videoRef}
                source={{ uri: videoUri }}
                style={{ width: "100%", height: 190 }}
                useNativeControls
                resizeMode={ResizeMode.CONTAIN}
                onPlaybackStatusUpdate={handleStatusUpdate}
              />
            </View>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ fontFamily: FONT.regular, fontSize: 12, color: colors.mute }}>
                {`Player time: ${formatTimecode(positionMs)}`}
              </Text>
              {durationMs > 0 ? (
                <Text style={{ fontFamily: FONT.regular, fontSize: 12, color: colors.mute }}>
                  {`Duration: ${formatTimecode(durationMs)}`}
                </Text>
              ) : null}
            </View>
          </View>
        ) : (
          <View
            style={{
              borderRadius: RADIUS.tile,
              borderWidth: 1,
              borderColor: colors.line,
              backgroundColor: colors.soft,
              padding: 12,
            }}
          >
            <Text style={{ fontFamily: FONT.regular, fontSize: 12.5, color: colors.mute }}>
              Select a video on the Convert tab to preview it and copy timestamps directly from the player.
            </Text>
          </View>
        )}

        {/* Trim start */}
        <View style={{ gap: 6 }}>
          <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.text }}>
            Trim start
          </Text>
          <TextInput
            value={trimStart}
            onChangeText={onChangeTrimStart}
            placeholder="00:00:00.00"
            placeholderTextColor={colors.mute}
            style={{
              fontFamily: FONT.regular,
              fontSize: 14,
              color: colors.text,
              backgroundColor: colors.bg,
              borderWidth: 1,
              borderColor: colors.line,
              borderRadius: RADIUS.tile,
              paddingHorizontal: 14,
              height: 44,
            }}
          />
          <Text style={{ fontFamily: FONT.regular, fontSize: 12, color: colors.mute }}>
            Sets where the clip starts, in hh:mm:ss.ms format.
          </Text>
          <TouchableOpacity
            onPress={() => handleCopyPlayerTime("start")}
            disabled={!videoUri}
            style={{
              height: 42,
              borderRadius: RADIUS.chip,
              backgroundColor: videoUri ? colors.acc : colors.line,
              alignItems: "center",
              justifyContent: "center",
              opacity: videoUri ? 1 : 0.6,
            }}
          >
            <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: "#FFFFFF" }}>
              Copy Player Time
            </Text>
          </TouchableOpacity>
        </View>

        {/* Trim end */}
        <View style={{ gap: 6 }}>
          <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.text }}>
            Trim end
          </Text>
          <TextInput
            value={trimEnd}
            onChangeText={onChangeTrimEnd}
            placeholder="00:00:00.00"
            placeholderTextColor={colors.mute}
            style={{
              fontFamily: FONT.regular,
              fontSize: 14,
              color: colors.text,
              backgroundColor: colors.bg,
              borderWidth: 1,
              borderColor: colors.line,
              borderRadius: RADIUS.tile,
              paddingHorizontal: 14,
              height: 44,
            }}
          />
          <Text style={{ fontFamily: FONT.regular, fontSize: 12, color: colors.mute }}>
            Sets where the clip ends, in hh:mm:ss.ms format. Leave at 00:00:00.00 to use the full clip (up to 60s).
          </Text>
          <TouchableOpacity
            onPress={() => handleCopyPlayerTime("end")}
            disabled={!videoUri}
            style={{
              height: 42,
              borderRadius: RADIUS.chip,
              backgroundColor: videoUri ? colors.acc : colors.line,
              alignItems: "center",
              justifyContent: "center",
              opacity: videoUri ? 1 : 0.6,
            }}
          >
            <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: "#FFFFFF" }}>
              Copy Player Time
            </Text>
          </TouchableOpacity>
        </View>

        {/* Width (px) */}
        <View style={{ gap: 6 }}>
          <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.text }}>
            Width (px)
          </Text>
          <TextInput
            value={width}
            onChangeText={onChangeWidth}
            placeholder="400"
            placeholderTextColor={colors.mute}
            keyboardType="numeric"
            style={{
              fontFamily: FONT.regular,
              fontSize: 14,
              color: colors.text,
              backgroundColor: colors.bg,
              borderWidth: 1,
              borderColor: colors.line,
              borderRadius: RADIUS.tile,
              paddingHorizontal: 14,
              height: 44,
            }}
          />
          <Text style={{ fontFamily: FONT.regular, fontSize: 12, color: colors.mute }}>
            Enter GIF width in pixels (0 - 10000). Leave empty or enter 0 to keep original width.
          </Text>
        </View>

        {/* Loop Count */}
        <View style={{ gap: 6 }}>
          <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.text }}>
            Loop Count
          </Text>
          <TextInput
            value={loopCount}
            onChangeText={onChangeLoopCount}
            placeholder="0"
            placeholderTextColor={colors.mute}
            keyboardType="numeric"
            style={{
              fontFamily: FONT.regular,
              fontSize: 14,
              color: colors.text,
              backgroundColor: colors.bg,
              borderWidth: 1,
              borderColor: colors.line,
              borderRadius: RADIUS.tile,
              paddingHorizontal: 14,
              height: 44,
            }}
          />
          <Text style={{ fontFamily: FONT.regular, fontSize: 12, color: colors.mute }}>
            How many times (0-10000) the animation repeats before stopping. Leave it empty or enter 0 to loop forever.
          </Text>
        </View>
      </View>
    </Card>
  );
}
