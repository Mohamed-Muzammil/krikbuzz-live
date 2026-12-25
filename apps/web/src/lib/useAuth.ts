import { useCallback, useEffect, useState } from "react";
import { api, ApiError, type User } from "./api";

const KEY = "krikbuzz.token";

interface Session {
  token: string;
  user: User;
}

export interface Auth {
  user: User | null;
  token: string | null;
  submit: (mode: "login" | "signup", body: object) => Promise<void>;
  logOut: () => void;
}

export function useAuth(): Auth {
  const [session, setSession] = useState<Session | null>(null);

  const logOut = useCallback(() => {
    localStorage.removeItem(KEY);
    setSession(null);
  }, []);

  // Coming back later: ask the server if the saved token is still good.
  useEffect(() => {
    const token = localStorage.getItem(KEY);
    if (!token) return;
    api<{ user: User }>("/auth/me", { token })
      .then(({ user }) => setSession({ token, user }))
      .catch((error) => {
        if (error instanceof ApiError && error.status === 401) localStorage.removeItem(KEY);
      });
  }, []);

  const submit = useCallback(async (mode: "login" | "signup", body: object) => {
    const result = await api<Session>(`/auth/${mode}`, { body });
    localStorage.setItem(KEY, result.token);
    setSession(result);
  }, []);

  return { user: session?.user ?? null, token: session?.token ?? null, submit, logOut };
}
