import { useEffect, useState } from "react";
import { api, errorMessage } from "../api";
import { Img, Skeleton } from "../components/bits";
import { ChevronRight, ReceiptIcon, RefreshIcon } from "../components/Icons";
import { isTerminal, rupees, shortDate, STATUS_LABEL } from "../format";
import { href } from "../router";
import { useStore } from "../store";
import type { Order } from "../types";

export function OrdersPage() {
  const { openGenie } = useStore();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.orders(20).then((h) => setOrders(h.orders)).catch((e) => setError(errorMessage(e)));
  }, []);

  const active = orders?.filter((o) => !isTerminal(o.status)) ?? [];
  const past = orders?.filter((o) => isTerminal(o.status)) ?? [];

  return (
    <div className="page orders">
      <h1 className="page-title">Your orders</h1>
      {error && <p className="form-error">{error}</p>}
      {!orders && !error && (
        <div className="olist">{Array.from({ length: 3 }, (_, i) => <div key={i} className="ocard"><Skeleton className="ocard-img" /><div><Skeleton style={{ width: 180, height: 16 }} /><Skeleton style={{ width: 240, height: 13, marginTop: 10 }} /></div></div>)}</div>
      )}
      {orders && orders.length === 0 && (
        <div className="empty">
          <div className="empty-art"><ReceiptIcon size={40} /></div>
          <h2>No orders yet</h2>
          <p className="muted">Once you order, you'll find it here to track or reorder.</p>
          <a className="btn btn-primary" href={href("/explore")}>Start exploring</a>
        </div>
      )}
      {active.length > 0 && (
        <section className="section">
          <h2 className="section-title">Active</h2>
          <div className="olist">{active.map((o) => <OrderCard key={o.order_id} o={o} onReorder={() => openGenie(`Reorder my order from ${o.restaurant_name}`)} />)}</div>
        </section>
      )}
      {past.length > 0 && (
        <section className="section">
          <h2 className="section-title">Past orders</h2>
          <div className="olist">{past.map((o) => <OrderCard key={o.order_id} o={o} onReorder={() => openGenie(`Reorder ${o.items.map((l) => `${l.quantity} ${l.name}`).join(", ")} from ${o.restaurant_name}`)} />)}</div>
        </section>
      )}
    </div>
  );
}

function OrderCard({ o, onReorder }: { o: Order; onReorder: () => void }) {
  const live = !isTerminal(o.status);
  return (
    <article className={`ocard ${live ? "is-live" : ""}`}>
      <Img src={o.restaurant_image} alt={o.restaurant_name} className="ocard-img" />
      <div className="ocard-body">
        <div className="ocard-top">
          <div>
            <h3>{o.restaurant_name}</h3>
            <p className="muted small">{shortDate(o.placed_at)} · {rupees(o.total)}</p>
          </div>
          <span className={`status status-${o.status.toLowerCase()}`}>{live && <i className="live-dot" />}{STATUS_LABEL[o.status]}</span>
        </div>
        <p className="ocard-items">{o.items.map((l) => `${l.name} × ${l.quantity}`).join(", ")}</p>
        <div className="ocard-actions">
          {live ? (
            <a className="btn btn-primary btn-sm" href={href(`/track/${encodeURIComponent(o.order_id)}`)}>Track order <ChevronRight size={16} /></a>
          ) : (
            <>
              <button type="button" className="btn btn-outline btn-sm" onClick={onReorder}><RefreshIcon size={15} /> Reorder</button>
              <a className="linkish small" href={href(`/track/${encodeURIComponent(o.order_id)}`)}>View details</a>
            </>
          )}
        </div>
      </div>
    </article>
  );
}
