import { Feather } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import * as Haptics from "expo-haptics";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TouchableOpacity,
  View,
  ViewStyle,
} from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";

import { GLASS, GLASS_SHADOW } from "@/theme/glass";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type GlassTier = "hero" | "card" | "subtle" | "elevated" | "emerald" | "peach";

interface GlassCardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  tier?: GlassTier;
  blur?: boolean;
  blurIntensity?: number;
  radius?: number;
  padding?: number;
}

/**
 * Core translucent Liquid Glass panel with specular top edge reflection,
 * layered white border, warm ambient shadow, and optional native BlurView.
 */
export function GlassCard({
  children,
  style,
  tier = "card",
  blur = false,
  blurIntensity = 28,
  radius = GLASS.radiusLg,
  padding,
}: GlassCardProps) {
  const bg =
    tier === "hero"
      ? GLASS.surfaceHero
      : tier === "elevated"
        ? GLASS.surfaceElevated
        : tier === "subtle"
          ? GLASS.surfaceSubtle
          : tier === "emerald"
            ? "rgba(22, 134, 91, 0.14)"
            : tier === "peach"
              ? "rgba(248, 215, 189, 0.42)"
              : GLASS.surfaceCard;

  const borderColor =
    tier === "hero"
      ? GLASS.borderStrong
      : tier === "emerald"
        ? GLASS.emeraldBorder
        : tier === "peach"
          ? GLASS.peachBorder
          : tier === "subtle"
            ? GLASS.borderSoft
            : GLASS.border;

  const shadow = tier === "hero" ? GLASS_SHADOW.hero : tier === "subtle" ? GLASS_SHADOW.soft : GLASS_SHADOW.card;

  const webBlur =
    Platform.OS === "web"
      ? ({
          backdropFilter: blur || tier === "hero" || tier === "elevated" ? "blur(22px) saturate(140%)" : "blur(14px) saturate(125%)",
          WebkitBackdropFilter: blur || tier === "hero" || tier === "elevated" ? "blur(22px) saturate(140%)" : "blur(14px) saturate(125%)",
        } as ViewStyle)
      : undefined;

  return (
    <View style={[shadow, { borderRadius: radius }, style]}>
      <View
        style={[
          {
            borderRadius: radius,
            overflow: "hidden",
            borderWidth: 1,
            borderColor,
            backgroundColor: bg,
          },
          webBlur,
        ]}
      >
        {blur && Platform.OS !== "web" ? (
          <BlurView
            intensity={blurIntensity}
            tint="light"
            style={StyleSheet.absoluteFill}
            experimentalBlurMethod={Platform.OS === "android" ? "none" : undefined}
          />
        ) : null}
        {/* Specular top glass highlight edge */}
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: 0,
            left: radius * 0.5,
            right: radius * 0.5,
            height: 1,
            backgroundColor: GLASS.highlightEdge,
            opacity: tier === "subtle" ? 0.55 : 0.85,
          }}
        />
        <View style={padding !== undefined ? { padding } : undefined}>{children}</View>
      </View>
    </View>
  );
}

interface GlassButtonProps {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "peach" | "danger" | "ghost";
  icon?: keyof typeof Feather.glyphMap;
  disabled?: boolean;
  loading?: boolean;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Interactive glass button with smooth Reanimated spring scale & specular rim.
 */
export function GlassButton({
  label,
  onPress,
  variant = "primary",
  icon,
  disabled = false,
  loading = false,
  compact = false,
  style,
}: GlassButtonProps) {
  const scale = useSharedValue(1);
  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const bg =
    variant === "primary"
      ? "rgba(22, 134, 91, 0.90)"
      : variant === "peach"
        ? "rgba(242, 140, 69, 0.88)"
        : variant === "danger"
          ? GLASS.dangerMist
          : variant === "ghost"
            ? "transparent"
            : GLASS.surfaceElevated;

  const borderColor =
    variant === "primary"
      ? "rgba(255, 255, 255, 0.36)"
      : variant === "peach"
        ? "rgba(255, 255, 255, 0.42)"
        : variant === "danger"
          ? GLASS.dangerBorder
          : variant === "ghost"
            ? "transparent"
            : GLASS.borderStrong;

  const fg =
    variant === "primary" || variant === "peach"
      ? GLASS.white
      : variant === "danger"
        ? GLASS.danger
        : variant === "ghost"
          ? GLASS.textSecondary
          : GLASS.text;

  const shadow =
    disabled || variant === "ghost"
      ? undefined
      : variant === "primary"
        ? GLASS_SHADOW.emerald
        : GLASS_SHADOW.soft;

  return (
    <AnimatedPressable
      disabled={disabled || loading}
      onPressIn={() => {
        scale.value = withSpring(0.96, { damping: 16, stiffness: 320 });
      }}
      onPressOut={() => {
        scale.value = withSpring(1, { damping: 16, stiffness: 320 });
      }}
      onPress={() => {
        if (Platform.OS !== "web") {
          Haptics.selectionAsync().catch(() => {});
        }
        onPress();
      }}
      style={[
        animStyle,
        shadow,
        {
          borderRadius: compact ? GLASS.radiusSm : GLASS.radiusMd,
          opacity: disabled ? 0.52 : 1,
        },
        style,
      ]}
    >
      <View
        style={[
          {
            backgroundColor: bg,
            borderColor,
            borderWidth: variant === "ghost" ? 0 : 1,
            borderRadius: compact ? GLASS.radiusSm : GLASS.radiusMd,
            paddingVertical: compact ? 10 : 14,
            paddingHorizontal: compact ? 14 : 18,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            overflow: "hidden",
          },
          Platform.OS === "web" && variant === "secondary"
            ? ({ backdropFilter: "blur(16px)", WebkitBackdropFilter: "blur(16px)" } as ViewStyle)
            : undefined,
        ]}
      >
        {/* Top glossy rim on filled glass buttons */}
        {variant === "primary" || variant === "peach" ? (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              top: 0,
              left: 16,
              right: 16,
              height: 1,
              backgroundColor: "rgba(255, 255, 255, 0.58)",
            }}
          />
        ) : null}
        {loading ? (
          <ActivityIndicator color={fg} size="small" />
        ) : (
          <>
            {icon ? <Feather name={icon} size={compact ? 15 : 17} color={fg} /> : null}
            <Text style={{ color: fg, fontWeight: "700", fontSize: compact ? 13 : 15, letterSpacing: -0.1 }}>
              {label}
            </Text>
          </>
        )}
      </View>
    </AnimatedPressable>
  );
}

