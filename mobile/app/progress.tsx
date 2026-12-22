import { Feather } from "@expo/vector-icons";
import { useHeaderHeight } from "@react-navigation/elements";
import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";

import { FormatBadge, ProgressRing } from "@/components/Brand";
import { GlassBackdrop } from "@/components/GlassBackdrop";
import { GlassButton, GlassCard } from "@/components/GlassUI";
import { useConversion } from "@/context/ConversionContext";
import { cancelJob, getJobStatus } from "@/services/api";
import { subscribeJobProgress } from "@/services/ws";
import { GLASS } from "@/theme/glass";
import { formatEta } from "@/utils/format";

export default function ProgressScreen() {
  const router = useRouter();
  const headerHeight = useHeaderHeight();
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
    <GlassBackdrop>
      <View
        style={{
          flex: 1,
          paddingHorizontal: 24,
          paddingTop: headerHeight + 16,
          paddingBottom: 32,
          justifyContent: "center",
          alignItems: "center",
          gap: 24,
        }}
      >
        <ProgressRing
          progress={status === "failed" ? 0 : progress}
          label={status === "failed" ? "Failed" : formatEta(eta) || status}
        />

        {/* Floating Glass Conversion Details Panel */}
        <GlassCard tier="hero" blur blurIntensity={26} radius={GLASS.radiusXl} padding={20} style={{ width: "100%" }}>
          <View style={{ alignItems: "center", gap: 12 }}>
            <Text style={{ fontSize: 18, fontWeight: "800", color: GLASS.text, textAlign: "center" }} numberOfLines={2}>
              {activeJob.source_filename}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <FormatBadge format={activeJob.source_format} size="md" />
              <Feather name="arrow-right" size={16} color={GLASS.emerald} />
              <FormatBadge format={activeJob.target_format} category="image" size="md" />
            </View>
            <View
              style={{
                width: "100%",
                backgroundColor: status === "failed" ? GLASS.dangerMist : GLASS.emeraldMist,
                borderRadius: GLASS.radiusMd,
                borderWidth: 1,
                borderColor: status === "failed" ? GLASS.dangerBorder : GLASS.emeraldBorder,
                padding: 13,
                alignItems: "center",
                gap: 4,
              }}
            >
              <Text
                style={{
                  color: status === "failed" ? GLASS.danger : GLASS.emeraldDeep,
                  fontSize: 13,
                  fontWeight: "700",
                  textAlign: "center",
                }}
              >
                {errorMsg || message}
              </Text>
              {status === "processing" ? (
                <Text style={{ color: GLASS.textSecondary, fontSize: 11 }}>
                  Live conversion telemetry active
                </Text>
              ) : null}
            </View>
          </View>
        </GlassCard>

        {status === "failed" || status === "cancelled" ? (
          <GlassButton
            label="Try Another File"
            icon="refresh-cw"
            variant="primary"
            onPress={() => router.replace("/(tabs)/convert")}
            style={{ width: "100%" }}
          />
        ) : (
          <GlassButton
            label="Cancel Conversion"
            icon="x-circle"
            variant="danger"
            onPress={handleCancel}
            style={{ width: "100%" }}
          />
        )}
      </View>
    </GlassBackdrop>
  );
}
