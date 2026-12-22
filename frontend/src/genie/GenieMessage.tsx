import { useEffect, useState } from "react";
import { CheckIcon, ChevronDown, ClockIcon, HomeIcon, InfoIcon, ShieldIcon, StarIcon } from "../components/Icons";
import { GenieMark } from "../components/Logo";
import { DishTile } from "../components/DishTile";
import { Img, Spinner, VegMark } from "../components/bits";
import { etaRange, friendlyWarning, rupees, seconds, toolLabel } from "../format";
import { Markdown } from "../markdown";
import { navigate } from "../router";
import { useStore } from "../store";
import type { ChatMessage, GenieResultGroup, Order, Preview, StepState, ToolCallState } from "../types";

export function GenieMessage({ m, isLast, busy, onSend, onChange }: {
  m: ChatMessage;
  isLast: boolean;
  busy: boolean;
  onSend: (t: string) => void;
  onChange: () => void;
}) {
  if (m.role === "user") {
    const text = m.parts.map((p) => (p.kind === "text" ? p.text : "")).join("");
    return <div className="gmsg gmsg-user"><div className="bubble-user">{text}</div></div>;
  }

  const hasText = m.parts.some((p) => p.kind === "text" && p.text.trim());
  const thinking = m.streaming && !hasText && m.steps.length === 0 && m.parts.length === 0;

  return (
    <div className="gmsg gmsg-bot">
      <span className="gmsg-avatar"><GenieMark size={28} /></span>
      <div className="gmsg-body">
        {m.steps.length > 0 && <Steps steps={m.steps} />}
        {m.steps.length === 0 && m.tools.length > 0 && <Steps steps={m.tools.map(toolAsStep)} />}
        {thinking && <span className="typing" aria-label="Genie is thinking"><i /><i /><i /></span>}
        {m.parts.map((p, i) => {
          switch (p.kind) {
            case "text":
              return p.text.trim() ? <div key={i} className="bubble-bot md">{<Markdown text={p.text} />}{m.streaming && i === m.parts.length - 1 && <span className="caret" />}</div> : null;
            case "results":
              return <Results key={i} groups={p.groups} />;
            case "preview":
              return <PreviewCard key={i} p={p.preview} active={isLast && !busy} onSend={onSend} onChange={onChange} />;
            case "order":
              return <OrderCard key={i} o={p.order} />;
            case "error":
              return <div key={i} className="bubble-err"><InfoIcon size={16} /> {p.message}</div>;
            default:
              return null;
          }
        })}
        {m.tools.length > 0 && !m.streaming && <Trace tools={m.tools} stats={m.stats} />}
        {isLast && !busy && m.suggestions && m.suggestions.length > 0 && (
          <div className="gsugs">
            {m.suggestions.map((s) => <button key={s} type="button" className="prompt-chip prompt-chip-sm" onClick={() => onSend(s)}>{s}</button>)}
          </div>
        )}
      </div>
    </div>
  );
}

const FRIENDLY: Record<string, string> = {
  search_dishes: "Looking through menus",
  search_restaurants: "Finding restaurants",
  get_menu: "Reading the menu",
  add_to_cart: "Adding to your cart",
  view_cart: "Checking your cart",
  update_cart_item: "Updating your cart",
  clear_cart: "Clearing your cart",
  preview_order: "Preparing your order summary",
  place_order: "Placing your order",
  get_profile: "Checking your preferences",
  order_history: "Looking at your past orders",
  get_usual: "Finding your usual",
  track_order: "Checking on your order",
};

function toolAsStep(t: ToolCallState): StepState {
  return {
    id: t.id,
    label: FRIENDLY[t.name] ?? toolLabel(t.name).replace(/^\w/, (c) => c.toUpperCase()),
    status: t.status === "running" ? "running" : t.status === "blocked" ? "blocked" : "done",
    detail: t.status === "blocked" ? t.summary : undefined,
  };
}

