import { TextStyle } from "react-native";

/**
 * ConvertX Design System — Exact tokens from ConvertX_redesign-project (Main.dc.html)
 * Supports Light, Dark, and System appearance modes.
 */
export interface ThemePalette {
  bg: string;
  card: string;
  text: string;
  mute: string;
  acc: string;
  on: string;
  soft: string;
  line: string;
  bad: string;
  danger: string;
  // Backwards-compatible aliases
  muted: string;
  primary: string;
  border: string;
  divider: string;
  white: string;
}

export const LIGHT_COLORS: ThemePalette = {
  bg: "#F8F8F8",
  card: "#FFFFFF",
  text: "#222222",
  mute: "#5C5C5C",
  acc: "#D7120A",
  on: "#FFFFFF",
  soft: "#FDEAE8",
  line: "#E1E1E1",
  bad: "#5C5C5C",
  danger: "#D7120A",
  // aliases
  muted: "#5C5C5C",
  primary: "#D7120A",
  border: "#E1E1E1",
  divider: "#E1E1E1",
  white: "#FFFFFF",
};

export const DARK_COLORS: ThemePalette = {
  bg: "#1B1B1B",
  card: "#262626",
  text: "#F2F2F2",
  mute: "#B3B3B3",
  acc: "#FF6B5E",
  on: "#240200",
  soft: "#3D2422",
  line: "#3A3A3A",
  bad: "#B3B3B3",
  danger: "#FF6B5E",
  // aliases
  muted: "#B3B3B3",
  primary: "#FF6B5E",
  border: "#3A3A3A",
  divider: "#3A3A3A",
  white: "#FFFFFF",
};

export const FONT = {
  regular: "PlusJakartaSans_400Regular",
  semibold: "PlusJakartaSans_600SemiBold",
  extrabold: "PlusJakartaSans_800ExtraBold",
  bold: "PlusJakartaSans_800ExtraBold",
} as const;

export const RADIUS = {
  hero: 22,
  card: 16,
  tile: 14,
  button: 14,
  input: 14,
  chip: 12,
  navItem: 12,
  bar: 4,
} as const;

export const SPACE = {
  pageTop: 28,
  pageX: 20,
  pageBottom: 16,
  gap: 12,
  gridGap: 8,
  segGap: 6,
} as const;

export const TYPE: Record<"h1" | "h2" | "body" | "muted" | "button", TextStyle> = {
  h1: {
    fontFamily: FONT.extrabold,
    fontSize: 28,
    lineHeight: 34,
  },
  h2: {
    fontFamily: FONT.extrabold,
    fontSize: 15,
    lineHeight: 20,
  },
  body: {
    fontFamily: FONT.regular,
    fontSize: 14,
    lineHeight: 19,
  },
  muted: {
    fontFamily: FONT.regular,
    fontSize: 12.5,
    lineHeight: 17,
  },
  button: {
    fontFamily: FONT.semibold,
    fontSize: 14,
    lineHeight: 19,
  },
};
