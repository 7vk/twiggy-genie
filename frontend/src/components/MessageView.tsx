import { Markdown } from "../markdown";
import { seconds } from "../format";
import type { ChatMessage } from "../types";
import { OrderPlacedCard } from "./OrderPlacedCard";
import { PreviewCard } from "./PreviewCard";
import { ToolChip } from "./ToolChip";

interface Props {
  message: ChatMessage;
  isLatest: boolean;
  busy: boolean;
  onSend: (text: string) => void;
}

export function GenieAvatar() {
  return (
    <span className="genie-avatar" aria-hidden="true">
      ✦
    </span>
  );
}

export function MessageView({ message, isLatest, busy, onSend }: Props) {
  if (message.role === "user") {
    const text = message.parts.map((p) => (p.kind === "text" ? p.text : "")).join("");
    return (
      <div className="msg msg-user">
        <div className="bubble bubble-user">{text}</div>
      </div>
    );
  }

  const last = message.parts[message.parts.length - 1];
  const thinking = message.streaming && (!last || last.kind === "tool" && last.tool.status !== "running");
  const stats = message.stats;

  return (
    <div className="msg msg-genie">
      <GenieAvatar />
      <div className="msg-content">
        <span className="sr-only">Genie says:</span>
        {message.parts.map((p, i) => {
          switch (p.kind) {
            case "text": {
              const caret = message.streaming && i === message.parts.length - 1;
              return (
                <div key={i} className={`bubble bubble-genie ${caret ? "has-caret" : ""}`}>
                  <Markdown text={p.text} />
                </div>
              );
            }
            case "tool":
              return <ToolChip key={p.tool.id + i} tool={p.tool} />;
            case "preview":
              return (
                <PreviewCard
                  key={p.preview.confirmation_id + i}
                  preview={p.preview}
                  active={isLatest && !busy}
                  onConfirm={() => onSend("yes")}
                  onDecline={() => onSend("no, don't place it")}
                />
              );
            case "order":
              return <OrderPlacedCard key={p.order.order_id + i} order={p.order} />;
            case "error":
              return (
                <div key={i} className="bubble bubble-error" role="alert">
                  <strong>Oops.</strong> {p.message}
                </div>
              );
            default:
              return null;
          }
        })}
        {thinking && (
          <div className="typing" aria-label="Genie is thinking">
            <span /><span /><span />
          </div>
        )}
        {stats && !message.streaming && (
          <div className="msg-stats">
            {stats.tool_calls} {stats.tool_calls === 1 ? "tool" : "tools"} · {seconds(stats.latency_ms)}
            {typeof stats.cost_usd === "number" && stats.cost_usd > 0 ? ` · $${stats.cost_usd.toFixed(4)}` : ""}
          </div>
        )}
      </div>
    </div>
  );
}
