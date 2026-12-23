import React, { useEffect } from "react";
import { Text, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedProps,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle } from "react-native-svg";

import { useTheme } from "@/context/ThemeContext";
import { FONT } from "@/theme/design";
import { getFormatBadgeLabel } from "@/utils/format";

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export function ConvertXLogo() {
  const { colors } = useTheme();
  return (
    <Text
      style={{
        fontFamily: FONT.extrabold,
        fontSize: 28,
        lineHeight: 34,
        color: colors.text,
      }}
    >
      ConvertX
    </Text>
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
