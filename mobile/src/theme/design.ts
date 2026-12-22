import { TextStyle } from "react-native";

/**
 * ConvertX Design System — Exact tokens from ConvertX_UI_redesign.html
 * Clean forest-emerald & soft mint editorial UI with Plus Jakarta Sans.
 */
export const COLORS = {
  // Surfaces & neutrals
  bg: "#F3F6F4",
  surface: "#FFFFFF",
  border: "#DFE6E2",
  divider: "#E8EDEA",
  text: "#14201B",
  muted: "#55605B",

  // Brand emerald & forest
  primary: "#0F6B4A",
  hero: "#0E3B2C",
  soft: "#E5F1EB",
  softPressed: "#D6E8DF",
  primaryPressed: "#0C573C",
  white: "#FFFFFF",

  // Semantic
  danger: "#A8321F",
  dangerSoft: "#F9ECEA",
  dangerBorder: "#EBC8C2",
  warning: "#A35A14",
  warningSoft: "#FBF2E6",
  warningBorder: "#EBD5B5",
} as const;

export const FONT = {
  regular: "PlusJakartaSans_400Regular",
  semibold: "PlusJakartaSans_600SemiBold",
  bold: "PlusJakartaSans_700Bold",
} as const;

export const RADIUS = {
  card: 18,
  tile: 14,
  button: 12,
  pill: 999,
  bar: 4,
} as const;

export const SPACE = {
  screenX: 20,
  gap: 14,
  gridGap: 8,
} as const;

export const TYPE: Record<"h1" | "h2" | "row" | "button" | "small", TextStyle> = {
  h1: {
    fontFamily: FONT.bold,
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: -0.4,
    color: COLORS.text,
  },
  h2: {
    fontFamily: FONT.bold,
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: -0.1,
    color: COLORS.text,
  },
  row: {
    fontFamily: FONT.semibold,
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.text,
  },
  button: {
    fontFamily: FONT.semibold,
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.text,
  },
  small: {
    fontFamily: FONT.regular,
    fontSize: 12,
    lineHeight: 17,
    color: COLORS.muted,
  },
};
