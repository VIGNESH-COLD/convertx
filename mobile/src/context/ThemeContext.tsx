import React, { createContext, useContext } from "react";

import { COLORS } from "@/theme/design";

interface ThemeContextValue {
  colors: {
    bg: string;
    card: string;
    border: string;
    divider: string;
    text: string;
    muted: string;
    primary: string;
    hero: string;
    soft: string;
    danger: string;
    warning: string;
  };
}

const FIXED_THEME: ThemeContextValue = {
  colors: {
    bg: COLORS.bg,
    card: COLORS.surface,
    border: COLORS.border,
    divider: COLORS.divider,
    text: COLORS.text,
    muted: COLORS.muted,
    primary: COLORS.primary,
    hero: COLORS.hero,
    soft: COLORS.soft,
    danger: COLORS.danger,
    warning: COLORS.warning,
  },
};

const ThemeContext = createContext<ThemeContextValue>(FIXED_THEME);

/**
 * Single fixed ConvertX Forest Emerald theme provider.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return <ThemeContext.Provider value={FIXED_THEME}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
