import React, { useEffect } from "react";
import { Image, Text, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedProps,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Defs, LinearGradient, Stop } from "react-native-svg";

import { GLASS, GLASS_SHADOW } from "@/theme/glass";
import { getCategoryColor, getFormatBadgeLabel } from "@/utils/format";

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export function ConvertXLogo({ size = 38 }: { size?: number }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <View
        style={[
          GLASS_SHADOW.soft,
          {
            width: size,
            height: size,
            borderRadius: Math.round(size * 0.3),
            overflow: "hidden",
            borderWidth: 1,
            borderColor: GLASS.borderStrong,
            backgroundColor: GLASS.surfaceElevated,
          },
        ]}
      >
        <Image
          source={require("../../assets/logo.png")}
          style={{ width: size, height: size }}
          resizeMode="cover"
        />
      </View>
      <Text style={{ fontSize: 22, fontWeight: "800", letterSpacing: -0.6, color: GLASS.text }}>
        Convert<Text style={{ color: GLASS.emerald }}>X</Text>
      </Text>
    </View>
  );
}

export function FormatBadge({
  format,
  category = "document",
  size = "md",
}: {
  format: string;
  category?: string;
  size?: "sm" | "md" | "lg";
}) {
  const color = getCategoryColor(category);
  const padH = size === "sm" ? 8 : size === "lg" ? 13 : 10;
  const padV = size === "sm" ? 3 : size === "lg" ? 6 : 4;
  const fontSize = size === "sm" ? 10 : size === "lg" ? 13 : 11;

  return (
    <View
      style={{
        backgroundColor: `${color}18`,
        borderColor: `${color}38`,
        borderWidth: 1,
        paddingHorizontal: padH,
        paddingVertical: padV,
        borderRadius: 10,
      }}
    >
      <Text style={{ color, fontWeight: "800", fontSize, letterSpacing: 0.4 }}>
        {getFormatBadgeLabel(format)}
      </Text>
    </View>
  );
}

export function ProgressRing({
  progress,
  size = 196,
  strokeWidth = 14,
  label,
}: {
  progress: number;
  size?: number;
  strokeWidth?: number;
  label?: string;
}) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, progress));
  const animProgress = useSharedValue(clamped);

  useEffect(() => {
    animProgress.value = withTiming(clamped, {
      duration: 380,
      easing: Easing.out(Easing.cubic),
    });
  }, [clamped]);

  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: circumference - (animProgress.value / 100) * circumference,
  }));

  return (
    <View
      style={[
        GLASS_SHADOW.hero,
        {
          width: size + 24,
          height: size + 24,
          borderRadius: (size + 24) / 2,
          backgroundColor: GLASS.surfaceHero,
          borderWidth: 1,
          borderColor: GLASS.borderStrong,
          alignItems: "center",
          justifyContent: "center",
        },
      ]}
    >
      <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
        <Svg width={size} height={size}>
          <Defs>
            <LinearGradient id="emeraldRingGrad" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0%" stopColor={GLASS.emerald} />
              <Stop offset="65%" stopColor={GLASS.softGreen} />
              <Stop offset="100%" stopColor={GLASS.orange} />
            </LinearGradient>
          </Defs>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke="rgba(36, 37, 33, 0.08)"
            strokeWidth={strokeWidth}
            fill="none"
          />
          <AnimatedCircle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke="url(#emeraldRingGrad)"
            strokeWidth={strokeWidth}
            fill="none"
            strokeDasharray={`${circumference} ${circumference}`}
            animatedProps={animatedProps}
            strokeLinecap="round"
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        </Svg>
        <View style={{ position: "absolute", alignItems: "center", paddingHorizontal: 14 }}>
          <Text style={{ fontSize: 40, fontWeight: "800", color: GLASS.text, letterSpacing: -1 }}>
            {Math.round(clamped)}%
          </Text>
          {label ? (
            <Text style={{ fontSize: 12, fontWeight: "600", color: GLASS.textSecondary, marginTop: 2 }} numberOfLines={1}>
              {label}
            </Text>
          ) : null}
        </View>
      </View>
    </View>
  );
}
