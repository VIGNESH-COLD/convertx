import * as Haptics from "expo-haptics";
import { Tabs } from "expo-router";
import React from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";

import { useTheme } from "@/context/ThemeContext";
import { FONT, RADIUS } from "@/theme/design";

/**
 * Exact 4-tab SVG paths from ConvertX_redesign-project Main.dc.html
 */
const TAB_CONFIG: Record<string, { label: string; path: string }> = {
  index: { label: "Home", path: "M4 11l8-7 8 7v9H4z" },
  tools: { label: "Tools", path: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" },
  history: { label: "History", path: "M12 7v5l3 2M21 12a9 9 0 11-18 0 9 9 0 0118 0" },
  settings: { label: "Settings", path: "M4 7h16M4 17h16M9 4v6M15 14v6" },
};

function ConvertXTabBar({
  state,
  navigation,
}: {
  state: { routes: Array<{ key: string; name: string }>; index: number };
  navigation: { emit: (e: any) => any; navigate: (name: string) => void };
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const visibleRoutes = state.routes.filter((r) => Boolean(TAB_CONFIG[r.name]));
  const currentRouteName = state.routes[state.index]?.name;

  return (
    <View
      style={{
        backgroundColor: colors.card,
        borderTopWidth: 1,
        borderTopColor: colors.line,
        paddingHorizontal: 8,
        paddingTop: 8,
        paddingBottom: Math.max(8, insets.bottom),
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "stretch" }}>
        {visibleRoutes.map((route) => {
          const conf = TAB_CONFIG[route.name];
          const isFocused =
            currentRouteName === route.name ||
            (currentRouteName === "convert" && route.name === "index");

          const onPress = () => {
            if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
            const event = navigation.emit({
              type: "tabPress",
              target: route.key,
              canPreventDefault: true,
            });
            if (currentRouteName !== route.name && !event.defaultPrevented) {
              navigation.navigate(route.name);
            }
          };

          const fg = isFocused ? colors.acc : colors.mute;

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              accessibilityRole="tab"
              accessibilityLabel={conf.label}
              accessibilityState={{ selected: isFocused }}
              style={{
                flex: 1,
                minHeight: 44,
                alignItems: "center",
                justifyContent: "center",
                gap: 3,
                padding: 5,
                borderRadius: RADIUS.navItem,
                backgroundColor: isFocused ? colors.soft : "transparent",
              }}
            >
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                <Path
                  d={conf.path}
                  stroke={fg}
                  strokeWidth={1.8}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
              <Text
                style={{
                  fontFamily: FONT.semibold,
                  fontSize: 12,
                  lineHeight: 15,
                  color: fg,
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
  const { colors } = useTheme();
  return (
    <Tabs
      tabBar={(props) => <ConvertXTabBar state={props.state} navigation={props.navigation} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.bg },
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
