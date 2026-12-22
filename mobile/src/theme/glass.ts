import { Platform, ViewStyle } from "react-native";

/**
 * ConvertX Liquid Glass Design System — Fixed Warm Ivory Palette
 * Strictly NO blue, cyan, navy, indigo, or blue-purple tones.
 */
export const GLASS = {
  // Base warm backgrounds
  ivory: "#F5F3ED",
  beige: "#EDEAE1",
  cream: "#FAF9F5",

  // Brand accents
  emerald: "#16865B",
  emeraldDeep: "#116747",
  softGreen: "#A8D5BA",
  emeraldMist: "rgba(22, 134, 91, 0.12)",
  emeraldBorder: "rgba(22, 134, 91, 0.28)",

  orange: "#F28C45",
  orangeDeep: "#C96A24",
  peach: "#F8D7BD",
  peachMist: "rgba(242, 140, 69, 0.14)",
  peachBorder: "rgba(242, 140, 69, 0.30)",

  // Semantic (warm terracotta red, never cold blue/pink)
  danger: "#C94A38",
  dangerMist: "rgba(201, 74, 56, 0.11)",
  dangerBorder: "rgba(201, 74, 56, 0.26)",
  warning: "#D9772B",

  // Ink / Typography
  text: "#242521",
  textSecondary: "#77786F",
  textMuted: "#8F9086",
  white: "#FFFFFF",

  // Translucent Glass Surfaces (35–65% white hierarchy)
  surfaceHero: "rgba(255, 255, 255, 0.56)",
  surfaceCard: "rgba(255, 255, 255, 0.46)",
  surfaceSubtle: "rgba(255, 255, 255, 0.34)",
  surfaceElevated: "rgba(255, 255, 255, 0.66)",
  surfaceInput: "rgba(255, 255, 255, 0.52)",
  surfaceNav: "rgba(250, 249, 245, 0.72)",
  surfaceModal: "rgba(247, 245, 239, 0.90)",

  // Glass Borders & Reflections
  borderStrong: "rgba(255, 255, 255, 0.82)",
  border: "rgba(255, 255, 255, 0.62)",
  borderSoft: "rgba(255, 255, 255, 0.44)",
  highlightEdge: "rgba(255, 255, 255, 0.88)",
  warmOutline: "rgba(36, 37, 33, 0.06)",

  // Shadows (warm dark olive/earth tint, zero blue!)
  shadowColor: "#242521",
  shadowEmerald: "#116747",

  // Radii
  radiusXl: 28,
  radiusLg: 22,
  radiusMd: 16,
  radiusSm: 12,
  radiusPill: 999,
} as const;

export const GLASS_SHADOW: Record<"soft" | "card" | "hero" | "float" | "emerald", ViewStyle> = {
  soft: Platform.select<ViewStyle>({
    ios: {
      shadowColor: GLASS.shadowColor,
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.05,
      shadowRadius: 12,
    },
    android: {
      elevation: 2,
      shadowColor: GLASS.shadowColor,
    },
    default: {
      boxShadow: "0 4px 16px rgba(36, 37, 33, 0.06)",
    } as ViewStyle,
  })!,
  card: Platform.select<ViewStyle>({
    ios: {
      shadowColor: GLASS.shadowColor,
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.06,
      shadowRadius: 20,
    },
    android: {
      elevation: 3,
      shadowColor: GLASS.shadowColor,
    },
    default: {
      boxShadow: "0 8px 24px rgba(36, 37, 33, 0.06), inset 0 1px 0 rgba(255,255,255,0.75)",
    } as ViewStyle,
  })!,
  hero: Platform.select<ViewStyle>({
    ios: {
      shadowColor: GLASS.shadowEmerald,
      shadowOffset: { width: 0, height: 14 },
      shadowOpacity: 0.1,
      shadowRadius: 28,
    },
    android: {
      elevation: 5,
      shadowColor: GLASS.shadowColor,
    },
    default: {
      boxShadow: "0 14px 36px rgba(17, 103, 71, 0.10), inset 0 1px 0 rgba(255,255,255,0.9)",
    } as ViewStyle,
  })!,
  float: Platform.select<ViewStyle>({
    ios: {
      shadowColor: GLASS.shadowColor,
      shadowOffset: { width: 0, height: 12 },
      shadowOpacity: 0.12,
      shadowRadius: 26,
    },
    android: {
      elevation: 10,
      shadowColor: GLASS.shadowColor,
    },
    default: {
      boxShadow: "0 12px 32px rgba(36, 37, 33, 0.12), inset 0 1px 0 rgba(255,255,255,0.85)",
    } as ViewStyle,
  })!,
  emerald: Platform.select<ViewStyle>({
    ios: {
      shadowColor: GLASS.shadowEmerald,
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.28,
      shadowRadius: 16,
    },
    android: {
      elevation: 6,
      shadowColor: GLASS.shadowEmerald,
    },
    default: {
      boxShadow: "0 8px 22px rgba(22, 134, 91, 0.28), inset 0 1px 0 rgba(255,255,255,0.45)",
    } as ViewStyle,
  })!,
};
