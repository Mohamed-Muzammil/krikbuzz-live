import { useCallback, useEffect, useState } from "react";
import { api, ApiError, type User } from "./api";
import { readSaved, save } from "./storage";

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
    save(KEY, null);
    setSession(null);
  }, []);

  // Coming back later: ask the server if the saved token is still good.
  useEffect(() => {
    const token = readSaved(KEY);
    if (!token) return;
    api<{ user: User }>("/auth/me", { token })
      .then(({ user }) => setSession({ token, user }))
      .catch((error) => {
        if (error instanceof ApiError && error.status === 401) save(KEY, null);
      });
  }, []);

  const submit = useCallback(async (mode: "login" | "signup", body: object) => {
    const result = await api<Session>(`/auth/${mode}`, { body });
    save(KEY, result.token);
    setSession(result);
  }, []);

  return { user: session?.user ?? null, token: session?.token ?? null, submit, logOut };
}
