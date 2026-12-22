import { useStore } from "../store";
import { CheckIcon, CloseIcon, InfoIcon, ShieldIcon } from "./Icons";

export function Toasts() {
  const { toasts, dismissToast } = useStore();
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.tone}`}>
          <span className="toast-icon">
            {t.tone === "safety" ? <ShieldIcon size={18} /> : t.tone === "success" ? <CheckIcon size={18} /> : <InfoIcon size={18} />}
          </span>
          <span className="toast-text">{t.text}</span>
          <button type="button" className="toast-x" onClick={() => dismissToast(t.id)} aria-label="Dismiss">
            <CloseIcon size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
