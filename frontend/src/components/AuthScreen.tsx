import { useState, type FormEvent } from "react";
import { api, errorMessage } from "../api";
import type { AuthResponse } from "../types";
import { Logo } from "./Logo";
import { ProfileFields, type ProfileDraft } from "./ProfileFields";

const DEMO = { email: "demo@twiggy.app", password: "twiggy-demo-123" };

const FEATURES = [
  { icon: "💬", title: "Just say what you're craving", text: "English, Hindi or Hinglish. Genie finds it, fills the cart and checks out." },
  { icon: "🛡", title: "Your diet, enforced", text: "Allergens and diet are hard guardrails, not suggestions." },
  { icon: "✅", title: "Nothing ordered without your yes", text: "Every order needs an explicit confirmation." },
  { icon: "🤖", title: "Works in your AI assistant", text: "Connect Claude Desktop or any MCP client to your Twiggy account." },
];

export function AuthScreen({ onAuthed }: { onAuthed: (r: AuthResponse) => void }) {
  const [tab, setTab] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [profile, setProfile] = useState<ProfileDraft>({
    name: "",
    city: "Bengaluru",
    address: "",
    diet: "veg",
    allergens: [],
    default_budget: 500,
  });
  const [busy, setBusy] = useState<"form" | "demo" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (tab === "signup" && password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    setBusy("form");
    try {
      const r =
        tab === "login"
          ? await api.login(email, password)
          : await api.signup({ email, password, ...profile, default_budget: Math.round(profile.default_budget || 500) });
      onAuthed(r);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(null);
    }
  };

  const demo = async () => {
    setError(null);
    setBusy("demo");
    try {
      onAuthed(await api.login(DEMO.email, DEMO.password));
    } catch (err) {
      setError(errorMessage(err));
      setBusy(null);
    }
  };

  return (
    <div className="auth">
      <section className="auth-hero" aria-labelledby="hero-title">
        <Logo size={44} />
        <h1 id="hero-title">
          Food ordering,
          <br />
          <span className="hero-accent">as easy as asking.</span>
        </h1>
        <p className="hero-sub">
          Genie is Twiggy's AI ordering agent. Tell it what you feel like eating and it handles the rest, safely.
        </p>
        <ul className="hero-features">
          {FEATURES.map((f) => (
            <li key={f.title}>
              <span className="hero-icon" aria-hidden="true">{f.icon}</span>
              <div>
                <strong>{f.title}</strong>
                <span>{f.text}</span>
              </div>
            </li>
          ))}
        </ul>
        <div className="hero-bubble" aria-hidden="true">
          <span className="hero-bubble-user">Kuch meetha bhejo under ₹150</span>
          <span className="hero-bubble-genie">Found Gulab Jamun (2 pc) for ₹99, arriving in 28 min. Add it?</span>
        </div>
      </section>

      <section className="auth-panel">
        <div className="auth-card">
          <div className="tabs" role="tablist" aria-label="Account">
            <button role="tab" type="button" aria-selected={tab === "login"} className={tab === "login" ? "is-on" : ""} onClick={() => { setTab("login"); setError(null); }}>
              Log in
            </button>
            <button role="tab" type="button" aria-selected={tab === "signup"} className={tab === "signup" ? "is-on" : ""} onClick={() => { setTab("signup"); setError(null); }}>
              Sign up
            </button>
          </div>

          <form onSubmit={submit} className="auth-form" noValidate={false}>
            <h2 className="auth-title">{tab === "login" ? "Welcome back" : "Create your Twiggy account"}</h2>
            <div className="field">
              <label htmlFor="auth-email">Email</label>
              <input id="auth-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
            </div>
            <div className="field">
              <label htmlFor="auth-password">Password</label>
              <input
                id="auth-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={tab === "login" ? "current-password" : "new-password"}
                minLength={tab === "signup" ? 8 : undefined}
                required
              />
              {tab === "signup" && <small className="muted">At least 8 characters</small>}
            </div>

            {tab === "signup" && <ProfileFields value={profile} onChange={setProfile} idPrefix="signup" />}

            {error && <p className="form-error" role="alert">{error}</p>}

            <button type="submit" className="btn btn-primary btn-block" disabled={busy !== null}>
              {busy === "form" ? <span className="spinner" aria-hidden="true" /> : null}
              {tab === "login" ? "Log in" : "Create account"}
            </button>
          </form>

          <div className="divider"><span>or</span></div>
          <button type="button" className="btn btn-outline btn-block" onClick={demo} disabled={busy !== null}>
            {busy === "demo" ? <span className="spinner spinner-dark" aria-hidden="true" /> : "✨"} Try the demo account
          </button>
          <p className="auth-foot muted">Demo: {DEMO.email}</p>
        </div>
      </section>
    </div>
  );
}
