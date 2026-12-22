import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useContext, useEffect, useState } from "react";
import { useColorScheme } from "react-native";

type ThemeMode = "light" | "dark" | "system";

interface ThemeContextValue {
  mode: ThemeMode;
  isDark: boolean;
  setMode: (mode: ThemeMode) => void;
  toggleTheme: () => void;
  colors: {
    bg: string;
    card: string;
    elevated: string;
    border: string;
    text: string;
    muted: string;
    primary: string;
    secondary: string;
    danger: string;
    warning: string;
  };
}

const ThemeContext = createContext<ThemeContextValue | null>(null);
const THEME_KEY = "convertx_theme_mode";

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>("light");

  useEffect(() => {
    AsyncStorage.getItem(THEME_KEY).then((saved) => {
      if (saved === "light" || saved === "dark" || saved === "system") {
        setModeState(saved);
      }
    });
  }, []);

  const setMode = (next: ThemeMode) => {
    setModeState(next);
    AsyncStorage.setItem(THEME_KEY, next).catch(() => {});
  };

  const isDark = mode === "system" ? systemScheme === "dark" : mode === "dark";

  const toggleTheme = () => setMode(isDark ? "light" : "dark");

  const colors = {
    bg: isDark ? "#0F172A" : "#F7F8FC",
    card: isDark ? "#1E293B" : "#FFFFFF",
    elevated: isDark ? "#283548" : "#EEF0F8",
    border: isDark ? "#3B4A62" : "#E5E7EB",
    text: isDark ? "#F8FAFC" : "#111827",
    muted: isDark ? "#A8B3C5" : "#64748B",
    primary: "#6C63FF",
    secondary: "#00C2A8",
    danger: "#EF4444",
    warning: "#F59E0B",
  };

  return (
    <ThemeContext.Provider value={{ mode, isDark, setMode, toggleTheme, colors }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside ThemeProvider");
  return ctx;
}
