import { rupees, STATUS_LABEL } from "../format";
import type { Order } from "../types";

export function OrderPlacedCard({ order }: { order: Order }) {
  const count = order.items.reduce((n, it) => n + it.quantity, 0);
  return (
    <div className="placed-card" role="status">
      <div className="placed-check" aria-hidden="true">✓</div>
      <div className="placed-body">
        <strong>Order placed with {order.restaurant_name}</strong>
        <span className="muted small">
          #{order.order_id} · {count} {count === 1 ? "item" : "items"} · {rupees(order.total)}
        </span>
        <span className="small">
          {STATUS_LABEL[order.status]} · arriving in ~{order.minutes_remaining ?? order.eta_minutes} min. Tracking live in Your orders.
        </span>
      </div>
    </div>
  );
}
