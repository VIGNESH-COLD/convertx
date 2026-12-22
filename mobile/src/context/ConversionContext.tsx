import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

import {
  addFavorite,
  getCapabilities,
  getFavorites,
  getHistory,
  removeFavorite,
} from "@/services/api";
import {
  CapabilitiesResponse,
  ConversionJob,
  FavoriteItem,
  UploadedFile,
} from "@/types/api";

interface ConversionContextValue {
  capabilities: CapabilitiesResponse | null;
  apiOnline: boolean;
  selectedFiles: UploadedFile[];
  addSelectedFiles: (files: UploadedFile[]) => void;
  removeSelectedFile: (fileId: string) => void;
  clearSelectedFiles: () => void;
  activeJob: ConversionJob | null;
  setActiveJob: (job: ConversionJob | null) => void;
  history: ConversionJob[];
  refreshHistory: (status?: string, q?: string) => Promise<void>;
  favorites: FavoriteItem[];
  toggleFavorite: (item: FavoriteItem) => Promise<void>;
  isFavorite: (key: string) => boolean;
  refreshCapabilities: () => Promise<void>;
  presetFilterSource: string | null;
  presetFilterTarget: string | null;
  setPresetShortcut: (source: string | null, target: string | null) => void;
}

const ConversionContext = createContext<ConversionContextValue | null>(null);

export function ConversionProvider({ children }: { children: React.ReactNode }) {
  const [capabilities, setCapabilities] = useState<CapabilitiesResponse | null>(null);
  const [apiOnline, setApiOnline] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<UploadedFile[]>([]);
  const [activeJob, setActiveJob] = useState<ConversionJob | null>(null);
  const [history, setHistory] = useState<ConversionJob[]>([]);
  const [favorites, setFavorites] = useState<FavoriteItem[]>([]);
  const [presetFilterSource, setPresetFilterSource] = useState<string | null>(null);
  const [presetFilterTarget, setPresetFilterTarget] = useState<string | null>(null);

  const refreshCapabilities = useCallback(async () => {
    try {
      const data = await getCapabilities();
      setCapabilities(data);
      setApiOnline(true);
    } catch {
      setApiOnline(false);
    }
  }, []);

  const refreshHistory = useCallback(async (status?: string, q?: string) => {
    try {
      const items = await getHistory({ status, q });
      setHistory(items);
    } catch {
      // ignore if offline
    }
  }, []);

  const refreshFavorites = useCallback(async () => {
    try {
      const items = await getFavorites();
      setFavorites(items);
    } catch {
      // ignore if offline
    }
  }, []);

  useEffect(() => {
    refreshCapabilities();
    refreshHistory();
    refreshFavorites();
  }, [refreshCapabilities, refreshHistory, refreshFavorites]);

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

  const isFavorite = (key: string) => favorites.some((f) => f.favorite_key === key);

  const toggleFavorite = async (item: FavoriteItem) => {
    if (isFavorite(item.favorite_key)) {
      setFavorites((prev) => prev.filter((f) => f.favorite_key !== item.favorite_key));
      try {
        await removeFavorite(item.favorite_key);
      } catch {
        refreshFavorites();
      }
    } else {
      setFavorites((prev) => [item, ...prev]);
      try {
        await addFavorite(item);
      } catch {
        refreshFavorites();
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
        favorites,
        toggleFavorite,
        isFavorite,
        refreshCapabilities,
        presetFilterSource,
        presetFilterTarget,
        setPresetShortcut,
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
