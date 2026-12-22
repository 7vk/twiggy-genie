// Diet pills, allergy chips, city select and budget: shared by signup and profile editing.

import { allergenLabel, rupees } from "../format";
import { ALLERGENS, CITIES, DIETS, type Diet } from "../types";
import { CheckIcon } from "./Icons";

export function DietPills({ value, onChange }: { value: Diet; onChange: (d: Diet) => void }) {
  return (
    <div className="seg" role="radiogroup" aria-label="Food preference">
      {DIETS.map((d) => (
        <button
          key={d.value}
          type="button"
          role="radio"
          aria-checked={value === d.value}
          className={`seg-item ${value === d.value ? "is-on" : ""}`}
          onClick={() => onChange(d.value)}
          title={d.hint}
        >
          <span className={`seg-dot seg-dot-${d.value}`} aria-hidden />
          {d.label}
        </button>
      ))}
    </div>
  );
}

export function AllergyChips({ value, onChange }: { value: string[]; onChange: (a: string[]) => void }) {
  return (
    <div className="chips" role="group" aria-label="Allergies">
      {ALLERGENS.map((a) => {
        const on = value.includes(a);
        return (
          <button
            key={a}
            type="button"
            aria-pressed={on}
            className={`chip ${on ? "is-on" : ""}`}
            onClick={() => onChange(on ? value.filter((x) => x !== a) : [...value, a])}
          >
            {on && <CheckIcon size={14} />}
            {a === "tree_nut" ? "Tree nuts" : allergenLabel(a)}
          </button>
        );
      })}
    </div>
  );
}

export function CitySelect({ value, onChange, id }: { value: string; onChange: (c: string) => void; id?: string }) {
  return (
    <select id={id} className="input" value={value} onChange={(e) => onChange(e.target.value)}>
      {CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
    </select>
  );
}

const BUDGETS = [200, 300, 400, 600, 800, 1200];

export function BudgetPicker({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div className="chips" role="radiogroup" aria-label="Usual budget per order">
      {(BUDGETS.includes(value) ? BUDGETS : [...BUDGETS, value].sort((a, b) => a - b)).map((b) => (
        <button key={b} type="button" role="radio" aria-checked={value === b} className={`chip ${value === b ? "is-on" : ""}`} onClick={() => onChange(b)}>
          {b === 1200 ? `${rupees(b)}+` : `Up to ${rupees(b)}`}
        </button>
      ))}
    </div>
  );
}
