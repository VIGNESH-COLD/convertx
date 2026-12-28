import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";

import { FormatBadge, ProgressRing } from "@/components/Brand";
import { AppButton, Card } from "@/components/UI";
import { useConversion } from "@/context/ConversionContext";
import { useTheme } from "@/context/ThemeContext";
import {
  cancelLocalJob,
  getLocalJobStatus,
  subscribeLocalJobProgress,
} from "@/services/localJobManager";
import { FONT, SPACE } from "@/theme/design";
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
    setProgress(activeJob.progress ?? 0);
    setStatus(activeJob.status ?? "queued");
    setMessage(activeJob.message ?? "Starting conversion...");
    setEta(activeJob.eta_seconds);
    setErrorMsg(activeJob.error_message ?? null);

    if (activeJob.status === "failed" || activeJob.status === "cancelled") return;

    let active = true;
    const unsubscribe = subscribeLocalJobProgress(activeJob.id, async (update) => {
      if (!active) return;
      setProgress(update.progress ?? 0);
      setStatus(update.status);
      if (update.message) setMessage(update.message);
      setEta(update.eta_seconds);

      if (update.status === "completed") {
        let nextJob: typeof activeJob = {
          ...activeJob,
          status: "completed",
          progress: 100,
          output_file_id: update.output_file_id,
          output_filename: update.output_filename,
          output_size_bytes: update.output_size_bytes,
        };
        try {
          const fresh = await getLocalJobStatus(activeJob.id);
          if (fresh) nextJob = fresh;
        } catch {
          // keep fallback job built from progress update
        }
        if (!active) return;
        setActiveJob(nextJob);
        void refreshHistory();
        router.replace("/result");
      } else if (update.status === "failed") {
        setErrorMsg(update.error_message || update.message || "Conversion failed.");
        void refreshHistory();
      } else if (update.status === "cancelled") {
        setErrorMsg(null);
        setMessage("Conversion cancelled.");
        void refreshHistory();
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [activeJob?.id]);

  const handleCancel = async () => {
    if (!activeJob) return;
    try {
      await cancelLocalJob(activeJob.id);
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
        backgroundColor: colors.bg,
        paddingHorizontal: SPACE.pageX,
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
          style={{ fontFamily: FONT.extrabold, fontSize: 16, color: colors.text, textAlign: "center" }}
          numberOfLines={2}
        >
          {activeJob.source_filename}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <FormatBadge format={activeJob.source_format} size="md" />
          <Feather name="arrow-right" size={14} color={colors.acc} />
          <FormatBadge format={activeJob.target_format} size="md" />
        </View>
        <Card variant="soft" padding={12} style={{ width: "100%", alignItems: "center", gap: 3 }}>
          <Text
            style={{
              fontFamily: FONT.semibold,
              color: colors.acc,
              fontSize: 13,
              textAlign: "center",
            }}
          >
            {errorMsg || message}
          </Text>
        </Card>
      </Card>

      {status === "failed" || status === "cancelled" ? (
        <AppButton
          label="Try another file"
          onPress={() => router.replace("/(tabs)/convert")}
          style={{ width: "100%" }}
        />
      ) : (
        <AppButton
          label="Cancel conversion"
          variant="chip"
          onPress={handleCancel}
          style={{ width: "100%" }}
        />
      )}
    </View>
  );
}
