import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

import { LOCAL_CAPABILITIES } from "@/core/capabilities";
import {
  addLocalFavorite,
  clearLocalHistory,
  deleteLocalHistoryItem,
  listLocalFavorites,
  listLocalHistory,
  removeLocalFavorite,
} from "@/services/localDb";
import { cleanupStaleTempFiles, deleteLocalOutputFile, ensureLocalDirs } from "@/services/localStorage";
import { AUTO_CLEANUP_PREFERENCE, isPreferenceEnabled } from "@/services/preferences";
import {
  CapabilitiesResponse,
  ConversionJob,
  FavoriteItem,
  UploadedFile,
} from "@/types/api";

export interface AdvancedSettings {
  quality: number;
  width: string;
  height: string;
  resolution: string;
  aspectRatio: string;
  fps: string;
  gifDuration: string;
  gifTrimStart: string;
  gifTrimEnd: string;
  gifWidth: string;
  gifLoopCount: string;
  videoBitrateKbps: string;
  audioBitrate: string;
  sampleRate: string;
  channels: string;
}

export const DEFAULT_ADVANCED_SETTINGS: AdvancedSettings = {
  quality: 80,
  width: "",
  height: "",
  resolution: "720p",
  aspectRatio: "16:9",
  fps: "30",
  gifDuration: "60",
  gifTrimStart: "00:00:00.00",
  gifTrimEnd: "00:00:00.00",
  gifWidth: "400",
  gifLoopCount: "0",
  videoBitrateKbps: "",
  audioBitrate: "192k",
  sampleRate: "44100",
  channels: "2",
};

interface ConversionContextValue {
  capabilities: CapabilitiesResponse;
  selectedFiles: UploadedFile[];
  addSelectedFiles: (files: UploadedFile[]) => void;
  removeSelectedFile: (fileId: string) => void;
  clearSelectedFiles: () => void;
  activeJob: ConversionJob | null;
  setActiveJob: (job: ConversionJob | null) => void;
  history: ConversionJob[];
  refreshHistory: () => Promise<void>;
  deleteJob: (jobId: string) => Promise<void>;
  clearAllHistory: () => Promise<void>;
  favorites: FavoriteItem[];
  toggleFavorite: (item: FavoriteItem) => Promise<void>;
  isFavorite: (key: string) => boolean;
  refreshCapabilities: () => Promise<void>;
  presetFilterSource: string | null;
  presetFilterTarget: string | null;
  setPresetShortcut: (source: string | null, target: string | null) => void;
  advancedSettings: AdvancedSettings;
  setAdvancedSettings: (patch: Partial<AdvancedSettings>) => void;
}

const ConversionContext = createContext<ConversionContextValue | null>(null);

export function ConversionProvider({ children }: { children: React.ReactNode }) {
  const [capabilities, setCapabilities] = useState<CapabilitiesResponse>(LOCAL_CAPABILITIES);
  const [selectedFiles, setSelectedFiles] = useState<UploadedFile[]>([]);
  const [activeJob, setActiveJob] = useState<ConversionJob | null>(null);
  const [history, setHistory] = useState<ConversionJob[]>([]);
  const [favorites, setFavorites] = useState<FavoriteItem[]>([]);
  const [presetFilterSource, setPresetFilterSource] = useState<string | null>(null);
  const [presetFilterTarget, setPresetFilterTarget] = useState<string | null>(null);
  const [advancedSettings, setAdvancedSettingsState] = useState<AdvancedSettings>(DEFAULT_ADVANCED_SETTINGS);

  const setAdvancedSettings = (patch: Partial<AdvancedSettings>) => {
    setAdvancedSettingsState((prev) => ({ ...prev, ...patch }));
  };

  const refreshCapabilities = useCallback(async () => {
    setCapabilities(LOCAL_CAPABILITIES);
  }, []);

  const refreshHistory = useCallback(async () => {
    const items = await listLocalHistory();
    setHistory(items);
  }, []);

  const refreshFavorites = useCallback(async () => {
    setFavorites(await listLocalFavorites());
  }, []);

  useEffect(() => {
    (async () => {
      try {
        await ensureLocalDirs();
        if (await isPreferenceEnabled(AUTO_CLEANUP_PREFERENCE)) {
          await cleanupStaleTempFiles();
        }
        await Promise.all([
          refreshCapabilities(),
          refreshHistory(),
          refreshFavorites(),
        ]);
      } catch {
        // avoid unhandled rejection during startup initialization
      }
    })();
  }, []);

  const addSelectedFiles = (files: UploadedFile[]) => {
    setSelectedFiles((prev) => {
      const existing = new Set(prev.map((f) => f.id));
      return [...prev, ...files.filter((f) => !existing.has(f.id))];
    });
  };

  const removeSelectedFile = (fileId: string) => {
    setSelectedFiles((prev) => prev.filter((f) => f.id !== fileId));
  };

  const clearSelectedFiles = () => setSelectedFiles([]);

  const deleteJob = async (jobId: string) => {
    const outUri = await deleteLocalHistoryItem(jobId);
    await deleteLocalOutputFile(outUri);
    await refreshHistory();
  };

  const clearAllHistory = async () => {
    const outputUris = await clearLocalHistory();
    for (const uri of outputUris) {
      await deleteLocalOutputFile(uri);
    }
    await refreshHistory();
  };

  const isFavorite = (key: string) => favorites.some((f) => f.favorite_key === key);

  const toggleFavorite = async (item: FavoriteItem) => {
    const currentlyFav = isFavorite(item.favorite_key);
    if (currentlyFav) {
      setFavorites((prev) => prev.filter((f) => f.favorite_key !== item.favorite_key));
      await removeLocalFavorite(item.favorite_key);
    } else {
      setFavorites((prev) => [item, ...prev]);
      await addLocalFavorite(item);
    }
  };

  const setPresetShortcut = (source: string | null, target: string | null) => {
    setPresetFilterSource(source);
    setPresetFilterTarget(target);
  };

  return (
    <ConversionContext.Provider
      value={{
        capabilities,
        selectedFiles,
        addSelectedFiles,
        removeSelectedFile,
        clearSelectedFiles,
        activeJob,
        setActiveJob,
        history,
        refreshHistory,
        deleteJob,
        clearAllHistory,
        favorites,
        toggleFavorite,
        isFavorite,
        refreshCapabilities,
        presetFilterSource,
        presetFilterTarget,
        setPresetShortcut,
        advancedSettings,
        setAdvancedSettings,
      }}
    >
      {children}
    </ConversionContext.Provider>
  );
}

export function useConversion(): ConversionContextValue {
  const ctx = useContext(ConversionContext);
  if (!ctx) throw new Error("useConversion must be used inside ConversionProvider");
  return ctx;
}
