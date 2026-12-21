import type { Usual } from "../types";

export function UsualCard({ usual, onOrderUsual, disabled }: { usual: Usual | null; onOrderUsual: () => void; disabled: boolean }) {
  if (!usual) return null;
  const dishes = usual.favourite_dishes.slice(0, 3);
  return (
    <section className="card usual-card" aria-labelledby="usual-title">
      <div className="card-eyebrow">⭐ Your usual</div>
      <h2 id="usual-title" className="usual-name">{usual.restaurant_name}</h2>
      <p className="muted small">Ordered {usual.times_ordered} {usual.times_ordered === 1 ? "time" : "times"}</p>
      {dishes.length > 0 && (
        <ul className="usual-dishes">
          {dishes.map((d) => (
            <li key={d.dish_id}>
              <span>{d.name}</span>
              <span className="muted small">×{d.quantity_total}</span>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="btn btn-primary btn-block btn-sm" onClick={onOrderUsual} disabled={disabled}>
        Order my usual
      </button>
    </section>
  );
}
