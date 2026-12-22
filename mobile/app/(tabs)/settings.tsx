import { Feather } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import { ScrollView, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useAuth } from "@/context/AuthContext";
import { useConversion } from "@/context/ConversionContext";
import { useTheme } from "@/context/ThemeContext";
import { checkHealth, getApiBaseUrl, setApiBaseUrl } from "@/services/api";

export default function SettingsScreen() {
  const { mode, setMode, colors } = useTheme();
  const { user, signOut } = useAuth();
  const { refreshCapabilities } = useConversion();

  const [apiUrl, setApiUrl] = useState("");
  const [savedNotice, setSavedNotice] = useState("");
  const [engines, setEngines] = useState<Record<string, boolean>>({});
  const [storageBackend, setStorageBackend] = useState("—");

  useEffect(() => {
    getApiBaseUrl().then(setApiUrl);
    checkHealth()
      .then((h) => {
        setEngines(h.engines || {});
        setStorageBackend(h.storage_backend || "local");
      })
      .catch(() => {});
  }, []);

  const handleSaveUrl = async () => {
    await setApiBaseUrl(apiUrl);
    await refreshCapabilities();
    try {
      const h = await checkHealth();
      setEngines(h.engines || {});
      setStorageBackend(h.storage_backend || "local");
      setSavedNotice("Connected successfully!");
    } catch {
      setSavedNotice("Saved, but server is currently unreachable.");
    }
    setTimeout(() => setSavedNotice(""), 3000);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={["top"]}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 18, paddingBottom: 40 }}>
        <Text style={{ fontSize: 24, fontWeight: "800", color: colors.text }}>Settings</Text>

        {/* Appearance */}
        <View style={{ backgroundColor: colors.card, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 12 }}>
          <Text style={{ fontSize: 15, fontWeight: "700", color: colors.text }}>Appearance</Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {(["light", "dark", "system"] as const).map((m) => {
              const active = mode === m;
              return (
                <TouchableOpacity
                  key={m}
                  onPress={() => setMode(m)}
                  style={{
                    flex: 1,
                    paddingVertical: 10,
                    borderRadius: 12,
                    backgroundColor: active ? colors.primary : colors.elevated,
                    alignItems: "center",
                    flexDirection: "row",
                    justifyContent: "center",
                    gap: 6,
                  }}
                >
                  <Feather
                    name={m === "light" ? "sun" : m === "dark" ? "moon" : "smartphone"}
                    size={14}
                    color={active ? "#FFF" : colors.text}
                  />
                  <Text style={{ color: active ? "#FFF" : colors.text, fontWeight: "600", textTransform: "capitalize" }}>
                    {m}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Backend Endpoint */}
        <View style={{ backgroundColor: colors.card, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 10 }}>
          <Text style={{ fontSize: 15, fontWeight: "700", color: colors.text }}>Backend Server URL</Text>
          <TextInput
            value={apiUrl}
            onChangeText={setApiUrl}
            autoCapitalize="none"
            placeholder="http://localhost:8000"
            placeholderTextColor={colors.muted}
            style={{
              backgroundColor: colors.elevated,
              borderRadius: 12,
              padding: 12,
              color: colors.text,
              fontSize: 13,
            }}
          />
          <TouchableOpacity
            onPress={handleSaveUrl}
            style={{ backgroundColor: colors.primary, borderRadius: 12, paddingVertical: 11, alignItems: "center" }}
          >
            <Text style={{ color: "#FFF", fontWeight: "700" }}>Save & Test Connection</Text>
          </TouchableOpacity>
          {savedNotice ? <Text style={{ fontSize: 12, color: colors.secondary }}>{savedNotice}</Text> : null}
        </View>

        {/* Conversion Engines Health */}
        <View style={{ backgroundColor: colors.card, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 10 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={{ fontSize: 15, fontWeight: "700", color: colors.text }}>Backend Engines</Text>
            <Text style={{ fontSize: 11, color: colors.muted }}>Storage: {storageBackend.toUpperCase()}</Text>
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {Object.entries(engines).map(([name, ok]) => (
              <View
                key={name}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  borderRadius: 99,
                  backgroundColor: ok ? "#00C2A81A" : "#EF44441A",
                }}
              >
                <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: ok ? "#00C2A8" : "#EF4444" }} />
                <Text style={{ fontSize: 11, fontWeight: "600", color: ok ? "#00C2A8" : "#EF4444" }}>{name}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* Account */}
        <View style={{ backgroundColor: colors.card, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 10 }}>
          <Text style={{ fontSize: 15, fontWeight: "700", color: colors.text }}>Account</Text>
          <Text style={{ fontSize: 13, color: colors.muted }}>
            {user?.email || `Guest Session (${user?.id?.slice(0, 14) || "local"})`} • Provider: {user?.provider || "guest"}
          </Text>
          <TouchableOpacity
            onPress={signOut}
            style={{ backgroundColor: colors.elevated, borderRadius: 12, paddingVertical: 11, alignItems: "center" }}
          >
            <Text style={{ color: colors.text, fontWeight: "600" }}>Reset Guest Session</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
