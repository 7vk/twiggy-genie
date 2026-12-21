import { useState } from "react";
import { allergenLabel, DIET_LABEL, rupees } from "../format";
import type { Profile } from "../types";
import { EditProfileModal } from "./EditProfileModal";

export function ProfileCard({ user, onSaved }: { user: Profile; onSaved: (p: Profile) => void }) {
  const [editing, setEditing] = useState(false);
  const initials = user.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("") || "🙂";

  return (
    <section className="card profile-card" aria-labelledby="profile-title">
      <div className="profile-head">
        <div className="avatar" aria-hidden="true">{initials}</div>
        <div className="profile-id">
          <h2 id="profile-title">{user.name || "Hungry human"}</h2>
          <span className="muted small">{user.email}</span>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(true)}>Edit</button>
      </div>
      <dl className="profile-facts">
        <div>
          <dt>Deliver to</dt>
          <dd>
            <span className="addr">{user.address || "No address yet"}</span>
            <span className="muted small">{user.city}</span>
          </dd>
        </div>
        <div className="facts-row">
          <div>
            <dt>Diet</dt>
            <dd><span className={`diet-dot diet-${user.diet}`} aria-hidden="true" /> {DIET_LABEL[user.diet]}</dd>
          </div>
          <div>
            <dt>Budget</dt>
            <dd>{rupees(user.default_budget)}</dd>
          </div>
        </div>
        <div>
          <dt>Allergies</dt>
          <dd className="chip-row">
            {user.allergens.length ? (
              user.allergens.map((a) => <span key={a} className="chip chip-danger">No {allergenLabel(a).toLowerCase()}</span>)
            ) : (
              <span className="muted">None</span>
            )}
          </dd>
        </div>
      </dl>
      {editing && <EditProfileModal user={user} onClose={() => setEditing(false)} onSaved={onSaved} />}
    </section>
  );
}
