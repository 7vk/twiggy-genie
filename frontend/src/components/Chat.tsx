import { useEffect, useRef } from "react";
import type { ChatMessage, Profile } from "../types";
import { ChatInput } from "./ChatInput";
import { ConstraintChips } from "./ConstraintChips";
import { GenieAvatar, MessageView } from "./MessageView";

const EXAMPLES = [
  { emoji: "🌶", text: "Something spicy under ₹300 that arrives in 30 minutes" },
  { emoji: "🥗", text: "A light Jain lunch" },
  { emoji: "🔁", text: "Order my usual" },
  { emoji: "🍗", text: "Chicken biryani for two" },
  { emoji: "🍮", text: "Kuch meetha bhejo under 150" },
  { emoji: "🛵", text: "Track my order" },
];

interface Props {
  user: Profile;
  messages: ChatMessage[];
  streaming: boolean;
  loading: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
  onReset: () => void;
  speak: { supported: boolean; enabled: boolean; speaking: boolean; toggle: () => void };
}

export function Chat({ user, messages, streaming, loading, onSend, onStop, onReset, speak }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  const onScroll = () => {
    const el = scrollRef.current;
    if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  };

  useEffect(() => {
    const el = scrollRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  useEffect(() => {
    stick.current = true;
  }, [messages.length]);

  const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant");
  const firstName = user.name.split(/\s+/)[0] || "there";

  return (
    <section className="chat" aria-labelledby="chat-title">
      <header className="chat-head">
        <div className="chat-title">
          <GenieAvatar />
          <div>
            <h2 id="chat-title">Genie</h2>
            <span className="chat-status">
              <span className={`status-dot ${streaming ? "is-busy" : ""}`} aria-hidden="true" />
              {streaming ? "Working on it…" : "Your AI ordering agent"}
            </span>
          </div>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onReset} disabled={messages.length === 0 && !streaming}>
          ＋ New chat
        </button>
      </header>

      <div className="chat-scroll" ref={scrollRef} onScroll={onScroll} aria-live="polite" aria-busy={streaming} aria-relevant="additions text">
        {loading ? (
          <div className="chat-loading"><span className="spinner spinner-dark" aria-hidden="true" /> Loading your conversation…</div>
        ) : messages.length === 0 ? (
          <div className="welcome">
            <div className="welcome-badge" aria-hidden="true">✦</div>
            <h3>Hi {firstName}, what are you craving?</h3>
            <p className="muted">
              Describe it in your own words. Genie searches nearby restaurants, respects your diet and allergies,
              builds the cart and asks before it orders.
            </p>
            <div className="examples">
              {EXAMPLES.map((ex) => (
                <button key={ex.text} type="button" className="example" onClick={() => onSend(ex.text)} disabled={streaming}>
                  <span className="example-emoji" aria-hidden="true">{ex.emoji}</span>
                  <span>{ex.text}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <MessageView key={m.id} message={m} isLatest={m === lastAssistant} busy={streaming} onSend={onSend} />
          ))
        )}
      </div>

      <div className="chat-foot">
        <ConstraintChips user={user} />
        <ChatInput busy={streaming} onSend={onSend} onStop={onStop} speak={speak} />
      </div>
    </section>
  );
}
