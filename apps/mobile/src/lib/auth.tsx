import { focusManager } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { onSessionEnded, queryClient, session, signIn } from "./session";

type Auth = { signedIn: boolean | null; signIn: () => Promise<void>; signOut: () => Promise<void> };
const AuthContext = createContext<Auth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);

  useEffect(() => {
    session.hasSession().then(setSignedIn, () => setSignedIn(false));
    const stop = onSessionEnded(() => {
      setSignedIn(false);
      queryClient.clear();
    });
    const appState = AppState.addEventListener("change", (state) => focusManager.setFocused(state === "active"));
    return () => {
      stop();
      appState.remove();
    };
  }, []);

  const value: Auth = {
    signedIn,
    signIn: async () => {
      if (await signIn()) {
        queryClient.clear();
        setSignedIn(true);
      }
    },
    signOut: async () => {
      setSignedIn(false);
      queryClient.clear();
      // Revoking the session also removes this device's push registration.
      await session.signOut();
    },
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("useAuth needs AuthProvider");
  return auth;
}
