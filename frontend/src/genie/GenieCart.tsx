// Live cart next to Genie's chat. It reads the app-wide cart, which Genie's stream updates after every cart tool call
// (add_to_cart, update_cart_item, view_cart, clear_cart), so "make it two" visibly changes the cart as it happens.

import { useEffect, useRef, useState } from "react";
import { VegMark } from "../components/bits";
import { CartIcon, ChevronRight, ClockIcon } from "../components/Icons";
import { etaRange, rupees } from "../format";
import { href } from "../router";
import { useStore } from "../store";
import type { Cart } from "../types";

/** Briefly true whenever the cart's contents change, to draw the eye to the update. */
function useChangeFlash(cart: Cart | null): boolean {
  const sig = cart ? cart.items.map((l) => `${l.dish_id}x${l.quantity}`).join(",") : "";
  const prev = useRef(sig);
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    if (sig === prev.current) return;
    prev.current = sig;
    setFlash(true);
    const t = window.setTimeout(() => setFlash(false), 900);
    return () => window.clearTimeout(t);
  }, [sig]);
  return flash;
}

/** Desktop: a panel beside the chat. Always visible, so it's clear the cart updates live. */
export function GenieCartPanel() {
  const { cart } = useStore();
  const flash = useChangeFlash(cart);
  const has = !!cart && cart.item_count > 0;
  return (
    <aside className={`genie-cart ${flash ? "is-flash" : ""}`} aria-label="Your cart" aria-live="polite">
      <div className="genie-cart-head">
        <CartIcon size={18} />
        <strong>Your cart</strong>
        {has && <span className="genie-cart-count">{cart.item_count}</span>}
      </div>
      {!has ? (
        <p className="genie-cart-empty">Empty for now. Dishes appear here as Genie adds them, and update live when you say "make it two".</p>
      ) : (
        <>
          <p className="genie-cart-from">From <strong>{cart.restaurant_name}</strong></p>
          <ul className="genie-cart-items">
            {cart.items.map((l) => (
              <li key={l.dish_id}>
                <VegMark type={l.veg_type} size={12} />
                <span className="genie-cart-name">{l.quantity} × {l.name}</span>
                <span>{rupees(l.line_total)}</span>
              </li>
            ))}
          </ul>
          <div className="genie-cart-total"><span>Total</span><strong>{rupees(cart.total)}</strong></div>
          {cart.eta_minutes != null && <p className="genie-cart-eta"><ClockIcon size={14} /> {etaRange(cart.eta_minutes)}</p>}
          <a className="btn btn-outline btn-block genie-cart-cta" href={href("/checkout")}>Review at checkout</a>
          <p className="genie-cart-hint">Or ask Genie to place it: you'll see the bill and confirm first.</p>
        </>
      )}
    </aside>
  );
}

/** Narrow screens: a one-line strip above the message box, only when the cart has something. */
export function GenieCartStrip() {
  const { cart } = useStore();
  const flash = useChangeFlash(cart);
  if (!cart || cart.item_count === 0) return null;
  return (
    <a className={`genie-cart-strip ${flash ? "is-flash" : ""}`} href={href("/checkout")} aria-live="polite">
      <CartIcon size={16} />
      <span className="genie-cart-strip-text">
        <strong>{cart.item_count} item{cart.item_count > 1 ? "s" : ""} · {rupees(cart.total)}</strong>
        <span> from {cart.restaurant_name}</span>
      </span>
      <ChevronRight size={16} />
    </a>
  );
}
