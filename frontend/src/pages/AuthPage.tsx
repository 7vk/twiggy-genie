import { useState, type FormEvent } from "react";
import { api, errorMessage } from "../api";
import { Img } from "../components/bits";
import { ShieldIcon, SparkleIcon, StarIcon } from "../components/Icons";
import { Logo } from "../components/Logo";
import { AllergyChips, BudgetPicker, CitySelect, DietPills } from "../components/PrefFields";
import { useStore } from "../store";
import type { Diet } from "../types";

const DEMO = { email: "demo@twiggy.app", password: "twiggy-demo-123" };

const COLLAGE = [
  { src: "/media/dishes/hyderabadi-chicken-biryani.jpg", alt: "Hyderabadi chicken biryani" },
  { src: "/media/dishes/masala-dosa.jpg", alt: "Masala dosa" },
  { src: "/media/dishes/butter-chicken.jpg", alt: "Butter chicken" },
  { src: "/media/dishes/pani-puri.jpg", alt: "Pani puri" },
  { src: "/media/dishes/gulab-jamun.jpg", alt: "Gulab jamun" },
];

export function AuthPage() {
  const { signIn } = useStore();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [busy, setBusy] = useState<"form" | "demo" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [city, setCity] = useState("Bengaluru");
  const [address, setAddress] = useState("");
  const [diet, setDiet] = useState<Diet>("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [budget, setBudget] = useState(400);

  const demo = async () => {
    setBusy("demo");
    setError(null);
    try {
      const r = await api.login(DEMO.email, DEMO.password);
      signIn(r.token, r.user);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy("form");
    setError(null);
    try {
      const r =
        mode === "login"
          ? await api.login(email.trim(), password)
          : await api.signup({ email: email.trim(), password, name: name.trim(), city, address: address.trim(), diet, allergens, default_budget: budget });
      signIn(r.token, r.user);
    } catch (e2) {
      setError(errorMessage(e2));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="auth">
      <aside className="auth-art" aria-hidden>
        <div className="collage">
          {COLLAGE.map((c, i) => (
            <div key={c.src} className={`collage-tile t${i}`}>
              <Img src={c.src} alt={c.alt} eager />
            </div>
          ))}
        </div>
        <div className="auth-art-copy">
          <Logo />
          <h1>Food you love,<br />ordered the way you like it.</h1>
          <p>Hundreds of kitchens across six cities. Tell Genie what you're craving and it finds dishes that fit your diet, allergies and budget.</p>
          <div className="auth-proof">
            <span><StarIcon size={14} /> 4.6 average rating</span>
            <span><ShieldIcon size={14} /> Allergy-safe by default</span>
          </div>
        </div>
      </aside>

      <main className="auth-panel">
        <div className="auth-card">
          <div className="auth-mobile-logo"><Logo /></div>
          <h2>{mode === "login" ? "Welcome back" : "Create your account"}</h2>
          <p className="muted">{mode === "login" ? "Log in to order from your favourite places." : "Takes a minute. We'll use this to keep every order safe for you."}</p>

          {mode === "login" && (
            <>
              <button type="button" className="btn btn-demo" onClick={demo} disabled={busy !== null}>
                <SparkleIcon size={18} />
                {busy === "demo" ? "Signing you in…" : "Continue with demo account"}
              </button>
              <div className="or"><span>or use email</span></div>
            </>
          )}

          <form onSubmit={submit} className="form">
            {mode === "signup" && (
              <label className="field">
                <span>Full name</span>
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" placeholder="Aarav Sharma" />
              </label>
            )}
            <label className="field">
              <span>Email</span>
              <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" placeholder="you@example.com" />
            </label>
            <label className="field">
              <span>Password</span>
              <input
                className="input"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={mode === "signup" ? 8 : undefined}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                placeholder={mode === "signup" ? "At least 8 characters" : "Your password"}
              />
            </label>

            {mode === "signup" && (
              <>
                <div className="field-row">
                  <label className="field">
                    <span>City</span>
                    <CitySelect value={city} onChange={setCity} />
                  </label>
                  <label className="field field-grow">
                    <span>Delivery address</span>
                    <input className="input" value={address} onChange={(e) => setAddress(e.target.value)} required placeholder="Flat, street, area" autoComplete="street-address" />
                  </label>
                </div>
                <div className="field">
                  <span>Food preference</span>
                  <DietPills value={diet} onChange={setDiet} />
                </div>
                <div className="field">
                  <span>Allergies <em className="muted">(we'll never show you dishes with these)</em></span>
                  <AllergyChips value={allergens} onChange={setAllergens} />
                </div>
                <div className="field">
                  <span>Usual budget per order</span>
                  <BudgetPicker value={budget} onChange={setBudget} />
                </div>
              </>
            )}

            {error && <p className="form-error" role="alert">{error}</p>}

            <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy !== null}>
              {busy === "form" ? "Please wait…" : mode === "login" ? "Log in" : "Create account"}
            </button>
          </form>

          <p className="auth-switch">
            {mode === "login" ? "New to Twiggy?" : "Already have an account?"}{" "}
            <button type="button" className="linkish" onClick={() => { setMode(mode === "login" ? "signup" : "login"); setError(null); }}>
              {mode === "login" ? "Create an account" : "Log in"}
            </button>
          </p>
        </div>
      </main>
    </div>
  );
}
