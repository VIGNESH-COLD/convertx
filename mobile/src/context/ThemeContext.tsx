import React, { createContext, useContext } from "react";

import { GLASS } from "@/theme/glass";

interface ThemeContextValue {
  colors: {
    bg: string;
    beige: string;
    cream: string;
    card: string;
    elevated: string;
    subtle: string;
    border: string;
    borderStrong: string;
    text: string;
    muted: string;
    primary: string;
    primaryDeep: string;
    softGreen: string;
    secondary: string;
    orange: string;
    peach: string;
    danger: string;
    warning: string;
  };
}

const FIXED_THEME: ThemeContextValue = {
  colors: {
    bg: GLASS.ivory,
    beige: GLASS.beige,
    cream: GLASS.cream,
    card: GLASS.surfaceCard,
    elevated: GLASS.surfaceElevated,
    subtle: GLASS.surfaceSubtle,
    border: GLASS.border,
    borderStrong: GLASS.borderStrong,
    text: GLASS.text,
    muted: GLASS.textSecondary,
    primary: GLASS.emerald,
    primaryDeep: GLASS.emeraldDeep,
    softGreen: GLASS.softGreen,
    secondary: GLASS.emerald,
    orange: GLASS.orange,
    peach: GLASS.peach,
    danger: GLASS.danger,
    warning: GLASS.warning,
  },
};

const ThemeContext = createContext<ThemeContextValue>(FIXED_THEME);

/**
 * Single fixed Warm Ivory Liquid Glass theme provider.
 * No dark/light switching by design.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return <ThemeContext.Provider value={FIXED_THEME}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
