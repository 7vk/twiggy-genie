import { allergenLabel, DIET_LABEL, rupees } from "../format";
import type { Profile } from "../types";

export function ConstraintChips({ user }: { user: Profile }) {
  return (
    <div className="constraints" aria-label="Genie is using your preferences">
      <span className="constraints-label">Genie respects:</span>
      <span className="chip chip-diet"><span className={`diet-dot diet-${user.diet}`} aria-hidden="true" /> {DIET_LABEL[user.diet]}</span>
      {user.allergens.map((a) => (
        <span key={a} className="chip chip-danger">🚫 {allergenLabel(a)}</span>
      ))}
      <span className="chip">💰 ≤ {rupees(user.default_budget)}</span>
      <span className="chip">📍 {user.city}</span>
    </div>
  );
}
