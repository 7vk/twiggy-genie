import { useEffect, useState } from "react";
import { parseDate, rupees } from "../format";
import type { Preview } from "../types";

function useCountdown(expiresAt: string): number {
  const target = parseDate(expiresAt).getTime();
  const [left, setLeft] = useState(() => Math.max(0, Math.round((target - Date.now()) / 1000)));
  useEffect(() => {
    if (!Number.isFinite(target)) return;
    const t = window.setInterval(() => {
      const s = Math.max(0, Math.round((target - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) window.clearInterval(t);
    }, 1000);
    return () => window.clearInterval(t);
  }, [target]);
  return Number.isFinite(target) ? left : 0;
}

interface Props {
  preview: Preview;
  active: boolean;
  onConfirm: () => void;
  onDecline: () => void;
}

export function PreviewCard({ preview, active, onConfirm, onDecline }: Props) {
  const left = useCountdown(preview.expires_at);
  const expired = left <= 0;
  const mm = Math.floor(left / 60);
  const ss = String(left % 60).padStart(2, "0");
  const canAct = active && !expired;

  return (
    <div className={`confirm-card ${canAct ? "" : "is-inactive"}`} role="group" aria-label="Order confirmation">
      <div className="confirm-head">
        <div>
          <div className="card-eyebrow">Confirm your order</div>
          <strong className="confirm-rest">{preview.restaurant_name}</strong>
        </div>
        <span className={`countdown ${expired ? "is-expired" : left < 30 ? "is-low" : ""}`} aria-live="off">
          {expired ? "Expired" : `⏱ ${mm}:${ss}`}
        </span>
      </div>
      <ul className="confirm-items">
        {preview.items.map((it) => (
          <li key={it.dish_id}>
            <span className={`veg-mark veg-${it.veg_type}`} aria-label={it.veg_type} />
            <span className="ci-name">{it.name} <span className="muted">×{it.quantity}</span></span>
            <span>{rupees(it.line_total)}</span>
          </li>
        ))}
      </ul>
      {(preview.subtotal !== undefined || preview.delivery_fee !== undefined) && (
        <dl className="bill bill-compact">
          {preview.subtotal !== undefined && <div><dt>Item total</dt><dd>{rupees(preview.subtotal)}</dd></div>}
          {preview.delivery_fee !== undefined && <div><dt>Delivery</dt><dd>{preview.delivery_fee ? rupees(preview.delivery_fee) : "Free"}</dd></div>}
          {preview.taxes !== undefined && <div><dt>Taxes</dt><dd>{rupees(preview.taxes)}</dd></div>}
        </dl>
      )}
      <div className="confirm-total">
        <span>To pay</span>
        <strong>{rupees(preview.total)}</strong>
      </div>
      <div className="confirm-meta">
        <span>🛵 ~{preview.eta_minutes} min</span>
        <span title={preview.delivery_address}>📍 {preview.delivery_address}</span>
      </div>
      {preview.requires_high_value_confirmation && (
        <p className="warn">High-value order: please double-check the total before confirming.</p>
      )}
      {preview.warnings.map((w, i) => (
        <p key={i} className="warn">⚠ {w}</p>
      ))}
      {active && (
        <div className="confirm-actions">
          <button type="button" className="btn btn-primary" onClick={onConfirm} disabled={!canAct}>
            Yes, place order
          </button>
          <button type="button" className="btn btn-ghost" onClick={onDecline} disabled={!canAct}>
            Not now
          </button>
        </div>
      )}
      {expired && active && <p className="muted small">This confirmation expired. Ask Genie to preview the order again.</p>}
    </div>
  );
}
