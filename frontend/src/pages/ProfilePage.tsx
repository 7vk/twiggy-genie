import { useEffect, useState } from "react";
import { api, errorMessage } from "../api";
import { Spinner } from "../components/bits";
import { CheckIcon, CopyIcon, EditIcon, LogoutIcon, PlugIcon, ShieldIcon, SparkleIcon } from "../components/Icons";
import { AllergyChips, BudgetPicker, CitySelect, DietPills } from "../components/PrefFields";
import { allergenLabel, DIET_LABEL, rupees } from "../format";
import { useStore } from "../store";
import type { ProfileUpdate } from "../types";

export function ProfilePage() {
  const { user, setUser, signOut, toast } = useStore();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Required<ProfileUpdate> | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user && !editing) {
      setDraft({ name: user.name, city: user.city, address: user.address, diet: user.diet, allergens: user.allergens, default_budget: user.default_budget });
    }
  }, [user, editing]);

  if (!user || !draft) return null;

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      setUser(await api.updateMe(draft));
      setEditing(false);
      toast("Preferences saved. Menus will update to match.", "success");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const set = <K extends keyof ProfileUpdate>(k: K, v: Required<ProfileUpdate>[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));

  return (
    <div className="page profile">
      <section className="profile-head">
        <span className="avatar avatar-lg">{user.name.charAt(0).toUpperCase()}</span>
        <div>
          <h1>{user.name}</h1>
          <p className="muted">{user.email}</p>
        </div>
        <button type="button" className="btn btn-outline btn-sm profile-logout" onClick={signOut}><LogoutIcon size={16} /> Log out</button>
      </section>

      <section className="card prefs">
        <div className="prefs-head">
          <div>
            <h2 className="card-title">Food preferences &amp; address</h2>
            <p className="prefs-why"><ShieldIcon size={15} /> Genie and the menu use these to keep your food safe. Dishes that don't fit are marked and can never be added to your cart.</p>
          </div>
          {!editing && <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditing(true)}><EditIcon size={15} /> Edit</button>}
        </div>

        {!editing ? (
          <dl className="prefs-list">
            <div><dt>Food preference</dt><dd><span className={`seg-dot seg-dot-${user.diet}`} /> {DIET_LABEL[user.diet]}</dd></div>
            <div><dt>Allergies</dt><dd>{user.allergens.length ? user.allergens.map((a) => <span key={a} className="chip chip-static">{allergenLabel(a)}</span>) : <span className="muted">None</span>}</dd></div>
            <div><dt>Usual budget</dt><dd>Up to {rupees(user.default_budget)} per order</dd></div>
            <div><dt>Delivery address</dt><dd>{user.address}<br /><span className="muted">{user.city}</span></dd></div>
          </dl>
        ) : (
          <div className="form">
            <label className="field"><span>Name</span><input className="input" value={draft.name} onChange={(e) => set("name", e.target.value)} /></label>
            <div className="field"><span>Food preference</span><DietPills value={draft.diet} onChange={(d) => set("diet", d)} /></div>
            <div className="field"><span>Allergies</span><AllergyChips value={draft.allergens} onChange={(a) => set("allergens", a)} /></div>
            <div className="field"><span>Usual budget per order</span><BudgetPicker value={draft.default_budget} onChange={(b) => set("default_budget", b)} /></div>
            <div className="field-row">
              <label className="field"><span>City</span><CitySelect value={draft.city} onChange={(c) => set("city", c)} /></label>
              <label className="field field-grow"><span>Delivery address</span><input className="input" value={draft.address} onChange={(e) => set("address", e.target.value)} /></label>
            </div>
            {error && <p className="form-error">{error}</p>}
            <div className="btn-row">
              <button type="button" className="btn btn-outline" onClick={() => setEditing(false)}>Cancel</button>
              <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>{saving ? <Spinner /> : null} Save changes</button>
            </div>
          </div>
        )}
      </section>

      <ConnectedApps />
    </div>
  );
}

function ConnectedApps() {
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const origin = window.location.origin;
  const url = `${origin}/mcp`;
  const config = JSON.stringify(
    { mcpServers: { twiggy: { command: "npx", args: ["-y", "mcp-remote", url, "--header", `Authorization: Bearer ${token ?? "<YOUR_ACCESS_KEY>"}`] } } },
    null,
    2,
  );

  const generate = async () => {
    setBusy(true);
    setErr(null);
    try {
      setToken((await api.mcpToken()).token);
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card connect">
      <div className="connect-head">
        <span className="connect-icon"><PlugIcon size={20} /></span>
        <div>
          <h2 className="card-title">Connected apps <span className="beta">Beta</span></h2>
          <p className="muted">Use Twiggy from Claude, ChatGPT or Cursor. Your assistant gets the same safety checks as the app.</p>
        </div>
      </div>
      <div className="connect-body">
        <div className="field">
          <span>Server URL</span>
          <CopyField value={url} />
        </div>
        <div className="field">
          <span>Access key</span>
          {token ? (
            <CopyField value={token} mono />
          ) : (
            <button type="button" className="btn btn-dark" onClick={generate} disabled={busy}>
              {busy ? <Spinner /> : <SparkleIcon size={16} />} Generate access key
            </button>
          )}
          {err && <p className="form-error">{err}</p>}
          {token && <p className="muted small">Keep this private. Anyone with it can order as you.</p>}
        </div>
        <div className="field">
          <span>Claude Desktop config</span>
          <div className="codebox">
            <pre>{config}</pre>
            <CopyButton value={config} />
          </div>
        </div>
      </div>
    </section>
  );
}

function CopyField({ value, mono }: { value: string; mono?: boolean }) {
  return (
    <div className="copyfield">
      <code className={mono ? "mono" : ""}>{value}</code>
      <CopyButton value={value} />
    </div>
  );
}

function CopyButton({ value }: { value: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="copybtn"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          window.setTimeout(() => setDone(false), 1500);
        } catch {
          /* clipboard blocked */
        }
      }}
      aria-label="Copy"
    >
      {done ? <CheckIcon size={15} /> : <CopyIcon size={15} />}
      {done ? "Copied" : "Copy"}
    </button>
  );
}
