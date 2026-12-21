import { useEffect, useState } from "react";
import { api, errorMessage } from "../api";
import { rupees } from "../format";
import type { Cart } from "../types";

interface Props {
  cart: Cart | null;
  pulse: number;
  onCart: (c: Cart) => void;
  onCheckout: () => void;
  busy: boolean;
}

const SPICE = ["", "🌶", "🌶", "🌶🌶", "🌶🌶", "🌶🌶🌶"];

export function CartPanel({ cart, pulse, onCart, onCheckout, busy }: Props) {
  const [flash, setFlash] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!pulse) return;
    setFlash(true);
    const t = window.setTimeout(() => setFlash(false), 1400);
    return () => window.clearTimeout(t);
  }, [pulse]);

  const setQty = async (dishId: string, q: number) => {
    setPending(dishId);
    setError(null);
    try {
      onCart(await api.setQuantity(dishId, q));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPending(null);
    }
  };

  const clear = async () => {
    setPending("*");
    setError(null);
    try {
      onCart(await api.clearCart());
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPending(null);
    }
  };

  const empty = !cart || cart.items.length === 0;

  return (
    <section className={`card cart-card ${flash ? "is-flash" : ""}`} aria-labelledby="cart-title">
      <header className="panel-head">
        <h2 id="cart-title">
          🛒 Cart {!empty && <span className="count-badge">{cart.item_count}</span>}
        </h2>
        {!empty && (
          <button type="button" className="link-btn" onClick={clear} disabled={pending !== null}>
            Clear
          </button>
        )}
      </header>
      <div className="sr-only" aria-live="polite">
        {flash && cart ? `Cart updated: ${cart.item_count} items, total ${rupees(cart.total)}` : ""}
      </div>

      {empty ? (
        <div className="empty">
          <div className="empty-art" aria-hidden="true">🍽</div>
          <p>Your cart is empty</p>
          <span className="muted small">Ask Genie for something and it'll appear here.</span>
        </div>
      ) : (
        <>
          <div className="cart-rest">
            <strong>{cart.restaurant_name}</strong>
            {cart.eta_minutes != null && <span className="eta-pill">🛵 {cart.eta_minutes} min</span>}
          </div>
          <ul className="cart-items">
            {cart.items.map((it) => (
              <li key={it.dish_id} className={pending === it.dish_id ? "is-pending" : ""}>
                <span className={`veg-mark veg-${it.veg_type}`} role="img" aria-label={it.veg_type === "nonveg" ? "Non-veg" : it.veg_type === "egg" ? "Contains egg" : "Veg"} />
                <div className="ci-main">
                  <span className="ci-name">{it.name}</span>
                  <span className="muted small">
                    {rupees(it.price)}
                    {it.spice_level >= 2 && <span className="spice" title={`Spice ${it.spice_level}/5`}> · {SPICE[it.spice_level] ?? ""}</span>}
                  </span>
                </div>
                <div className="stepper" role="group" aria-label={`Quantity of ${it.name}`}>
                  <button type="button" onClick={() => setQty(it.dish_id, it.quantity - 1)} disabled={pending !== null || busy} aria-label={`Remove one ${it.name}`}>−</button>
                  <span aria-live="polite">{it.quantity}</span>
                  <button type="button" onClick={() => setQty(it.dish_id, it.quantity + 1)} disabled={pending !== null || busy} aria-label={`Add one ${it.name}`}>+</button>
                </div>
                <span className="ci-total">{rupees(it.line_total)}</span>
              </li>
            ))}
          </ul>
          <dl className="bill">
            <div><dt>Item total</dt><dd>{rupees(cart.subtotal)}</dd></div>
            <div><dt>Delivery fee</dt><dd>{cart.delivery_fee ? rupees(cart.delivery_fee) : <span className="free">Free</span>}</dd></div>
            <div><dt>Taxes &amp; charges</dt><dd>{rupees(cart.taxes)}</dd></div>
            <div className="bill-total"><dt>To pay</dt><dd>{rupees(cart.total)}</dd></div>
          </dl>
          {cart.warnings.map((w, i) => (
            <p key={i} className="warn">⚠ {w}</p>
          ))}
          <button type="button" className="btn btn-primary btn-block" onClick={onCheckout} disabled={busy}>
            Checkout with Genie
          </button>
        </>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>
  );
}
