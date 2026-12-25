import React, { createContext, useContext, useEffect, useState } from "react";

import { getLocalDeviceId } from "@/services/localJobManager";
import { UserProfile } from "@/types/api";

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  signInAsGuest: () => Promise<void>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const initLocalIdentity = async () => {
    try {
      const id = await getLocalDeviceId();
      setUser({ id, email: null, is_guest: true, provider: "on-device", role: "local" });
    } catch {
      setUser({ id: "local_device", email: null, is_guest: true, provider: "on-device", role: "local" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    initLocalIdentity();
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        signInAsGuest: initLocalIdentity,
        signOut: initLocalIdentity,
        refreshUser: initLocalIdentity,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
