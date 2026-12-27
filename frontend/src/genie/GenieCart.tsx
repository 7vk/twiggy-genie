// Live cart next to Genie's chat. It reads the app-wide cart, which Genie's stream updates after every cart tool call
// (add_to_cart, update_cart_item, view_cart, clear_cart), so "make it two" visibly changes the cart as it happens.

import { useEffect, useRef, useState } from "react";
import { Img, VegMark } from "../components/bits";
import { CartIcon, ChevronRight, ClockIcon } from "../components/Icons";
import { etaRange, rupees } from "../format";
import { href } from "../router";
import { useStore } from "../store";
import type { Cart } from "../types";

/** The dish ids whose quantity just changed (briefly), so the edited row can be highlighted. */
function useChangedRows(cart: Cart | null): Set<string> {
  const prev = useRef<Map<string, number> | null>(null);
  const [changed, setChanged] = useState<Set<string>>(new Set());
  const sig = cart ? cart.items.map((l) => `${l.dish_id}x${l.quantity}`).join(",") : "";
  useEffect(() => {
    const now = new Map((cart?.items ?? []).map((l) => [l.dish_id, l.quantity]));
    const before = prev.current;
    prev.current = now;
    if (!before) return; // first render: nothing "changed"
    const diff = new Set([...now].filter(([id, q]) => before.get(id) !== q).map(([id]) => id));
    if (!diff.size) return;
    setChanged(diff);
    const t = window.setTimeout(() => setChanged(new Set()), 1200);
    return () => window.clearTimeout(t);
  }, [sig]);
  return changed;
}

/** Desktop: a full-height column beside the chat, always present, so it's clear the cart updates live. */
export function GenieCartPanel() {
  const { cart } = useStore();
  const changed = useChangedRows(cart);
  const has = !!cart && cart.item_count > 0;
  return (
    <aside className="genie-cart" aria-label="Your cart" aria-live="polite">
      <div className="genie-cart-head">
        <span className="genie-cart-icon"><CartIcon size={18} /></span>
        <div className="genie-cart-title">
          <strong>Your cart</strong>
          <span>{has ? `${cart.item_count} item${cart.item_count > 1 ? "s" : ""}` : "Updates live as Genie works"}</span>
        </div>
      </div>

      {!has ? (
        <div className="genie-cart-empty">
          <span className="genie-cart-empty-icon"><CartIcon size={28} /></span>
          <strong>Nothing here yet</strong>
          <p>Ask Genie for something. Dishes it adds show up here, and change as you say things like "make it two".</p>
        </div>
      ) : (
        <>
          <div className="genie-cart-body">
            <div className="genie-cart-rest">
              <Img src={cart.restaurant_image} alt={cart.restaurant_name ?? "Restaurant"} className="genie-cart-rest-img" />
              <div>
                <strong>{cart.restaurant_name}</strong>
                {cart.eta_minutes != null && <span><ClockIcon size={13} /> {etaRange(cart.eta_minutes)}</span>}
              </div>
            </div>
            <ul className="genie-cart-items">
              {cart.items.map((l) => (
                <li key={l.dish_id} className={changed.has(l.dish_id) ? "is-changed" : ""}>
                  <Img src={l.image} alt={l.name} className="genie-cart-thumb" />
                  <div className="genie-cart-line">
                    <span className="genie-cart-name"><VegMark type={l.veg_type} size={11} /> {l.name}</span>
                    <span className="genie-cart-each">{rupees(l.price)} each</span>
                  </div>
                  <div className="genie-cart-right">
                    <span className="genie-cart-qty">× {l.quantity}</span>
                    <strong>{rupees(l.line_total)}</strong>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="genie-cart-foot">
            <div className="genie-cart-row"><span>Item total</span><span>{rupees(cart.subtotal)}</span></div>
            <div className="genie-cart-row"><span>Delivery</span><span className="genie-cart-free">Free</span></div>
            <div className="genie-cart-row genie-cart-pay"><span>To pay</span><strong>{rupees(cart.total)}</strong></div>
            <a className="btn btn-primary btn-block genie-cart-cta" href={href("/checkout")}>
              Review at checkout <ChevronRight size={17} />
            </a>
            <p className="genie-cart-hint">Or just tell Genie "place it". You'll see the bill first.</p>
          </div>
        </>
      )}
    </aside>
  );
}

/** Narrow screens: a one-line strip above the message box, only when the cart has something. */
export function GenieCartStrip() {
  const { cart } = useStore();
  const changed = useChangedRows(cart);
  if (!cart || cart.item_count === 0) return null;
  const first = cart.items[0];
  return (
    <a className={`genie-cart-strip ${changed.size ? "is-flash" : ""}`} href={href("/checkout")} aria-live="polite">
      <Img src={first?.image} alt={first?.name ?? "Cart"} className="genie-cart-strip-img" />
      <span className="genie-cart-strip-text">
        <strong>{cart.item_count} item{cart.item_count > 1 ? "s" : ""} · {rupees(cart.total)}</strong>
        <span>{cart.restaurant_name}</span>
      </span>
      <span className="genie-cart-strip-cta">View cart <ChevronRight size={15} /></span>
    </a>
  );
}
