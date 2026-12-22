import { Feather } from "@expo/vector-icons";
import React from "react";
import { Text, View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { useTheme } from "@/context/ThemeContext";
import { getCategoryColor, getFormatBadgeLabel } from "@/utils/format";

export function ConvertXLogo({ size = 34 }: { size?: number }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <Svg width={size} height={size} viewBox="0 0 40 40">
        <Defs>
          <LinearGradient id="cxGrad" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0%" stopColor="#6C63FF" />
            <Stop offset="100%" stopColor="#00C2A8" />
          </LinearGradient>
        </Defs>
        <Rect x="2" y="2" width="36" height="36" rx="11" fill="url(#cxGrad)" />
        <Circle cx="20" cy="20" r="10" stroke="rgba(255,255,255,0.28)" strokeWidth="2" fill="none" />
      </Svg>
      <View style={{ position: "absolute", left: size * 0.25, top: size * 0.25 }}>
        <Feather name="repeat" size={size * 0.5} color="#FFFFFF" />
      </View>
      <Text style={{ fontSize: 22, fontWeight: "800", letterSpacing: -0.5, color: colors.text }}>
        Convert<Text style={{ color: "#6C63FF" }}>X</Text>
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
  const padH = size === "sm" ? 7 : size === "lg" ? 12 : 9;
  const padV = size === "sm" ? 3 : size === "lg" ? 6 : 4;
  const fontSize = size === "sm" ? 10 : size === "lg" ? 13 : 11;

  return (
    <View
      style={{
        backgroundColor: `${color}1F`,
        borderColor: `${color}45`,
        borderWidth: 1,
        paddingHorizontal: padH,
        paddingVertical: padV,
        borderRadius: 8,
      }}
    >
      <Text style={{ color, fontWeight: "700", fontSize, letterSpacing: 0.4 }}>
        {getFormatBadgeLabel(format)}
      </Text>
    </View>
  );
}

export function ProgressRing({
  progress,
  size = 176,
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
  const strokeDashoffset = circumference - (clamped / 100) * circumference;

  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size} height={size}>
        <Defs>
          <LinearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0%" stopColor="#6C63FF" />
            <Stop offset="100%" stopColor="#00C2A8" />
          </LinearGradient>
        </Defs>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={colors.elevated}
          strokeWidth={strokeWidth}
          fill="none"
        />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="url(#ringGrad)"
          strokeWidth={strokeWidth}
          fill="none"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <View style={{ position: "absolute", alignItems: "center" }}>
        <Text style={{ fontSize: 38, fontWeight: "800", color: colors.text }}>
          {Math.round(clamped)}%
        </Text>
        {label ? (
          <Text style={{ fontSize: 12, color: colors.muted, marginTop: 2 }}>{label}</Text>
        ) : null}
      </View>
    </View>
  );
}
