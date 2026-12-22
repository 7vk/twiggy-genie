import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { api, errorMessage } from "../api";
import { Img, Spinner, VegMark } from "../components/bits";
import { BikeIcon, CheckIcon, ChevronLeft, PhoneIcon, ShieldIcon } from "../components/Icons";
import { Modal } from "../components/Modal";
import { useOrderTracking } from "../hooks/useOrderTracking";
import { clockTime, isTerminal, rupees, STATUS_HEADLINE, STATUS_LABEL, TRACK_STEPS } from "../format";
import { href } from "../router";
import { useStore } from "../store";
import type { Order } from "../types";

const STEP_COPY: Record<string, string> = {
  PLACED: "Order placed",
  ACCEPTED: "Restaurant accepted",
  PREPARING: "Food is being prepared",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
};

const FALLBACK_PROGRESS: Record<string, number> = { PLACED: 0, ACCEPTED: 0.08, PREPARING: 0.2, OUT_FOR_DELIVERY: 0.6, DELIVERED: 1, CANCELLED: 0 };

export function TrackPage({ id }: { id: string }) {
  const { toast } = useStore();
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    let alive = true;
    api.order(id).then((o) => alive && setOrder(o)).catch((e) => alive && setError(errorMessage(e)));
    window.scrollTo({ top: 0 });
    return () => {
      alive = false;
    };
  }, [id]);

  const onUpdate = useCallback((o: Order) => setOrder(o), []);
  useOrderTracking(order ? [order] : [], onUpdate, !!order);

  const cancel = async () => {
    setCancelling(true);
    try {
      setOrder(await api.cancelOrder(id, "Cancelled from the app"));
      toast("Your order was cancelled.", "info");
      setCancelOpen(false);
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setCancelling(false);
    }
  };

  if (error) return <div className="page"><div className="empty"><h2>Couldn't find that order</h2><p className="muted">{error}</p><a className="btn btn-primary" href={href("/orders")}>Your orders</a></div></div>;
  if (!order) return <div className="page"><div className="empty"><Spinner size={28} /></div></div>;

  const cancelled = order.status === "CANCELLED";
  const delivered = order.status === "DELIVERED";
  const progress = Math.min(1, Math.max(0, order.progress ?? FALLBACK_PROGRESS[order.status] ?? 0));
  const currentIdx = TRACK_STEPS.indexOf(order.status);

  return (
    <div className="page track">
      <a className="back-link" href={href("/orders")}><ChevronLeft size={18} /> Your orders</a>
      <div className="track-grid">
        <section className={`track-hero ${cancelled ? "is-cancelled" : delivered ? "is-delivered" : ""}`}>
          <div className="track-hero-head">
            <div>
              <p className="eyebrow">Order #{order.order_id.slice(-6).toUpperCase()} · {order.restaurant_name}</p>
              <h1>{STATUS_HEADLINE[order.status]}</h1>
              <p className="track-msg">{delivered ? "Hope it tastes as good as it looks." : cancelled ? "You haven't been charged." : `Arriving at ${order.delivery_address.split(",")[0]}`}</p>
            </div>
            {!isTerminal(order.status) && (
              <div className="eta-pill" aria-live="polite">
                <strong>{order.minutes_remaining ?? order.eta_minutes}</strong>
                <span>mins</span>
              </div>
            )}
          </div>
          <RouteMap progress={progress} status={order.status} />
        </section>

        <div className="track-side">
          <section className="card">
            <h2 className="card-title">Order status</h2>
            <ol className="timeline">
              {TRACK_STEPS.map((s, i) => {
                const step = order.timeline.find((t) => t.status === s);
                const done = !cancelled && (step?.done || i <= currentIdx);
                const current = !cancelled && i === currentIdx && !delivered;
                return (
                  <li key={s} className={`${done ? "is-done" : ""} ${current ? "is-current" : ""}`}>
                    <span className="tl-dot">{done && !current ? <CheckIcon size={12} /> : null}</span>
                    <span className="tl-label">{STEP_COPY[s] ?? STATUS_LABEL[s]}</span>
                    <span className="tl-time">{step?.at && done ? clockTime(step.at) : ""}</span>
                  </li>
                );
              })}
            </ol>
            {cancelled && <p className="notice notice-warn">This order was cancelled. You haven't been charged.</p>}
          </section>

          {order.rider_name && !cancelled && (
            <section className="card rider">
              <span className="rider-avatar"><BikeIcon size={22} /></span>
              <div>
                <strong>{order.rider_name}</strong>
                <p className="muted small">{order.status === "OUT_FOR_DELIVERY" ? "is on the way with your order" : delivered ? "delivered your order" : "will pick up your order soon"}</p>
              </div>
              <button type="button" className="icon-btn icon-btn-outline" aria-label={`Call ${order.rider_name}`} onClick={() => toast("Calling is disabled in this demo.")}>
                <PhoneIcon size={18} />
              </button>
            </section>
          )}

          <section className="card">
            <div className="track-rest">
              <Img src={order.restaurant_image} alt={order.restaurant_name} className="track-rest-img" />
              <div>
                <strong>{order.restaurant_name}</strong>
                <p className="muted small">{order.delivery_address}</p>
              </div>
            </div>
            <ul className="confirm-items">
              {order.items.map((l) => (
                <li key={l.dish_id}><VegMark type={l.veg_type} size={12} /><span>{l.quantity} × {l.name}</span><span>{rupees(l.line_total)}</span></li>
              ))}
            </ul>
            <div className="bill-row bill-total"><span>Total paid</span><span>{rupees(order.total)}</span></div>
            <p className="bill-safe"><ShieldIcon size={14} /> Checked against your diet and allergies</p>
            {order.can_cancel && (
              <button type="button" className="btn btn-ghost-danger btn-block" onClick={() => setCancelOpen(true)}>Cancel order</button>
            )}
          </section>
        </div>
      </div>

      <Modal open={cancelOpen} onClose={() => setCancelOpen(false)} title="Cancel this order?" size="sm">
        <p>The restaurant may already be preparing your food. You won't be charged.</p>
        <div className="btn-row">
          <button type="button" className="btn btn-outline" onClick={() => setCancelOpen(false)}>Keep order</button>
          <button type="button" className="btn btn-danger" onClick={cancel} disabled={cancelling}>{cancelling ? <Spinner /> : null} Yes, cancel</button>
        </div>
      </Modal>
    </div>
  );
}

