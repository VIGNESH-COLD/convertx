import "../global.css";

import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import React from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { AuthProvider } from "@/context/AuthContext";
import { ConversionProvider } from "@/context/ConversionContext";
import { ThemeProvider } from "@/context/ThemeContext";
import { GLASS } from "@/theme/glass";

function RootNavigator() {
  return (
    <>
      <StatusBar style="dark" backgroundColor="transparent" translucent />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: GLASS.ivory },
          headerTintColor: GLASS.text,
          headerTitleStyle: { fontWeight: "700", fontSize: 17, color: GLASS.text },
          headerShadowVisible: false,
          headerTransparent: true,
          contentStyle: { backgroundColor: GLASS.ivory },
          animation: "fade_from_bottom",
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="configure"
          options={{
            title: "Configure",
            presentation: "card",
          }}
        />
        <Stack.Screen
          name="progress"
          options={{
            title: "Processing",
            headerBackVisible: false,
          }}
        />
        <Stack.Screen
          name="result"
          options={{
            title: "Complete",
            headerBackVisible: false,
          }}
        />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AuthProvider>
          <ConversionProvider>
            <RootNavigator />
          </ConversionProvider>
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
