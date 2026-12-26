import { type FormEvent, useLayoutEffect, useRef, useState } from "react";
import type { Auth } from "../lib/useAuth";

export function AuthDialog({ auth, onClose }: { auth: Auth; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const isSignup = mode === "signup";

  // The browser's own dialog keeps keyboard focus inside and closes with Escape. Closing it before
  // it leaves the page ("layout" effect) puts the focus back on the button that opened it.
  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await auth.submit(mode, Object.fromEntries(new FormData(event.currentTarget)));
      onClose();
    } catch (problem) {
      setError((problem as Error).message);
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} onCancel={onClose} aria-labelledby="auth-title">
      <form onSubmit={onSubmit}>
        <h2 id="auth-title">{isSignup ? "Create your account" : "Log in"}</h2>
        {isSignup && (
          <label>
            Name
            <input name="name" autoComplete="name" required maxLength={50} />
          </label>
        )}
        <label>
          Email
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            autoComplete={isSignup ? "new-password" : "current-password"}
            required
            minLength={isSignup ? 8 : 1}
            maxLength={128}
          />
          {isSignup && <small>At least 8 characters</small>}
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="actions">
          <button type="submit" className="button primary" disabled={busy}>
            {busy ? "One moment…" : isSignup ? "Sign up" : "Log in"}
          </button>
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
        </div>
        <p className="switch">
          {isSignup ? "Already have an account?" : "New here?"}{" "}
          <button
            type="button"
            className="link"
            onClick={() => {
              setMode(isSignup ? "login" : "signup");
              setError("");
            }}
          >
            {isSignup ? "Log in" : "Create an account"}
          </button>
        </p>
      </form>
    </dialog>
  );
}
