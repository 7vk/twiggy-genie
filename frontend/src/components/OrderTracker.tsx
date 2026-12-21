import { clockTime, STATUS_LABEL, TRACK_STEPS } from "../format";
import type { Order } from "../types";

const STEP_ICON: Record<string, string> = {
  PLACED: "📝",
  ACCEPTED: "👍",
  PREPARING: "🍳",
  OUT_FOR_DELIVERY: "🛵",
  DELIVERED: "🏠",
};

export function OrderTracker({ order }: { order: Order }) {
  const current = Math.max(0, TRACK_STEPS.indexOf(order.status));
  const at = new Map(order.timeline.map((t) => [t.status, t.at]));
  const pct = (current / (TRACK_STEPS.length - 1)) * 100;

  return (
    <div className="tracker">
      <div className="tracker-bar" aria-hidden="true">
        <div className="tracker-fill" style={{ width: `${pct}%` }} />
      </div>
      <ol className="tracker-steps" aria-label="Order progress">
        {TRACK_STEPS.map((s, i) => {
          const state = i < current ? "done" : i === current ? "current" : "todo";
          const when = at.get(s);
          return (
            <li key={s} className={`step step-${state}`} aria-current={state === "current" ? "step" : undefined}>
              <span className="step-dot" aria-hidden="true">{state === "done" ? "✓" : STEP_ICON[s]}</span>
              <span className="step-label">{STATUS_LABEL[s]}</span>
              {when && <span className="step-time">{clockTime(when)}</span>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
