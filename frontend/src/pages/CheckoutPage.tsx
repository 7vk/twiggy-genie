import { useEffect, useState } from "react";
import { api, ApiError, errorMessage } from "../api";
import { AddButton } from "../components/AddButton";
import { Img, Spinner, VegMark } from "../components/bits";
import { CartIcon, ChevronLeft, ClockIcon, HomeIcon, InfoIcon, ShieldIcon, SparkleIcon } from "../components/Icons";
import { Modal } from "../components/Modal";
import { etaRange, friendlyWarning, rupees } from "../format";
import { href, navigate } from "../router";
import { useStore } from "../store";
import type { Preview } from "../types";

export function CheckoutPage() {
  const { cart, user, refreshCart, openGenie, toast } = useStore();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [highValue, setHighValue] = useState(false);
  const [busy, setBusy] = useState<"preview" | "place" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    void refreshCart();
  }, [refreshCart]);

  useEffect(() => {
    if (!preview) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [preview]);

  const startCheckout = async () => {
    setBusy("preview");
    setError(null);
    try {
      setPreview(await api.preview());
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const place = async (ack: boolean) => {
    if (!preview) return;
    if (preview.requires_high_value_confirmation && !ack) {
      setHighValue(true);
      return;
    }
    setBusy("place");
    setError(null);
    try {
      const order = await api.placeOrder(preview.confirmation_id, ack, Boolean(preview.requires_budget_confirmation));
      setPreview(null);
      setHighValue(false);
      await refreshCart();
      toast("Order placed! Tracking it live.", "success");
      navigate(`/track/${encodeURIComponent(order.order_id)}`);
    } catch (e) {
      if (e instanceof ApiError && e.code?.startsWith("CONFIRMATION")) {
        setPreview(null);
        setHighValue(false);
        setError("That confirmation expired. Please review your order again.");
      } else if (e instanceof ApiError && e.code === "HIGH_VALUE_CONFIRMATION_REQUIRED") {
        setHighValue(true);
      } else {
        setError(errorMessage(e));
      }
    } finally {
      setBusy(null);
    }
  };

  if (!cart) {
    return <div className="page"><div className="empty"><Spinner size={28} /></div></div>;
  }

  if (cart.item_count === 0) {
    return (
      <div className="page">
        <div className="empty empty-cart">
          <div className="empty-art"><CartIcon size={44} /></div>
          <h2>Your cart is empty</h2>
          <p className="muted">Good food is always cooking. Go ahead, order some yummy items from the menu.</p>
          <div className="empty-actions">
            <a className="btn btn-primary" href={href("/explore")}>See restaurants near you</a>
            <button type="button" className="btn btn-outline" onClick={() => openGenie()}><SparkleIcon size={16} /> Ask Genie</button>
          </div>
        </div>
      </div>
    );
  }

  const budget = user?.default_budget ?? 0;
  const secsLeft = preview ? Math.max(0, Math.round((new Date(preview.expires_at).getTime() - now) / 1000)) : 0;

  return (
    <div className="page checkout">
      <a className="back-link" href={cart.restaurant_id ? href(`/r/${encodeURIComponent(cart.restaurant_id)}`) : href("/explore")}>
        <ChevronLeft size={18} /> Add more items
      </a>
      <div className="checkout-grid">
        <div className="checkout-main">
          <section className="card co-rest">
            <Img src={cart.restaurant_image} alt={cart.restaurant_name ?? ""} className="co-rest-img" label={cart.restaurant_name ?? "T"} />
            <div>
              <h1>{cart.restaurant_name}</h1>
              <p className="muted"><ClockIcon size={14} /> Delivery in {etaRange(cart.eta_minutes)}</p>
            </div>
          </section>

          <section className="card co-items">
            {cart.items.map((l) => (
              <div key={l.dish_id} className="co-line">
                <VegMark type={l.veg_type} size={13} />
                <div className="co-line-name">
                  <span>{l.name}</span>
                  <small className="muted">{rupees(l.price)}</small>
                </div>
                <AddButton size="sm" dish={{ dish_id: l.dish_id, name: l.name, restaurant_id: cart.restaurant_id ?? "", restaurant_name: cart.restaurant_name ?? "" }} />
                <span className="co-line-total">{rupees(l.line_total)}</span>
              </div>
            ))}
          </section>

          {cart.warnings.length > 0 && (
            <section className="notice notice-warn">
              <InfoIcon size={18} />
              <div>{cart.warnings.map((w) => <p key={w}>{friendlyWarning(w)}</p>)}</div>
            </section>
          )}
          {budget > 0 && cart.total > budget && !cart.warnings.some((w) => /budget/i.test(w)) && (
            <section className="notice notice-warn">
              <InfoIcon size={18} />
              <p>This is {rupees(cart.total - budget)} over your usual budget of {rupees(budget)}.</p>
            </section>
          )}

          <section className="card co-address">
            <span className="co-address-icon"><HomeIcon size={20} /></span>
            <div>
              <strong>Deliver to Home</strong>
              <p className="muted">{user?.address}</p>
            </div>
            <a className="linkish" href={href("/profile")}>Change</a>
          </section>
        </div>

        <aside className="checkout-side">
          <section className="card bill">
            <h2>Bill details</h2>
            <div className="bill-row"><span>Item total</span><span>{rupees(cart.subtotal)}</span></div>
            <div className="bill-row"><span>Delivery fee</span>{cart.delivery_fee ? <span>{rupees(cart.delivery_fee)}</span> : <span className="free"><s>₹40</s> FREE</span>}</div>
            <div className="bill-row"><span>Taxes &amp; charges</span><span>{cart.taxes ? rupees(cart.taxes) : "Included"}</span></div>
            <div className="bill-row bill-total"><span>To pay</span><span>{rupees(cart.total)}</span></div>
            <p className="bill-safe"><ShieldIcon size={14} /> Every item was checked against your diet and allergies.</p>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button type="button" className="btn btn-primary btn-lg btn-block btn-place" onClick={startCheckout} disabled={busy !== null}>
              {busy === "preview" ? <Spinner /> : null}
              <span>Place order</span>
              <span className="btn-place-amt">{rupees(cart.total)}</span>
            </button>
            <p className="muted small center">Pay on delivery · Cash or UPI</p>
          </section>
        </aside>
      </div>

      <Modal open={!!preview && !highValue} onClose={() => setPreview(null)} title="Confirm your order">
        {preview && (
          <div className="confirm">
            <p className="confirm-rest">{preview.restaurant_name}</p>
            <ul className="confirm-items">
              {preview.items.map((l) => (
                <li key={l.dish_id}><VegMark type={l.veg_type} size={12} /><span>{l.quantity} × {l.name}</span><span>{rupees(l.line_total)}</span></li>
              ))}
            </ul>
            <div className="confirm-facts">
              <div><span className="muted">Arriving in</span><strong>{etaRange(preview.eta_minutes)}</strong></div>
              <div><span className="muted">To</span><strong>{preview.delivery_address}</strong></div>
            </div>
            {preview.warnings.map((w) => <p key={w} className="notice notice-warn"><InfoIcon size={16} /> {friendlyWarning(w)}</p>)}
            <p className="muted small">{secsLeft > 0 ? `This price is held for ${Math.floor(secsLeft / 60)}:${String(secsLeft % 60).padStart(2, "0")}` : "This confirmation expired. Close and try again."}</p>
            <button type="button" className="btn btn-primary btn-lg btn-block btn-place" onClick={() => place(false)} disabled={busy !== null || secsLeft === 0}>
              {busy === "place" ? <Spinner /> : null}
              <span>Confirm &amp; place</span><span className="btn-place-amt">{rupees(preview.total)}</span>
            </button>
          </div>
        )}
      </Modal>

      <Modal open={highValue} onClose={() => setHighValue(false)} title="Just checking" size="sm">
        {preview && (
          <div className="confirm">
            <p>This order is <strong>{rupees(preview.total)}</strong>, above ₹2,000. Are you sure you want to place it?</p>
            <div className="btn-row">
              <button type="button" className="btn btn-outline" onClick={() => setHighValue(false)}>Go back</button>
              <button type="button" className="btn btn-primary" onClick={() => place(true)} disabled={busy !== null}>
                {busy === "place" ? <Spinner /> : null} Yes, place order
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
