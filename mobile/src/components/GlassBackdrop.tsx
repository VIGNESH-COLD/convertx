import React, { useEffect } from "react";
import { Dimensions, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Defs, RadialGradient, Rect, Stop } from "react-native-svg";

import { GLASS } from "@/theme/glass";

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get("window");

/**
 * Full-screen Warm Ivory ambient backdrop featuring soft blurred emerald &
 * peach/orange organic light orbs. Positioned behind all glass layers.
 */
export function GlassBackdrop({ children }: { children?: React.ReactNode }) {
  const driftA = useSharedValue(0);
  const driftB = useSharedValue(0);

  useEffect(() => {
    driftA.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 9000, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 9000, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      false
    );
    driftB.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 11000, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 11000, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      false
    );
  }, []);

  const orbAStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: driftA.value * 18 - 9 },
      { translateY: driftA.value * 14 - 7 },
    ],
  }));

  const orbBStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: -driftB.value * 16 + 8 },
      { translateY: driftB.value * 20 - 10 },
    ],
  }));

  const orbSize = Math.max(SCREEN_W, 380) * 1.15;

  return (
    <View style={styles.root}>
      {/* Static warm ivory-to-beige wash */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%" viewBox={`0 0 ${SCREEN_W} ${SCREEN_H}`} preserveAspectRatio="xMidYMid slice">
          <Defs>
            <RadialGradient id="baseWarm" cx="50%" cy="30%" r="85%">
              <Stop offset="0%" stopColor={GLASS.cream} stopOpacity="1" />
              <Stop offset="55%" stopColor={GLASS.ivory} stopOpacity="1" />
              <Stop offset="100%" stopColor={GLASS.beige} stopOpacity="1" />
            </RadialGradient>
            <RadialGradient id="centerGlow" cx="72%" cy="62%" r="48%">
              <Stop offset="0%" stopColor={GLASS.peach} stopOpacity="0.45" />
              <Stop offset="100%" stopColor={GLASS.peach} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width={SCREEN_W} height={SCREEN_H} fill="url(#baseWarm)" />
          <Rect x="0" y="0" width={SCREEN_W} height={SCREEN_H} fill="url(#centerGlow)" />
        </Svg>
      </View>

      {/* Top-left floating Emerald ambient light orb */}
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: "absolute",
            top: -orbSize * 0.42,
            left: -orbSize * 0.28,
            width: orbSize,
            height: orbSize,
          },
          orbAStyle,
        ]}
      >
        <Svg width={orbSize} height={orbSize} viewBox="0 0 400 400">
          <Defs>
            <RadialGradient id="emeraldOrb" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor={GLASS.emerald} stopOpacity="0.22" />
              <Stop offset="42%" stopColor={GLASS.softGreen} stopOpacity="0.28" />
              <Stop offset="78%" stopColor={GLASS.softGreen} stopOpacity="0.06" />
              <Stop offset="100%" stopColor={GLASS.softGreen} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx="200" cy="200" r="200" fill="url(#emeraldOrb)" />
        </Svg>
      </Animated.View>

      {/* Mid-right floating Warm Peach/Orange ambient light orb */}
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: "absolute",
            top: SCREEN_H * 0.18,
            right: -orbSize * 0.36,
            width: orbSize * 0.92,
            height: orbSize * 0.92,
          },
          orbBStyle,
        ]}
      >
        <Svg width={orbSize * 0.92} height={orbSize * 0.92} viewBox="0 0 400 400">
          <Defs>
            <RadialGradient id="peachOrb" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor={GLASS.orange} stopOpacity="0.22" />
              <Stop offset="46%" stopColor={GLASS.peach} stopOpacity="0.34" />
              <Stop offset="80%" stopColor={GLASS.peach} stopOpacity="0.06" />
              <Stop offset="100%" stopColor={GLASS.peach} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx="200" cy="200" r="200" fill="url(#peachOrb)" />
        </Svg>
      </Animated.View>

      {/* Lower-left soft green ground reflection */}
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          bottom: -orbSize * 0.34,
          left: -orbSize * 0.22,
          width: orbSize * 0.85,
          height: orbSize * 0.85,
        }}
      >
        <Svg width={orbSize * 0.85} height={orbSize * 0.85} viewBox="0 0 400 400">
          <Defs>
            <RadialGradient id="lowGreenOrb" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor={GLASS.softGreen} stopOpacity="0.36" />
              <Stop offset="58%" stopColor={GLASS.softGreen} stopOpacity="0.10" />
              <Stop offset="100%" stopColor={GLASS.softGreen} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx="200" cy="200" r="200" fill="url(#lowGreenOrb)" />
        </Svg>
      </View>

      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: GLASS.ivory,
  },
});