/** Illustrated route: a curved road from the restaurant to home with the rider placed by progress. */
function RouteMap({ progress, status }: { progress: number; status: string }) {
  const path = "M70 190 C 150 190, 160 70, 260 90 S 380 170, 470 60";
  const pathRef = useRef<SVGPathElement>(null);
  const [geo, setGeo] = useState({ x: 70, y: 190, len: 600 });
  useLayoutEffect(() => {
    const el = pathRef.current;
    if (!el) return;
    const len = el.getTotalLength();
    const p = el.getPointAtLength(len * progress);
    setGeo({ x: p.x, y: p.y, len });
  }, [progress]);
  const pt = geo;
  const len = geo.len;
  const moving = status === "OUT_FOR_DELIVERY";
  return (
    <div className="routemap">
      <svg viewBox="0 0 540 250" role="img" aria-label={`Delivery ${Math.round(progress * 100)}% complete`}>
        <defs>
          <pattern id="blocks" width="44" height="44" patternUnits="userSpaceOnUse">
            <rect width="44" height="44" fill="var(--map-bg)" />
            <rect x="4" y="4" width="36" height="36" rx="6" fill="var(--map-block)" />
          </pattern>
        </defs>
        <rect width="540" height="250" fill="url(#blocks)" />
        <path d="M0 130 H540" stroke="var(--map-road)" strokeWidth="14" />
        <path d="M300 0 V250" stroke="var(--map-road)" strokeWidth="14" />
        <circle cx="430" cy="200" r="34" fill="var(--map-park)" />
        <path d={path} stroke="#fff" strokeWidth="14" fill="none" strokeLinecap="round" />
        <path ref={pathRef} d={path} stroke="var(--line-strong)" strokeWidth="5" fill="none" strokeDasharray="2 10" strokeLinecap="round" />
        <path d={path} stroke="var(--brand)" strokeWidth="5" fill="none" strokeLinecap="round" strokeDasharray={`${len * progress} ${len}`} className="route-done" />
        {status !== "CANCELLED" && (
          <g transform={`translate(${pt.x} ${pt.y})`} className={`rider-dot ${moving ? "is-moving" : ""}`}>
            <circle r="22" fill="var(--brand)" opacity=".18" className="rider-pulse" />
            <circle r="13" fill="#fff" stroke="var(--brand)" strokeWidth="3" />
            <path d="M-6 3a2.5 2.5 0 1 0 0 .1M6 3a2.5 2.5 0 1 0 0 .1M-6 3h5l3-5h-3M2 -2l4 5" stroke="var(--brand)" strokeWidth="1.8" fill="none" strokeLinecap="round" />
          </g>
        )}
        <g transform="translate(70 190)">
          <circle r="18" fill="var(--ink)" />
          <path d="M-6 -6v5a3 3 0 0 0 6 0v-5M-3 -6v12M4 -6c3 0 3 6 0 7v5" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" />
        </g>
        <g transform="translate(470 60)">
          <circle r="18" fill="var(--brand)" />
          <path d="M-7 1 0 -6 7 1M-5 -1v7h10v-7" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      </svg>
      <div className="routemap-legend">
        <span><i className="lg-rest" /> Restaurant</span>
        <span><i className="lg-home" /> Home</span>
      </div>
    </div>
  );
}
