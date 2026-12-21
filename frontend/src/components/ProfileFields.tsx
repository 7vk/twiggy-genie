// Profile inputs shared by signup and the Edit profile modal.

import { allergenLabel } from "../format";
import { ALLERGENS, CITIES, DIETS, type Diet } from "../types";

export interface ProfileDraft {
  name: string;
  city: string;
  address: string;
  diet: Diet;
  allergens: string[];
  default_budget: number;
}

interface Props {
  value: ProfileDraft;
  onChange: (v: ProfileDraft) => void;
  idPrefix: string;
}

export function ProfileFields({ value, onChange, idPrefix }: Props) {
  const set = <K extends keyof ProfileDraft>(k: K, v: ProfileDraft[K]) => onChange({ ...value, [k]: v });
  const toggleAllergen = (a: string) =>
    set("allergens", value.allergens.includes(a) ? value.allergens.filter((x) => x !== a) : [...value.allergens, a]);

  return (
    <>
      <div className="field">
        <label htmlFor={`${idPrefix}-name`}>Name</label>
        <input id={`${idPrefix}-name`} value={value.name} onChange={(e) => set("name", e.target.value)} autoComplete="name" required maxLength={120} />
      </div>
      <div className="field-row">
        <div className="field">
          <label htmlFor={`${idPrefix}-city`}>City</label>
          <select id={`${idPrefix}-city`} value={value.city} onChange={(e) => set("city", e.target.value)}>
            {CITIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${idPrefix}-budget`}>Default budget (₹)</label>
          <input
            id={`${idPrefix}-budget`}
            type="number"
            inputMode="numeric"
            min={50}
            max={100000}
            step={10}
            value={Number.isFinite(value.default_budget) ? value.default_budget : ""}
            onChange={(e) => set("default_budget", e.target.valueAsNumber)}
            required
          />
        </div>
      </div>
      <div className="field">
        <label htmlFor={`${idPrefix}-address`}>Delivery address</label>
        <textarea
          id={`${idPrefix}-address`}
          rows={2}
          value={value.address}
          onChange={(e) => set("address", e.target.value)}
          autoComplete="street-address"
          placeholder="Flat, building, street, area"
          maxLength={300}
          required
        />
      </div>
      <fieldset className="field">
        <legend>Diet</legend>
        <div className="segmented" role="radiogroup">
          {DIETS.map((d) => (
            <label key={d.value} className={`segment ${value.diet === d.value ? "is-on" : ""}`} title={d.hint}>
              <input type="radio" name={`${idPrefix}-diet`} value={d.value} checked={value.diet === d.value} onChange={() => set("diet", d.value)} />
              <span className={`diet-dot diet-${d.value}`} aria-hidden="true" />
              {d.label}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="field">
        <legend>Allergies <span className="muted">(Genie will never add these)</span></legend>
        <div className="chip-select">
          {ALLERGENS.map((a) => {
            const on = value.allergens.includes(a);
            return (
              <button key={a} type="button" className={`chip-toggle ${on ? "is-on" : ""}`} aria-pressed={on} onClick={() => toggleAllergen(a)}>
                {on ? "✓ " : ""}
                {allergenLabel(a)}
              </button>
            );
          })}
        </div>
      </fieldset>
    </>
  );
}