function Steps({ steps }: { steps: StepState[] }) {
  return (
    <ul className="gsteps" aria-live="polite">
      {steps.map((s) => (
        <li key={s.id} className={`gstep gstep-${s.status}`}>
          <span className="gstep-icon">
            {s.status === "running" ? <Spinner size={14} /> : s.status === "blocked" ? <ShieldIcon size={14} /> : <CheckIcon size={13} />}
          </span>
          <span className="gstep-label">
            {s.label}
            {s.detail && <small>{s.detail}</small>}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Trace({ tools, stats }: { tools: ToolCallState[]; stats?: ChatMessage["stats"] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`trace ${open ? "is-open" : ""}`}>
      <button type="button" className="trace-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        How Genie did this
        <span className="muted">· {tools.length} step{tools.length > 1 ? "s" : ""}{stats?.latency_ms ? ` · ${seconds(stats.latency_ms)}` : ""}</span>
        <ChevronDown size={14} className={open ? "rot" : ""} />
      </button>
      {open && (
        <ol className="trace-list">
          {tools.map((t) => (
            <li key={t.id} className={`trace-item trace-${t.status}`}>
              <div className="trace-row">
                <code>{t.name}</code>
                <span className={`trace-badge trace-badge-${t.status}`}>{t.status === "ok" ? "ok" : t.status}</span>
                {t.durationMs != null && <span className="muted">{seconds(t.durationMs)}</span>}
              </div>
              <pre className="trace-args">{JSON.stringify(t.arguments, null, 0)}</pre>
              {t.summary && <p className="trace-sum">{t.summary}</p>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function Results({ groups }: { groups: GenieResultGroup[] }) {
  return (
    <div className="gresults">
      {groups.map((g) => (
        <div key={g.restaurant_id} className="gresult-group">
          <div className="gresult-head">
            <Img src={g.image} alt="" className="gresult-logo" label={g.name} />
            <a href={`#/r/${encodeURIComponent(g.restaurant_id)}`}><strong>{g.name}</strong></a>
            <span className="muted"><StarIcon size={10} /> {g.rating.toFixed(1)} · {etaRange(g.eta_minutes)}</span>
          </div>
          <div className="gresult-row">
            {g.dishes.map((d) => <DishTile key={d.dish_id} dish={d} eta={g.eta_minutes} compact />)}
          </div>
        </div>
      ))}
    </div>
  );
}

function useCountdown(iso: string): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  return Math.max(0, Math.round((new Date(iso).getTime() - now) / 1000));
}

function PreviewCard({ p, active, onSend, onChange }: { p: Preview; active: boolean; onSend: (t: string) => void; onChange: () => void }) {
  const left = useCountdown(p.expires_at);
  const expired = left === 0;
  return (
    <div className={`gpreview ${!active || expired ? "is-stale" : ""}`}>
      <div className="gpreview-head">
        <span className="eyebrow">Ready to order</span>
        <strong>{p.restaurant_name}</strong>
      </div>
      <ul className="confirm-items">
        {p.items.map((l) => (
          <li key={l.dish_id}><VegMark type={l.veg_type} size={12} /><span>{l.quantity} × {l.name}</span><span>{rupees(l.line_total)}</span></li>
        ))}
      </ul>
      <div className="gpreview-facts">
        <span><ClockIcon size={14} /> {etaRange(p.eta_minutes)}</span>
        <span><HomeIcon size={14} /> {p.delivery_address.split(",")[0]}</span>
      </div>
      {p.warnings.map((w) => <p key={w} className="notice notice-warn small"><InfoIcon size={14} /> {friendlyWarning(w)}</p>)}
      {p.requires_high_value_confirmation && <p className="notice notice-warn small"><InfoIcon size={14} /> This order is above ₹2,000.</p>}
      <div className="gpreview-total"><span>To pay</span><strong>{rupees(p.total)}</strong></div>
      {active && !expired ? (
        <>
          <button
            type="button"
            className="btn btn-primary btn-block btn-place"
            onClick={() => onSend(p.requires_high_value_confirmation ? `Yes, place it. I confirm the ${rupees(p.total)} total.` : "Yes, place the order")}
          >
            <span>Place order</span><span className="btn-place-amt">{rupees(p.total)}</span>
          </button>
          <button type="button" className="btn btn-ghost btn-block" onClick={onChange}>Change something</button>
          <p className="muted small center">Held for {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</p>
        </>
      ) : (
        expired && <p className="muted small center">This summary expired. Ask Genie to refresh it.</p>
      )}
    </div>
  );
}

function OrderCard({ o }: { o: Order }) {
  const { closeGenie } = useStore();
  return (
    <div className="gorder">
      <div className="confetti" aria-hidden>{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ ["--i" as string]: i }} />)}</div>
      <span className="gorder-check"><CheckIcon size={26} /></span>
      <strong className="gorder-title">Order placed!</strong>
      <p className="muted">{o.restaurant_name} · {rupees(o.total)} · arriving in about {o.minutes_remaining ?? o.eta_minutes} mins</p>
      <button
        type="button"
        className="btn btn-primary btn-block"
        onClick={() => {
          navigate(`/track/${encodeURIComponent(o.order_id)}`);
          if (window.innerWidth < 900) closeGenie();
        }}
      >
        Track order
      </button>
    </div>
  );
}
