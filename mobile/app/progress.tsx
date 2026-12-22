import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";

import { FormatBadge, ProgressRing } from "@/components/Brand";
import { AppButton, Card } from "@/components/UI";
import { useConversion } from "@/context/ConversionContext";
import { cancelJob, getJobStatus } from "@/services/api";
import { subscribeJobProgress } from "@/services/ws";
import { COLORS, FONT, SPACE } from "@/theme/design";
import { formatEta } from "@/utils/format";

export default function ProgressScreen() {
  const router = useRouter();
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
    <View
      style={{
        flex: 1,
        backgroundColor: COLORS.bg,
        paddingHorizontal: SPACE.screenX,
        paddingBottom: 32,
        justifyContent: "center",
        alignItems: "center",
        gap: 20,
      }}
    >
      <ProgressRing
        progress={status === "failed" ? 0 : progress}
        label={status === "failed" ? "Failed" : formatEta(eta) || status}
      />

      <Card padding={18} style={{ width: "100%", alignItems: "center", gap: 12 }}>
        <Text
          style={{ fontFamily: FONT.bold, fontSize: 16, color: COLORS.text, textAlign: "center" }}
          numberOfLines={2}
        >
          {activeJob.source_filename}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <FormatBadge format={activeJob.source_format} size="md" />
          <Feather name="arrow-right" size={14} color={COLORS.primary} />
          <FormatBadge format={activeJob.target_format} size="md" />
        </View>
        <Card
          variant={status === "failed" ? "danger" : "soft"}
          padding={12}
          style={{ width: "100%", alignItems: "center", gap: 3 }}
        >
          <Text
            style={{
              fontFamily: FONT.semibold,
              color: status === "failed" ? COLORS.danger : COLORS.primary,
              fontSize: 13,
              textAlign: "center",
            }}
          >
            {errorMsg || message}
          </Text>
          {status === "processing" ? (
            <Text style={{ fontFamily: FONT.regular, color: COLORS.muted, fontSize: 12 }}>
              Live conversion progress
            </Text>
          ) : null}
        </Card>
      </Card>

      {status === "failed" || status === "cancelled" ? (
        <AppButton
          label="Try another file"
          variant="primary"
          onPress={() => router.replace("/(tabs)/convert")}
          style={{ width: "100%" }}
        />
      ) : (
        <AppButton
          label="Cancel conversion"
          variant="danger"
          onPress={handleCancel}
          style={{ width: "100%" }}
        />
      )}
    </View>
  );
}
