import { useState } from "react";
import { api, errorMessage } from "../api";
import { isTerminal, rupees, shortDate, STATUS_LABEL } from "../format";
import type { Order } from "../types";
import { OrderTracker } from "./OrderTracker";

interface Props {
  orders: Order[];
  loading: boolean;
  onOrder: (o: Order) => void;
}

function itemsLine(o: Order): string {
  return o.items.map((it) => `${it.name} ×${it.quantity}`).join(", ");
}

function ActiveOrder({ order, onOrder }: { order: Order; onOrder: (o: Order) => void }) {
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cancel = async () => {
    if (!window.confirm(`Cancel your order from ${order.restaurant_name}?`)) return;
    setCancelling(true);
    setError(null);
    try {
      onOrder(await api.cancelOrder(order.order_id, "Cancelled from web app"));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setCancelling(false);
    }
  };

  return (
    <li className="order order-active">
      <div className="order-top">
        <div>
          <span className="live-pill"><span className="live-dot" aria-hidden="true" /> Live</span>
          <strong className="order-rest">{order.restaurant_name}</strong>
        </div>
        <div className="eta-big" aria-live="polite">
          {order.minutes_remaining != null ? (
            <>
              <strong>{order.minutes_remaining}</strong>
              <span>min</span>
            </>
          ) : (
            <span className="small">{STATUS_LABEL[order.status]}</span>
          )}
        </div>
      </div>
      <OrderTracker order={order} />
      {order.message && <p className="order-msg">{order.message}</p>}
      <p className="muted small order-items">{itemsLine(order)}</p>
      <div className="order-foot">
        <span className="muted small">#{order.order_id} · {rupees(order.total)}</span>
        {order.can_cancel && (
          <button type="button" className="link-btn danger" onClick={cancel} disabled={cancelling}>
            {cancelling ? "Cancelling…" : "Cancel order"}
          </button>
        )}
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </li>
  );
}

export function OrdersPanel({ orders, loading, onOrder }: Props) {
  const active = orders.filter((o) => !isTerminal(o.status));
  const past = orders.filter((o) => isTerminal(o.status));

  return (
    <section className="card orders-card" aria-labelledby="orders-title">
      <header className="panel-head">
        <h2 id="orders-title">📦 Your orders</h2>
      </header>
      {loading && orders.length === 0 ? (
        <div className="skeleton-list" aria-label="Loading orders">
          <div className="skeleton" /><div className="skeleton" />
        </div>
      ) : orders.length === 0 ? (
        <div className="empty">
          <div className="empty-art" aria-hidden="true">🛵</div>
          <p>No orders yet</p>
          <span className="muted small">Placed orders show up here with live tracking.</span>
        </div>
      ) : (
        <>
          {active.length > 0 && (
            <ul className="order-list">
              {active.map((o) => <ActiveOrder key={o.order_id} order={o} onOrder={onOrder} />)}
            </ul>
          )}
          {past.length > 0 && (
            <>
              {active.length > 0 && <h3 className="sub-head">Past orders</h3>}
              <ul className="order-list">
                {past.map((o) => (
                  <li key={o.order_id} className="order order-past">
                    <div className="order-top">
                      <strong className="order-rest">{o.restaurant_name}</strong>
                      <span className={`status-badge status-${o.status.toLowerCase()}`}>{STATUS_LABEL[o.status]}</span>
                    </div>
                    <p className="muted small order-items">{itemsLine(o)}</p>
                    <div className="order-foot">
                      <span className="muted small">{shortDate(o.placed_at)}</span>
                      <strong className="small">{rupees(o.total)}</strong>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  );
}
