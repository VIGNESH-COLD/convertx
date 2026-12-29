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
  fold: string;
  disabledBg: string;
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
  bg: "#F3F4F6",
  card: "#FFFFFF",
  text: "#16171A",
  mute: "#5B606B",
  acc: "#D62839",
  on: "#FFFFFF",
  soft: "#FDECEF",
  line: "#E5E7EB",
  fold: "#D8DCE3",
  disabledBg: "#E5E7EB",
  bad: "#5B606B",
  danger: "#D62839",
  // aliases
  muted: "#5B606B",
  primary: "#D62839",
  border: "#E5E7EB",
  divider: "#E5E7EB",
  white: "#FFFFFF",
};

export const DARK_COLORS: ThemePalette = {
  bg: "#141519",
  card: "#1E2026",
  text: "#F3F4F6",
  mute: "#9BA1AE",
  acc: "#FF5A67",
  on: "#1F0609",
  soft: "#361B1F",
  line: "#2C2F38",
  fold: "#3B3E46",
  disabledBg: "#2C2F38",
  bad: "#9BA1AE",
  danger: "#FF5A67",
  // aliases
  muted: "#9BA1AE",
  primary: "#FF5A67",
  border: "#2C2F38",
  divider: "#2C2F38",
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
