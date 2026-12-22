import React, { createContext, useContext, useEffect, useState } from "react";

import { createGuestSession, getAuthToken, getCurrentUser, setAuthToken } from "@/services/api";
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

  const refreshUser = async () => {
    try {
      const token = await getAuthToken();
      if (!token) {
        const session = await createGuestSession();
        setUser(session.user);
      } else {
        const me = await getCurrentUser();
        setUser(me);
      }
    } catch {
      // Backend might be unreachable on initial boot; allow graceful offline/retry state
      setUser({ id: "offline_guest", is_guest: true, provider: "guest", role: "guest" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshUser();
  }, []);

  const signInAsGuest = async () => {
    setLoading(true);
    try {
      const session = await createGuestSession();
      setUser(session.user);
    } finally {
      setLoading(false);
    }
  };

  const signOut = async () => {
    await setAuthToken(null);
    setUser(null);
    await signInAsGuest();
  };

  return (
    <AuthContext.Provider value={{ user, loading, signInAsGuest, signOut, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
