import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React from "react";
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

import { useTheme } from "@/context/ThemeContext";
import { FONT, RADIUS } from "@/theme/design";

/**
 * `.card` — background: var(--card); border: 1px solid var(--line); border-radius: 16px; padding: 10px 16px;
 */
export function Card({
  children,
  style,
  paddingHorizontal = 16,
  paddingVertical = 10,
  padding,
  variant = "card",
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  paddingHorizontal?: number;
  paddingVertical?: number;
  padding?: number;
  variant?: "card" | "soft";
}) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        {
          backgroundColor: variant === "soft" ? colors.soft : colors.card,
          borderColor: variant === "soft" ? colors.soft : colors.line,
          borderWidth: variant === "soft" ? 0 : 1,
          borderRadius: variant === "soft" ? RADIUS.hero : RADIUS.card,
          paddingHorizontal: padding !== undefined ? padding : paddingHorizontal,
          paddingVertical: padding !== undefined ? padding : paddingVertical,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/**
 * `.tile` — background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 11px 14px;
 */
export function GridTile({
  title,
  subtitle,
  onPress,
  style,
  centered = false,
}: {
  title: string;
  subtitle?: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  centered?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      cssInterop={false}
      accessibilityRole="button"
      onPress={() => {
        if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      style={({ pressed }) => [
        {
          backgroundColor: pressed ? colors.soft : colors.card,
          borderColor: pressed ? colors.acc : colors.line,
          borderWidth: 1,
          borderRadius: RADIUS.tile,
          paddingVertical: 11,
          paddingHorizontal: 14,
          minHeight: 44,
          justifyContent: "center",
          alignItems: centered ? "center" : "flex-start",
        },
        style,
      ]}
    >
      <Text
        style={{
          fontFamily: FONT.semibold,
          fontSize: 14,
          color: colors.text,
          lineHeight: 19,
        }}
        numberOfLines={1}
      >
        {title}
      </Text>
      {subtitle ? (
        <Text
          style={{
            fontFamily: FONT.regular,
            fontSize: 12.5,
            color: colors.mute,
            lineHeight: 17,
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
 * `.btn` — background: var(--acc); color: var(--on); border-radius: 14px; min-height: 52px; padding: 0 20px;
 */
export function AppButton({
  label,
  onPress,
  variant = "primary",
  disabled = false,
  loading = false,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: "primary" | "chip" | "selected";
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const isFilled = variant === "primary" || variant === "selected";

  return (
    <Pressable
      cssInterop={false}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      disabled={disabled || loading}
      onPress={() => {
        if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      style={({ pressed }) => [
        {
          backgroundColor: isFilled ? colors.acc : pressed ? colors.soft : colors.card,
          borderColor: isFilled ? colors.acc : colors.line,
          borderWidth: variant === "chip" ? 1 : 0,
          borderRadius: variant === "primary" ? RADIUS.button : RADIUS.chip,
          minHeight: variant === "primary" ? 52 : 44,
          paddingHorizontal: variant === "primary" ? 20 : 14,
          alignItems: "center",
          justifyContent: "center",
          opacity: disabled ? 0.5 : pressed && isFilled ? 0.88 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={isFilled ? colors.on : colors.text} size="small" />
      ) : (
        <Text
          style={{
            fontFamily: FONT.semibold,
            fontSize: 14,
            color: isFilled ? colors.on : colors.text,
          }}
          numberOfLines={1}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

/**
 * `.chip` / `.chip.sel`
 */
export function Chip({
  label,
  active = false,
  onPress,
  style,
  compact = false,
}: {
  label: string;
  active?: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      cssInterop={false}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={() => {
        if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      style={({ pressed }) => [
        {
          minHeight: 44,
          paddingHorizontal: compact ? 4 : 14,
          borderRadius: RADIUS.chip,
          borderWidth: 1,
          borderColor: active ? colors.acc : colors.line,
          backgroundColor: active ? colors.acc : pressed ? colors.soft : colors.card,
          alignItems: "center",
          justifyContent: "center",
        },
        style,
      ]}
    >
      <Text
        style={{
          fontFamily: FONT.semibold,
          fontSize: compact ? 13 : 14,
          color: active ? colors.on : colors.text,
        }}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * Search / filter input — height: 48px; border-radius: 14px; border: 1px solid var(--line); background: var(--card);
 */
export function AppInput({
  onClear,
  containerStyle,
  style,
  ...props
}: TextInputProps & {
  onClear?: () => void;
  containerStyle?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        {
          flexDirection: "row",
          alignItems: props.multiline ? "flex-start" : "center",
          backgroundColor: colors.card,
          borderRadius: RADIUS.input,
          borderWidth: 1,
          borderColor: colors.line,
          paddingHorizontal: 16,
          paddingVertical: props.multiline ? 12 : 0,
          minHeight: props.multiline ? 112 : 48,
          gap: 8,
        },
        containerStyle,
      ]}
    >
      <TextInput
        {...props}
        placeholderTextColor={colors.mute}
        style={[
          {
            flex: 1,
            fontFamily: FONT.regular,
            fontSize: 14,
            color: colors.text,
            paddingVertical: props.multiline ? 0 : 12,
          },
          style,
        ]}
      />
      {onClear && props.value ? (
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Clear search" onPress={onClear} hitSlop={8}>
          <Feather name="x-circle" size={16} color={colors.mute} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

/**
 * Checkbox matching Settings checkboxes (22×22, accent-color: var(--acc))
 */
export function CheckBox({
  value,
  onValueChange,
  accessibilityLabel,
}: {
  value: boolean;
  onValueChange: (next: boolean) => void;
  accessibilityLabel?: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: value }}
      accessibilityLabel={accessibilityLabel}
      onPress={() => {
        if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
        onValueChange(!value);
      }}
      hitSlop={10}
      style={{
        width: 22,
        height: 22,
        borderRadius: 5,
        borderWidth: value ? 0 : 1.5,
        borderColor: colors.line,
        backgroundColor: value ? colors.acc : colors.card,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {value ? <Feather name="check" size={15} color={colors.on} /> : null}
    </Pressable>
  );
}
