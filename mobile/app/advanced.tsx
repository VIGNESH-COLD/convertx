import Slider from "@react-native-community/slider";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useState } from "react";
import { ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { GifOptionsCard } from "@/components/GifOptionsCard";
import { AppButton, Card, Chip } from "@/components/UI";
import { useConversion } from "@/context/ConversionContext";
import { useTheme } from "@/context/ThemeContext";
import { FONT, RADIUS, SPACE } from "@/theme/design";

type AdvKind = "Image" | "Video" | "Audio" | "GIF";

const KINDS: AdvKind[] = ["Image", "Video", "Audio", "GIF"];
const RESOLUTIONS = ["360p", "480p", "720p", "1080p", "4K"];
const ASPECT_RATIOS = ["16:9", "9:16", "4:3", "1:1", "21:9"];
const FPS_OPTIONS = ["24", "30", "60"];
const GIF_LIMITS = [
  { label: "5 s", value: "5" },
  { label: "10 s", value: "10" },
  { label: "15 s", value: "15" },
  { label: "60 s", value: "60" },
];
const AUDIO_BITRATES = ["128k", "192k", "320k"];
const SAMPLE_RATES = [
  { label: "44.1 kHz", value: "44100" },
  { label: "48 kHz", value: "48000" },
];
const CHANNELS = [
  { label: "Mono", value: "1" },
  { label: "Stereo", value: "2" },
];

export default function AdvancedScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ kind?: string }>();
  const { colors } = useTheme();
  const { advancedSettings, setAdvancedSettings, selectedFiles } = useConversion();

  const initialKind: AdvKind =
    params.kind === "Image" || params.kind === "Audio" || params.kind === "Video" || params.kind === "GIF"
      ? params.kind
      : "Video";

  const [kind, setKind] = useState<AdvKind>(initialKind);

  // Local draft applied on "Apply settings"
  const [quality, setQuality] = useState(advancedSettings.quality);
  const [width, setWidth] = useState(advancedSettings.width);
  const [height, setHeight] = useState(advancedSettings.height);
  const [resolution, setResolution] = useState(advancedSettings.resolution);
  const [aspectRatio, setAspectRatio] = useState(advancedSettings.aspectRatio);
  const [fps, setFps] = useState(advancedSettings.fps);
  const [gifDuration, setGifDuration] = useState(advancedSettings.gifDuration);
  const [gifTrimStart, setGifTrimStart] = useState(advancedSettings.gifTrimStart);
  const [gifTrimEnd, setGifTrimEnd] = useState(advancedSettings.gifTrimEnd);
  const [gifWidth, setGifWidth] = useState(advancedSettings.gifWidth);
  const [gifLoopCount, setGifLoopCount] = useState(advancedSettings.gifLoopCount);
  const [videoBitrateKbps, setVideoBitrateKbps] = useState(advancedSettings.videoBitrateKbps);
  const [audioBitrate, setAudioBitrate] = useState(advancedSettings.audioBitrate);
  const [sampleRate, setSampleRate] = useState(advancedSettings.sampleRate);
  const [channels, setChannels] = useState(advancedSettings.channels);

  const previewVideoUri =
    selectedFiles[0]?.category === "video"
      ? selectedFiles[0].localUri || selectedFiles[0].preview_url
      : null;

  const handleApply = () => {
    setAdvancedSettings({
      quality: Math.round(quality),
      width,
      height,
      resolution,
      aspectRatio,
      fps,
      gifDuration,
      gifTrimStart,
      gifTrimEnd,
      gifWidth,
      gifLoopCount,
      videoBitrateKbps,
      audioBitrate,
      sampleRate,
      channels,
    });
    router.back();
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={["top", "bottom"]}>
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          paddingTop: SPACE.pageTop,
          paddingHorizontal: SPACE.pageX,
          paddingBottom: SPACE.pageBottom,
          gap: SPACE.gap,
        }}
        showsVerticalScrollIndicator={false}
      >
        {/* Header Row: ← Advanced */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Chip label="←" onPress={() => router.back()} style={{ minWidth: 44 }} />
          <Text style={{ fontFamily: FONT.extrabold, fontSize: 28, lineHeight: 34, color: colors.text }}>
            Advanced
          </Text>
        </View>

        {/* Kind Segmented Control: Image | Video | Audio */}
        <View style={{ flexDirection: "row", gap: SPACE.segGap }}>
          {KINDS.map((k) => (
            <Chip
              key={k}
              label={k}
              active={kind === k}
              onPress={() => setKind(k)}
              style={{ flex: 1 }}
            />
          ))}
        </View>

        {kind === "Image" ? (
          <>
            <Card>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.text }}>Quality</Text>
                <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.text }}>
                  {Math.round(quality)}
                </Text>
              </View>
              <Slider
                style={{ width: "100%", height: 44 }}
                minimumValue={15}
                maximumValue={100}
                step={1}
                value={quality}
                onValueChange={setQuality}
                minimumTrackTintColor={colors.acc}
                maximumTrackTintColor={colors.line}
                thumbTintColor={colors.acc}
              />
            </Card>

            <Text style={{ fontFamily: FONT.extrabold, fontSize: 15, color: colors.text, marginTop: 6 }}>
              Size in pixels
            </Text>
            <View style={{ flexDirection: "row", gap: SPACE.gridGap }}>
              <View
                style={{
                  flex: 1,
                  backgroundColor: colors.card,
                  borderWidth: 1,
                  borderColor: colors.line,
                  borderRadius: RADIUS.tile,
                  paddingVertical: 11,
                  paddingHorizontal: 14,
                }}
              >
                <Text style={{ fontFamily: FONT.regular, fontSize: 12.5, color: colors.mute }}>Width</Text>
                <TextInput
                  value={width}
                  onChangeText={setWidth}
                  placeholder="Original"
                  placeholderTextColor={colors.mute}
                  keyboardType="numeric"
                  style={{
                    fontFamily: FONT.regular,
                    fontSize: 14,
                    color: colors.text,
                    height: 32,
                    padding: 0,
                  }}
                />
              </View>
              <View
                style={{
                  flex: 1,
                  backgroundColor: colors.card,
                  borderWidth: 1,
                  borderColor: colors.line,
                  borderRadius: RADIUS.tile,
                  paddingVertical: 11,
                  paddingHorizontal: 14,
                }}
              >
                <Text style={{ fontFamily: FONT.regular, fontSize: 12.5, color: colors.mute }}>Height</Text>
                <TextInput
                  value={height}
                  onChangeText={setHeight}
                  placeholder="Original"
                  placeholderTextColor={colors.mute}
                  keyboardType="numeric"
                  style={{
                    fontFamily: FONT.regular,
                    fontSize: 14,
                    color: colors.text,
                    height: 32,
                    padding: 0,
                  }}
                />
              </View>
            </View>
          </>
        ) : null}

        {kind === "Video" ? (
          <>
            <Text style={{ fontFamily: FONT.extrabold, fontSize: 15, color: colors.text, marginTop: 6 }}>
              Resolution
            </Text>
            <View style={{ flexDirection: "row", gap: SPACE.segGap }}>
              {RESOLUTIONS.map((r) => (
                <Chip
                  key={r}
                  label={r}
                  compact
                  active={resolution === r}
                  onPress={() => setResolution(r)}
                  style={{ flex: 1 }}
                />
              ))}
            </View>

            <Text style={{ fontFamily: FONT.extrabold, fontSize: 15, color: colors.text, marginTop: 6 }}>
              Aspect ratio
            </Text>
            <View style={{ flexDirection: "row", gap: SPACE.segGap }}>
              {ASPECT_RATIOS.map((ar) => (
                <Chip
                  key={ar}
                  label={ar}
                  compact
                  active={aspectRatio === ar}
                  onPress={() => setAspectRatio(ar)}
                  style={{ flex: 1 }}
                />
              ))}
            </View>

            <Text style={{ fontFamily: FONT.extrabold, fontSize: 15, color: colors.text, marginTop: 6 }}>
              Frames per second
            </Text>
            <View style={{ flexDirection: "row", gap: SPACE.segGap }}>
              {FPS_OPTIONS.map((f) => (
                <Chip
                  key={f}
                  label={f}
                  compact
                  active={fps === f}
                  onPress={() => setFps(f)}
                  style={{ flex: 1 }}
                />
              ))}
            </View>

            <Text style={{ fontFamily: FONT.extrabold, fontSize: 15, color: colors.text, marginTop: 6 }}>
              GIF length limit
            </Text>
            <View style={{ flexDirection: "row", gap: SPACE.segGap }}>
              {GIF_LIMITS.map((g) => (
                <Chip
                  key={g.value}
                  label={g.label}
                  compact
                  active={gifDuration === g.value}
                  onPress={() => setGifDuration(g.value)}
                  style={{ flex: 1 }}
                />
              ))}
            </View>

            <Card>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: colors.text }}>
                  Video bitrate (kbps)
                </Text>
                <TextInput
                  value={videoBitrateKbps}
                  onChangeText={setVideoBitrateKbps}
                  placeholder="Auto"
                  placeholderTextColor={colors.mute}
                  keyboardType="numeric"
                  style={{
                    fontFamily: FONT.regular,
                    fontSize: 14,
                    color: colors.text,
                    width: 80,
                    height: 40,
                    textAlign: "right",
                    padding: 0,
                  }}
                />
              </View>
            </Card>
          </>
        ) : null}

        {kind === "Audio" ? (
          <>
            <Text style={{ fontFamily: FONT.extrabold, fontSize: 15, color: colors.text, marginTop: 6 }}>
              Bitrate
            </Text>
            <View style={{ flexDirection: "row", gap: SPACE.segGap }}>
              {AUDIO_BITRATES.map((b) => (
                <Chip
                  key={b}
                  label={b}
                  compact
                  active={audioBitrate === b}
                  onPress={() => setAudioBitrate(b)}
                  style={{ flex: 1 }}
                />
              ))}
            </View>

            <Text style={{ fontFamily: FONT.extrabold, fontSize: 15, color: colors.text, marginTop: 6 }}>
              Sample rate
            </Text>
            <View style={{ flexDirection: "row", gap: SPACE.segGap }}>
              {SAMPLE_RATES.map((sr) => (
                <Chip
                  key={sr.value}
                  label={sr.label}
                  compact
                  active={sampleRate === sr.value}
                  onPress={() => setSampleRate(sr.value)}
                  style={{ flex: 1 }}
                />
              ))}
            </View>

            <Text style={{ fontFamily: FONT.extrabold, fontSize: 15, color: colors.text, marginTop: 6 }}>
              Channels
            </Text>
            <View style={{ flexDirection: "row", gap: SPACE.segGap }}>
              {CHANNELS.map((ch) => (
                <Chip
                  key={ch.value}
                  label={ch.label}
                  compact
                  active={channels === ch.value}
                  onPress={() => setChannels(ch.value)}
                  style={{ flex: 1 }}
                />
              ))}
            </View>
          </>
        ) : null}

        {kind === "GIF" ? (
          <GifOptionsCard
            videoUri={previewVideoUri}
            trimStart={gifTrimStart}
            trimEnd={gifTrimEnd}
            width={gifWidth}
            loopCount={gifLoopCount}
            onChangeTrimStart={setGifTrimStart}
            onChangeTrimEnd={setGifTrimEnd}
            onChangeWidth={setGifWidth}
            onChangeLoopCount={setGifLoopCount}
          />
        ) : null}

        <View style={{ flex: 1, minHeight: 8 }} />

        <AppButton label="Apply settings" onPress={handleApply} />
      </ScrollView>
    </SafeAreaView>
  );
}
