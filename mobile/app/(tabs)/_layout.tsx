import { Feather } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import * as Haptics from "expo-haptics";
import { Tabs } from "expo-router";
import React from "react";
import { Platform, StyleSheet, Text, TouchableOpacity, View, ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GLASS, GLASS_SHADOW } from "@/theme/glass";

const TAB_CONFIG: Record<string, { label: string; icon: keyof typeof Feather.glyphMap }> = {
  index: { label: "Home", icon: "home" },
  tools: { label: "Tools", icon: "grid" },
  history: { label: "History", icon: "clock" },
  settings: { label: "Settings", icon: "settings" },
};

function FloatingTabItem({
  focused,
  label,
  icon,
  onPress,
}: {
  focused: boolean;
  label: string;
  icon: keyof typeof Feather.glyphMap;
  onPress: () => void;
}) {
  const scale = useSharedValue(1);
  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPressIn={() => {
        scale.value = withSpring(0.92, { damping: 15, stiffness: 320 });
      }}
      onPressOut={() => {
        scale.value = withSpring(1, { damping: 15, stiffness: 320 });
      }}
      onPress={() => {
        if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      style={{ flex: 1, alignItems: "center", justifyContent: "center" }}
    >
      <Animated.View
        style={[
          animStyle,
          {
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: focused ? 6 : 0,
            paddingHorizontal: focused ? 14 : 10,
            paddingVertical: 9,
            borderRadius: GLASS.radiusPill,
            backgroundColor: focused ? "rgba(22, 134, 91, 0.14)" : "transparent",
            borderWidth: focused ? 1 : 0,
            borderColor: focused ? GLASS.emeraldBorder : "transparent",
          },
        ]}
      >
        <Feather name={icon} size={19} color={focused ? GLASS.emerald : GLASS.textSecondary} />
        {focused ? (
          <Text
            numberOfLines={1}
            style={{
              fontSize: 12,
              fontWeight: "700",
              color: GLASS.emeraldDeep,
            }}
          >
            {label}
          </Text>
        ) : null}
      </Animated.View>
    </TouchableOpacity>
  );
}

function GlassFloatingTabBar({
  state,
  navigation,
}: {
  state: { routes: Array<{ key: string; name: string }>; index: number };
  navigation: { emit: (e: any) => any; navigate: (name: string) => void };
}) {
  const insets = useSafeAreaInsets();
  const visibleRoutes = state.routes.filter((r) => Boolean(TAB_CONFIG[r.name]));
  const bottomOffset = Math.max(insets.bottom, 12);

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        left: 18,
        right: 18,
        bottom: bottomOffset,
      }}
    >
      <View
        style={[
          GLASS_SHADOW.float,
          {
            borderRadius: GLASS.radiusPill,
            overflow: "hidden",
            borderWidth: 1,
            borderColor: GLASS.borderStrong,
            backgroundColor: GLASS.surfaceNav,
          },
          Platform.OS === "web"
            ? ({
                backdropFilter: "blur(26px) saturate(160%)",
                WebkitBackdropFilter: "blur(26px) saturate(160%)",
              } as ViewStyle)
            : undefined,
        ]}
      >
        {Platform.OS !== "web" ? (
          <BlurView
            intensity={36}
            tint="light"
            style={StyleSheet.absoluteFill}
            experimentalBlurMethod={Platform.OS === "android" ? "none" : undefined}
          />
        ) : null}
        {/* Top glass rim highlight */}
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: 0,
            left: 28,
            right: 28,
            height: 1,
            backgroundColor: GLASS.highlightEdge,
          }}
        />
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 8,
            paddingVertical: 7,
          }}
        >
          {visibleRoutes.map((route) => {
            const conf = TAB_CONFIG[route.name];
            const isFocused = state.routes[state.index]?.key === route.key;
            const onPress = () => {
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
              <FloatingTabItem
                key={route.key}
                focused={isFocused}
                label={conf.label}
                icon={conf.icon}
                onPress={onPress}
              />
            );
          })}
        </View>
      </View>
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <GlassFloatingTabBar state={props.state} navigation={props.navigation} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: GLASS.ivory },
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
