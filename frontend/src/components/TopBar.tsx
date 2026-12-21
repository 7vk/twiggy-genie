import type { Profile } from "../types";
import { Logo } from "./Logo";

export function TopBar({ user, onLogout }: { user: Profile; onLogout: () => void }) {
  return (
    <header className="topbar">
      <Logo size={34} />
      <div className="topbar-loc" title={user.address}>
        <span className="topbar-loc-label">Delivering to</span>
        <span className="topbar-loc-value">📍 {user.city}{user.address ? ` · ${user.address}` : ""}</span>
      </div>
      <div className="topbar-right">
        <span className="hello">Hi, {user.name.split(/\s+/)[0] || "there"}</span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onLogout}>Log out</button>
      </div>
    </header>
  );
}
