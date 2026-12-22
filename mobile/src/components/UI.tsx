import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleProp,
  Text,
  TextInput,
  TextInputProps,
  TouchableOpacity,
  View,
  ViewStyle,
} from "react-native";

import { COLORS, FONT, RADIUS } from "@/theme/design";

/**
 * Clean white bordered card matching `.c` from ConvertX_UI_redesign.html.
 */
export function Card({
  children,
  style,
  padding = 14,
  paddingVertical,
  variant = "surface",
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  padding?: number;
  paddingVertical?: number;
  variant?: "surface" | "hero" | "soft" | "warning" | "danger";
}) {
  const bg =
    variant === "hero"
      ? COLORS.hero
      : variant === "soft"
        ? COLORS.soft
        : variant === "warning"
          ? COLORS.warningSoft
          : variant === "danger"
            ? COLORS.dangerSoft
            : COLORS.surface;

  const borderColor =
    variant === "hero"
      ? COLORS.hero
      : variant === "soft"
        ? COLORS.soft
        : variant === "warning"
          ? COLORS.warningBorder
          : variant === "danger"
            ? COLORS.dangerBorder
            : COLORS.border;

  return (
    <View
      style={[
        {
          backgroundColor: bg,
          borderColor,
          borderWidth: 1,
          borderRadius: RADIUS.card,
          paddingHorizontal: padding,
          paddingVertical: paddingVertical !== undefined ? paddingVertical : padding,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/**
 * 2-column grid tile matching `.t` from ConvertX_UI_redesign.html.
 */
export function GridTile({
  title,
  subtitle,
  onPress,
  style,
}: {
  title: string;
  subtitle?: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      onPress={() => {
        if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      style={({ pressed }) => [
        {
          backgroundColor: pressed ? COLORS.soft : COLORS.surface,
          borderColor: pressed ? COLORS.primary : COLORS.border,
          borderWidth: 1,
          borderRadius: RADIUS.tile,
          paddingVertical: 10,
          paddingHorizontal: 12,
          minHeight: 56,
          justifyContent: "center",
          alignItems: "flex-start",
        },
        style,
      ]}
    >
      <Text
        style={{
          fontFamily: FONT.semibold,
          fontSize: 13,
          color: COLORS.text,
          lineHeight: 18,
        }}
        numberOfLines={1}
      >
        {title}
      </Text>
      {subtitle ? (
        <Text
          style={{
            fontFamily: FONT.regular,
            fontSize: 12,
            color: COLORS.muted,
            lineHeight: 16,
            marginTop: 1,
          }}
          numberOfLines={1}
        >
          {subtitle}
        </Text>
      ) : null}
    </Pressable>
  );
}

/**
 * Button matching `.p` (primary), `.q` (soft), `white` (hero CTA), `danger`, and `ghost`.
 */
export function AppButton({
  label,
  onPress,
  variant = "primary",
  icon,
  disabled = false,
  loading = false,
  compact = false,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: "primary" | "soft" | "white" | "outline" | "danger" | "ghost";
  icon?: keyof typeof Feather.glyphMap;
  disabled?: boolean;
  loading?: boolean;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const getBg = (pressed: boolean) => {
    if (variant === "primary") return pressed ? COLORS.primaryPressed : COLORS.primary;
    if (variant === "soft") return pressed ? COLORS.softPressed : COLORS.soft;
    if (variant === "white") return pressed ? COLORS.soft : COLORS.white;
    if (variant === "outline") return pressed ? COLORS.soft : COLORS.surface;
    if (variant === "danger") return pressed ? COLORS.dangerSoft : COLORS.dangerSoft;
    return "transparent";
  };

  const fg =
    variant === "primary"
      ? COLORS.white
      : variant === "white"
        ? COLORS.hero
        : variant === "soft"
          ? COLORS.primary
          : variant === "danger"
            ? COLORS.danger
            : variant === "ghost"
              ? COLORS.danger
              : COLORS.text;

  const borderColor =
    variant === "outline"
      ? COLORS.border
      : variant === "danger"
        ? COLORS.dangerBorder
        : "transparent";

  return (
    <Pressable
      disabled={disabled || loading}
      onPress={() => {
        if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      style={({ pressed }) => [
        {
          backgroundColor: getBg(pressed),
          borderColor,
          borderWidth: variant === "outline" || variant === "danger" ? 1 : 0,
          borderRadius: RADIUS.button,
          minHeight: 44,
          paddingHorizontal: compact ? 12 : 16,
          paddingVertical: compact ? 8 : 11,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 6,
          opacity: disabled ? 0.5 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} size="small" />
      ) : (
        <>
          {icon ? <Feather name={icon} size={compact ? 14 : 16} color={fg} /> : null}
          <Text
            style={{
              fontFamily: FONT.semibold,
              fontSize: 13,
              color: fg,
              lineHeight: 18,
            }}
            numberOfLines={1}
          >
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

/**
 * Search / text input matching the `.c` input style in ConvertX_UI_redesign.html.
 */
export function AppInput({
  icon,
  onClear,
  containerStyle,
  style,
  onFocus,
  onBlur,
  ...props
}: TextInputProps & {
  icon?: keyof typeof Feather.glyphMap;
  onClear?: () => void;
  containerStyle?: StyleProp<ViewStyle>;
}) {
  const [focused, setFocused] = useState(false);

  return (
    <View
      style={[
        {
          flexDirection: "row",
          alignItems: props.multiline ? "flex-start" : "center",
          backgroundColor: COLORS.surface,
          borderRadius: RADIUS.card,
          borderWidth: 1,
          borderColor: focused ? COLORS.primary : COLORS.border,
          paddingHorizontal: 14,
          paddingVertical: props.multiline ? 12 : 0,
          minHeight: props.multiline ? 112 : 46,
          gap: 8,
        },
        containerStyle,
      ]}
    >
      {icon ? (
        <Feather name={icon} size={16} color={focused ? COLORS.primary : COLORS.muted} />
      ) : null}
      <TextInput
        {...props}
        placeholderTextColor={COLORS.muted}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[
          {
            flex: 1,
            fontFamily: FONT.regular,
            fontSize: 13,
            color: COLORS.text,
            paddingVertical: props.multiline ? 0 : 12,
          },
          style,
        ]}
      />
      {onClear && props.value ? (
        <TouchableOpacity onPress={onClear} hitSlop={8}>
          <Feather name="x-circle" size={16} color={COLORS.muted} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

/**
 * Filter / option chip matching `.p` (active) and `.q` (inactive) from the HTML redesign.
 */
export function Chip({
  label,
  active = false,
  onPress,
  icon,
  style,
}: {
  label: string;
  active?: boolean;
  onPress: () => void;
  icon?: keyof typeof Feather.glyphMap;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      onPress={() => {
        if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      style={({ pressed }) => [
        {
          minHeight: 44,
          paddingHorizontal: 14,
          borderRadius: RADIUS.button,
          backgroundColor: active
            ? pressed
              ? COLORS.primaryPressed
              : COLORS.primary
            : pressed
              ? COLORS.softPressed
              : COLORS.soft,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 6,
        },
        style,
      ]}
    >
      {icon ? <Feather name={icon} size={13} color={active ? COLORS.white : COLORS.primary} /> : null}
      <Text
        style={{
          fontFamily: FONT.semibold,
          fontSize: 13,
          color: active ? COLORS.white : COLORS.primary,
        }}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * Toggle switch matching Settings switches in ConvertX_UI_redesign.html.
 */
export function ToggleSwitch({
  value,
  onValueChange,
  accessibilityLabel,
}: {
  value: boolean;
  onValueChange: (next: boolean) => void;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      role="switch"
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={accessibilityLabel}
      onPress={() => {
        if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
        onValueChange(!value);
      }}
      hitSlop={8}
      style={{
        width: 48,
        height: 28,
        borderRadius: RADIUS.button,
        backgroundColor: value ? COLORS.primary : COLORS.soft,
        paddingHorizontal: 4,
        justifyContent: "center",
        alignItems: value ? "flex-end" : "flex-start",
      }}
    >
      <View
        style={{
          width: 20,
          height: 20,
          borderRadius: 10,
          backgroundColor: value ? COLORS.white : COLORS.muted,
        }}
      />
    </Pressable>
  );
}

/**
 * Status / compact pill badge matching `● On-device` in the HTML header.
 */
export function StatusPill({
  label,
  dotColor = COLORS.primary,
  onPress,
}: {
  label: string;
  dotColor?: string;
  onPress?: () => void;
}) {
  const inner = (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        backgroundColor: COLORS.soft,
        borderRadius: RADIUS.button,
        paddingHorizontal: 12,
        paddingVertical: 8,
        minHeight: 34,
      }}
    >
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: dotColor }} />
      <Text style={{ fontFamily: FONT.semibold, fontSize: 13, color: COLORS.primary }}>
        {label}
      </Text>
    </View>
  );

  if (onPress) {
    return (
      <TouchableOpacity activeOpacity={0.8} onPress={onPress}>
        {inner}
      </TouchableOpacity>
    );
  }
  return inner;
}
