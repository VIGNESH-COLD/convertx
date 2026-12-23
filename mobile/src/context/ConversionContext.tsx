import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

import { LOCAL_CAPABILITIES } from "@/core/capabilities";
import {
  addFavorite as apiAddFavorite,
  clearHistory as apiClearHistory,
  deleteHistoryItem as apiDeleteHistoryItem,
  getCapabilities as apiGetCapabilities,
  getFavorites as apiGetFavorites,
  getHistory as apiGetHistory,
  removeFavorite as apiRemoveFavorite,
} from "@/services/api";
import {
  addLocalFavorite,
  clearLocalHistory,
  deleteLocalHistoryItem,
  listLocalFavorites,
  listLocalHistory,
  removeLocalFavorite,
} from "@/services/localDb";
import { cleanupStaleTempFiles, deleteLocalOutputFile, ensureLocalDirs } from "@/services/localStorage";
import {
  CapabilitiesResponse,
  ConversionJob,
  FavoriteItem,
  UploadedFile,
} from "@/types/api";

export type EngineMode = "local" | "cloud";
const ENGINE_MODE_KEY = "convertx_engine_mode";

export interface AdvancedSettings {
  quality: number;
  width: string;
  height: string;
  resolution: string;
  aspectRatio: string;
  fps: string;
  gifDuration: string;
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
  gifDuration: "10",
  videoBitrateKbps: "",
  audioBitrate: "192k",
  sampleRate: "44100",
  channels: "2",
};

interface ConversionContextValue {
  engineMode: EngineMode;
  setEngineMode: (mode: EngineMode) => Promise<void>;
  capabilities: CapabilitiesResponse;
  apiOnline: boolean;
  selectedFiles: UploadedFile[];
  addSelectedFiles: (files: UploadedFile[]) => void;
  removeSelectedFile: (fileId: string) => void;
  clearSelectedFiles: () => void;
  activeJob: ConversionJob | null;
  setActiveJob: (job: ConversionJob | null) => void;
  history: ConversionJob[];
  refreshHistory: (status?: string, q?: string) => Promise<void>;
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
  const [engineMode, setEngineModeState] = useState<EngineMode>("local");
  const [capabilities, setCapabilities] = useState<CapabilitiesResponse>(LOCAL_CAPABILITIES);
  const [apiOnline, setApiOnline] = useState(true);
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

  const refreshCapabilities = useCallback(async (modeOverride?: EngineMode) => {
    const mode = modeOverride ?? engineMode;
    if (mode === "local") {
      setCapabilities(LOCAL_CAPABILITIES);
      setApiOnline(true);
      return;
    }
    try {
      const data = await apiGetCapabilities();
      setCapabilities(data);
      setApiOnline(true);
    } catch {
      // Keep bundled local capabilities so UI is NEVER blank
      setCapabilities(LOCAL_CAPABILITIES);
      setApiOnline(false);
    }
  }, [engineMode]);

  const refreshHistory = useCallback(async (status?: string, q?: string, modeOverride?: EngineMode) => {
    const mode = modeOverride ?? engineMode;
    if (mode === "local") {
      const items = await listLocalHistory(status, q);
      setHistory(items);
      return;
    }
    try {
      const items = await apiGetHistory({ status, q });
      setHistory(items);
    } catch {
      const fallback = await listLocalHistory(status, q);
      setHistory(fallback);
    }
  }, [engineMode]);

  const refreshFavorites = useCallback(async (modeOverride?: EngineMode) => {
    const mode = modeOverride ?? engineMode;
    if (mode === "local") {
      setFavorites(await listLocalFavorites());
      return;
    }
    try {
      setFavorites(await apiGetFavorites());
    } catch {
      setFavorites(await listLocalFavorites());
    }
  }, [engineMode]);

  useEffect(() => {
    (async () => {
      await ensureLocalDirs();
      await cleanupStaleTempFiles();
      const savedMode = (await AsyncStorage.getItem(ENGINE_MODE_KEY)) as EngineMode | null;
      const mode: EngineMode = savedMode === "cloud" ? "cloud" : "local";
      setEngineModeState(mode);
      await Promise.all([
        refreshCapabilities(mode),
        refreshHistory(undefined, undefined, mode),
        refreshFavorites(mode),
      ]);
    })();
  }, []);

  const setEngineMode = async (mode: EngineMode) => {
    setEngineModeState(mode);
    await AsyncStorage.setItem(ENGINE_MODE_KEY, mode);
    setSelectedFiles([]);
    await Promise.all([
      refreshCapabilities(mode),
      refreshHistory(undefined, undefined, mode),
      refreshFavorites(mode),
    ]);
  };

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
    if (engineMode === "local") {
      const outUri = await deleteLocalHistoryItem(jobId);
      await deleteLocalOutputFile(outUri);
    } else {
      await apiDeleteHistoryItem(jobId);
    }
    await refreshHistory();
  };

  const clearAllHistory = async () => {
    if (engineMode === "local") {
      const items = await listLocalHistory();
      for (const item of items) {
        await deleteLocalOutputFile(item.download_url);
      }
      await clearLocalHistory();
    } else {
      await apiClearHistory();
    }
    await refreshHistory();
  };

  const isFavorite = (key: string) => favorites.some((f) => f.favorite_key === key);

  const toggleFavorite = async (item: FavoriteItem) => {
    const currentlyFav = isFavorite(item.favorite_key);
    if (currentlyFav) {
      setFavorites((prev) => prev.filter((f) => f.favorite_key !== item.favorite_key));
      if (engineMode === "local") {
        await removeLocalFavorite(item.favorite_key);
      } else {
        await apiRemoveFavorite(item.favorite_key).catch(() => {});
      }
    } else {
      setFavorites((prev) => [item, ...prev]);
      if (engineMode === "local") {
        await addLocalFavorite(item);
      } else {
        await apiAddFavorite(item).catch(() => {});
      }
    }
  };

  const setPresetShortcut = (source: string | null, target: string | null) => {
    setPresetFilterSource(source);
    setPresetFilterTarget(target);
  };

  return (
    <ConversionContext.Provider
      value={{
        engineMode,
        setEngineMode,
        capabilities,
        apiOnline,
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
