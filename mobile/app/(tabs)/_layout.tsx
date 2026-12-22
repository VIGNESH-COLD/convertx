import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { Tabs } from "expo-router";
import React from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { COLORS, FONT } from "@/theme/design";

const TAB_CONFIG: Record<string, { label: string; icon: keyof typeof Feather.glyphMap }> = {
  index: { label: "Home", icon: "home" },
  tools: { label: "Tools", icon: "grid" },
  history: { label: "History", icon: "clock" },
  settings: { label: "Settings", icon: "settings" },
};

/**
 * Docked bottom navigation bar matching `.n` and `.on` from ConvertX_UI_redesign.html:
 * 68px height, white surface, 1px top border #DFE6E2, 3px top active bar #0F6B4A.
 */
function ConvertXTabBar({
  state,
  navigation,
}: {
  state: { routes: Array<{ key: string; name: string }>; index: number };
  navigation: { emit: (e: any) => any; navigate: (name: string) => void };
}) {
  const insets = useSafeAreaInsets();
  const visibleRoutes = state.routes.filter((r) => Boolean(TAB_CONFIG[r.name]));

  return (
    <View
      style={{
        backgroundColor: COLORS.surface,
        borderTopWidth: 1,
        borderTopColor: COLORS.border,
        paddingBottom: insets.bottom,
      }}
    >
      <View
        style={{
          height: 68,
          flexDirection: "row",
          alignItems: "stretch",
        }}
      >
        {visibleRoutes.map((route) => {
          const conf = TAB_CONFIG[route.name];
          const isFocused = state.routes[state.index]?.key === route.key;
          const onPress = () => {
            if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
            const event = navigation.emit({
              type: "tabPress",
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              navigation.navigate(route.name);
            }
          };

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              accessibilityRole="tab"
              accessibilityState={{ selected: isFocused }}
              style={{
                flex: 1,
                alignItems: "center",
                justifyContent: "center",
                gap: 4,
              }}
            >
              {/* Exact 3px top active bar matching `box-shadow: inset 0 3px #0F6B4A` */}
              {isFocused ? (
                <View
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    right: 0,
                    height: 3,
                    backgroundColor: COLORS.primary,
                  }}
                />
              ) : null}
              <Feather
                name={conf.icon}
                size={18}
                color={isFocused ? COLORS.primary : COLORS.muted}
              />
              <Text
                style={{
                  fontFamily: FONT.semibold,
                  fontSize: 13,
                  lineHeight: 16,
                  color: isFocused ? COLORS.primary : COLORS.muted,
                }}
              >
                {conf.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <ConvertXTabBar state={props.state} navigation={props.navigation} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: COLORS.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Home" }} />
      <Tabs.Screen name="convert" options={{ href: null, title: "Convert" }} />
      <Tabs.Screen name="tools" options={{ title: "Tools" }} />
      <Tabs.Screen name="history" options={{ title: "History" }} />
      <Tabs.Screen name="settings" options={{ title: "Settings" }} />
    </Tabs>
  );
}
