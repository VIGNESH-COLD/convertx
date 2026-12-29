import React, { useEffect } from "react";
import { Text, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedProps,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Path, Rect } from "react-native-svg";

import { useTheme } from "@/context/ThemeContext";
import { FONT } from "@/theme/design";
import { getFormatBadgeLabel } from "@/utils/format";

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export function ConvertXMark({ size = 36 }: { size?: number }) {
  const { colors } = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      <Rect width="40" height="40" rx="11" fill={colors.acc} />
      <Path
        d="M12.5 16.5H27.5M23.5 12.5L27.5 16.5L23.5 20.5"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth={2.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M27.5 23.5H12.5M16.5 19.5L12.5 23.5L16.5 27.5"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth={2.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function ConvertXLogo({ size = 36 }: { size?: number }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 11 }}>
      <ConvertXMark size={size} />
      <Text
        style={{
          fontFamily: FONT.extrabold,
          fontSize: 22,
          lineHeight: 28,
          letterSpacing: -0.3,
          color: colors.text,
        }}
      >
        ConvertX
      </Text>
    </View>
  );
}

export function FormatBadge({
  format,
  size = "md",
}: {
  format: string;
  category?: string;
  size?: "sm" | "md" | "lg";
}) {
  const { colors } = useTheme();
  const padH = size === "sm" ? 8 : size === "lg" ? 13 : 10;
  const padV = size === "sm" ? 3 : size === "lg" ? 6 : 4;
  const fontSize = size === "sm" ? 11 : size === "lg" ? 13 : 12;

  return (
    <View
      style={{
        backgroundColor: colors.soft,
        paddingHorizontal: padH,
        paddingVertical: padV,
        borderRadius: 8,
      }}
    >
      <Text
        style={{
          fontFamily: FONT.semibold,
          color: colors.acc,
          fontSize,
        }}
      >
        {getFormatBadgeLabel(format)}
      </Text>
    </View>
  );
}

export function ProgressRing({
  progress,
  size = 188,
  strokeWidth = 12,
  label,
}: {
  progress: number;
  size?: number;
  strokeWidth?: number;
  label?: string;
}) {
  const { colors } = useTheme();
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, progress));
  const animProgress = useSharedValue(clamped);

  useEffect(() => {
    animProgress.value = withTiming(clamped, {
      duration: 360,
      easing: Easing.out(Easing.cubic),
    });
  }, [clamped]);

  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: circumference - (animProgress.value / 100) * circumference,
  }));

  return (
    <View
      style={{
        width: size + 24,
        height: size + 24,
        borderRadius: (size + 24) / 2,
        backgroundColor: colors.card,
        borderWidth: 1,
        borderColor: colors.line,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
        <Svg width={size} height={size}>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={colors.soft}
            strokeWidth={strokeWidth}
            fill="none"
          />
          <AnimatedCircle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={colors.acc}
            strokeWidth={strokeWidth}
            fill="none"
            strokeDasharray={`${circumference} ${circumference}`}
            animatedProps={animatedProps}
            strokeLinecap="round"
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        </Svg>
        <View style={{ position: "absolute", alignItems: "center", paddingHorizontal: 14 }}>
          <Text
            style={{
              fontFamily: FONT.extrabold,
              fontSize: 38,
              color: colors.text,
            }}
          >
            {Math.round(clamped)}%
          </Text>
          {label ? (
            <Text
              style={{
                fontFamily: FONT.regular,
                fontSize: 12.5,
                color: colors.mute,
                marginTop: 2,
              }}
              numberOfLines={1}
            >
              {label}
            </Text>
          ) : null}
        </View>
      </View>
    </View>
  );
}
