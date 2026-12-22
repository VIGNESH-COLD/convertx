import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { Text, TouchableOpacity, View } from "react-native";

import { FormatBadge, ProgressRing } from "@/components/Brand";
import { useConversion } from "@/context/ConversionContext";
import { useTheme } from "@/context/ThemeContext";
import { cancelJob, getJobStatus } from "@/services/api";
import { subscribeJobProgress } from "@/services/ws";
import { formatEta } from "@/utils/format";

export default function ProgressScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { activeJob, setActiveJob, refreshHistory } = useConversion();

  const [progress, setProgress] = useState(activeJob?.progress ?? 0);
  const [status, setStatus] = useState(activeJob?.status ?? "queued");
  const [message, setMessage] = useState(activeJob?.message ?? "Starting conversion...");
  const [eta, setEta] = useState<number | null | undefined>(activeJob?.eta_seconds);
  const [errorMsg, setErrorMsg] = useState<string | null>(activeJob?.error_message ?? null);

  useEffect(() => {
    if (!activeJob) {
      router.replace("/(tabs)");
      return;
    }

    const unsubscribe = subscribeJobProgress(activeJob.id, async (update) => {
      setProgress(update.progress ?? 0);
      setStatus(update.status);
      if (update.message) setMessage(update.message);
      setEta(update.eta_seconds);

      if (update.status === "completed") {
        try {
          const fresh = await getJobStatus(activeJob.id);
          setActiveJob(fresh);
        } catch {
          setActiveJob({
            ...activeJob,
            status: "completed",
            progress: 100,
            output_file_id: update.output_file_id,
            output_filename: update.output_filename,
            output_size_bytes: update.output_size_bytes,
          });
        }
        refreshHistory();
        router.replace("/result");
      } else if (update.status === "failed") {
        setErrorMsg(update.error_message || update.message || "Conversion failed.");
        refreshHistory();
      } else if (update.status === "cancelled") {
        setMessage("Conversion cancelled.");
        refreshHistory();
      }
    });

    return () => unsubscribe();
  }, [activeJob?.id]);

  const handleCancel = async () => {
    if (!activeJob) return;
    try {
      await cancelJob(activeJob.id);
    } catch {
      // ignore
    }
    router.replace("/(tabs)/convert");
  };

  if (!activeJob) return null;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, padding: 24, justifyContent: "center", alignItems: "center", gap: 22 }}>
      <ProgressRing
        progress={status === "failed" ? 0 : progress}
        label={status === "failed" ? "Failed" : formatEta(eta) || status}
      />

      <View style={{ alignItems: "center", gap: 8 }}>
        <Text style={{ fontSize: 18, fontWeight: "800", color: colors.text, textAlign: "center" }} numberOfLines={2}>
          {activeJob.source_filename}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <FormatBadge format={activeJob.source_format} />
          <Feather name="arrow-right" size={16} color={colors.muted} />
          <FormatBadge format={activeJob.target_format} category="image" />
        </View>
      </View>

      <View
        style={{
          backgroundColor: colors.card,
          borderRadius: 16,
          borderWidth: 1,
          borderColor: status === "failed" ? colors.danger : colors.border,
          padding: 16,
          width: "100%",
          alignItems: "center",
          gap: 6,
        }}
      >
        <Text
          style={{
            color: status === "failed" ? colors.danger : colors.text,
            fontSize: 14,
            fontWeight: "600",
            textAlign: "center",
          }}
        >
          {errorMsg || message}
        </Text>
        {status === "processing" ? (
          <Text style={{ color: colors.muted, fontSize: 12 }}>Real-time WebSocket progress active</Text>
        ) : null}
      </View>

      {status === "failed" || status === "cancelled" ? (
        <TouchableOpacity
          onPress={() => router.replace("/(tabs)/convert")}
          style={{
            backgroundColor: colors.primary,
            borderRadius: 14,
            paddingHorizontal: 28,
            paddingVertical: 14,
          }}
        >
          <Text style={{ color: "#FFFFFF", fontWeight: "700", fontSize: 15 }}>Try Another File</Text>
        </TouchableOpacity>
      ) : (
        <TouchableOpacity
          onPress={handleCancel}
          style={{
            borderRadius: 14,
            borderWidth: 1.5,
            borderColor: colors.danger,
            paddingHorizontal: 28,
            paddingVertical: 12,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Feather name="x-circle" size={17} color={colors.danger} />
          <Text style={{ color: colors.danger, fontWeight: "700", fontSize: 14 }}>Cancel Conversion</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}