interface GlassInputProps extends TextInputProps {
  icon?: keyof typeof Feather.glyphMap;
  onClear?: () => void;
  containerStyle?: StyleProp<ViewStyle>;
}

/**
 * Frosted glass input field with emerald focus outline and clear control.
 */
export function GlassInput({ icon, onClear, containerStyle, style, onFocus, onBlur, ...props }: GlassInputProps) {
  const [focused, setFocused] = useState(false);

  return (
    <View
      style={[
        GLASS_SHADOW.soft,
        {
          flexDirection: "row",
          alignItems: props.multiline ? "flex-start" : "center",
          backgroundColor: focused ? "rgba(255, 255, 255, 0.72)" : GLASS.surfaceInput,
          borderRadius: GLASS.radiusMd,
          borderWidth: 1,
          borderColor: focused ? GLASS.emeraldBorder : GLASS.borderStrong,
          paddingHorizontal: 14,
          paddingVertical: props.multiline ? 12 : 0,
          minHeight: props.multiline ? 110 : 48,
          gap: 10,
        },
        Platform.OS === "web"
          ? ({ backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)" } as ViewStyle)
          : undefined,
        containerStyle,
      ]}
    >
      {icon ? (
        <Feather name={icon} size={17} color={focused ? GLASS.emerald : GLASS.textSecondary} />
      ) : null}
      <TextInput
        {...props}
        placeholderTextColor={GLASS.textMuted}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[{ flex: 1, color: GLASS.text, fontSize: 14, paddingVertical: props.multiline ? 0 : 12 }, style]}
      />
      {onClear && props.value ? (
        <TouchableOpacity onPress={onClear} hitSlop={8}>
          <Feather name="x-circle" size={16} color={GLASS.textSecondary} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

interface GlassChipProps {
  label: string;
  active?: boolean;
  onPress: () => void;
  tone?: "emerald" | "peach";
  icon?: keyof typeof Feather.glyphMap;
  style?: StyleProp<ViewStyle>;
}

export function GlassChip({ label, active = false, onPress, tone = "emerald", icon, style }: GlassChipProps) {
  const activeBg = tone === "peach" ? "rgba(242, 140, 69, 0.88)" : "rgba(22, 134, 91, 0.88)";
  return (
    <TouchableOpacity
      activeOpacity={0.82}
      onPress={onPress}
      style={[
        active ? GLASS_SHADOW.emerald : GLASS_SHADOW.soft,
        {
          paddingHorizontal: 14,
          paddingVertical: 8,
          borderRadius: GLASS.radiusPill,
          backgroundColor: active ? activeBg : GLASS.surfaceCard,
          borderWidth: 1,
          borderColor: active ? "rgba(255,255,255,0.42)" : GLASS.borderStrong,
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
        },
        style,
      ]}
    >
      {icon ? <Feather name={icon} size={13} color={active ? GLASS.white : GLASS.text} /> : null}
      <Text style={{ fontSize: 12, fontWeight: "700", color: active ? GLASS.white : GLASS.text }}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

/**
 * Soft-rounded interactive pressable glass tile with subtle spring feedback.
 */
export function GlassPressableTile({
  children,
  onPress,
  tier = "card",
  radius = GLASS.radiusLg,
  padding = 15,
  style,
}: {
  children: React.ReactNode;
  onPress: () => void;
  tier?: GlassTier;
  radius?: number;
  padding?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const scale = useSharedValue(1);
  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <AnimatedPressable
      onPressIn={() => {
        scale.value = withSpring(0.97, { damping: 16, stiffness: 300 });
      }}
      onPressOut={() => {
        scale.value = withSpring(1, { damping: 16, stiffness: 300 });
      }}
      onPress={onPress}
      style={[animStyle, style]}
    >
      <GlassCard tier={tier} radius={radius} padding={padding}>
        {children}
      </GlassCard>
    </AnimatedPressable>
  );
}
