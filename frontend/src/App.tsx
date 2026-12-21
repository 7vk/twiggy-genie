import { useCallback, useEffect, useState } from "react";
import { api, getToken, setToken, setUnauthorizedHandler } from "./api";
import { AuthScreen } from "./components/AuthScreen";
import { Logo } from "./components/Logo";
import { Workspace } from "./components/Workspace";
import type { AuthResponse, Profile } from "./types";

export default function App() {
  const [user, setUser] = useState<Profile | null>(null);
  const [booting, setBooting] = useState(() => getToken() !== null);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    setBooting(false);
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    if (!getToken()) return;
    api
      .me()
      .then(setUser)
      .catch(() => logout())
      .finally(() => setBooting(false));
  }, [logout]);

  const onAuthed = (r: AuthResponse) => {
    setToken(r.token);
    setUser(r.user);
  };

  if (booting) {
    return (
      <div className="boot" role="status">
        <Logo size={48} withWord={false} />
        <span className="spinner spinner-dark" aria-hidden="true" />
        <span className="sr-only">Loading Twiggy…</span>
      </div>
    );
  }

  if (!user) return <AuthScreen onAuthed={onAuthed} />;
  return <Workspace key={user.user_id} user={user} onUser={setUser} onLogout={logout} />;
}
