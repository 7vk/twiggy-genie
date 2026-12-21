import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useSpeechRecognition } from "../hooks/useSpeech";

interface Props {
  busy: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
  speak: { supported: boolean; enabled: boolean; speaking: boolean; toggle: () => void };
}

export function ChatInput({ busy, onSend, onStop, speak }: Props) {
  const [text, setText] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  const mic = useSpeechRecognition((finalText) => {
    if (busy) setText(finalText);
    else onSend(finalText);
  });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text, mic.interim]);

  useEffect(() => {
    if (!busy) ref.current?.focus({ preventScroll: true });
  }, [busy]);

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (busy || !text.trim()) return;
    onSend(text);
    setText("");
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  const shown = mic.listening ? mic.interim : text;

  return (
    <form className={`composer ${mic.listening ? "is-listening" : ""}`} onSubmit={submit}>
      <label htmlFor="chat-input" className="sr-only">Message Genie</label>
      <textarea
        id="chat-input"
        ref={ref}
        rows={1}
        value={shown}
        placeholder={mic.listening ? "Listening… speak now" : busy ? "Genie is working on it…" : "Ask Genie for anything on the menu…"}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKey}
        disabled={busy || mic.listening}
        maxLength={2000}
      />
      <div className="composer-actions">
        {speak.supported && (
          <button
            type="button"
            className={`icon-btn ${speak.enabled ? "is-on" : ""}`}
            onClick={speak.toggle}
            aria-pressed={speak.enabled}
            aria-label={speak.enabled ? "Stop reading replies aloud" : "Read replies aloud"}
            title={speak.enabled ? "Voice replies on" : "Voice replies off"}
          >
            <span aria-hidden="true">{speak.enabled ? (speak.speaking ? "🔊" : "🔉") : "🔈"}</span>
          </button>
        )}
        {mic.supported && (
          <button
            type="button"
            className={`icon-btn mic ${mic.listening ? "is-recording" : ""}`}
            onClick={mic.listening ? mic.stop : mic.start}
            disabled={busy && !mic.listening}
            aria-pressed={mic.listening}
            aria-label={mic.listening ? "Stop voice input" : "Speak your order"}
            title="Voice input (English / Hinglish)"
          >
            <span aria-hidden="true">🎤</span>
          </button>
        )}
        {busy ? (
          <button type="button" className="btn btn-dark send-btn" onClick={onStop} aria-label="Stop generating">
            <span className="stop-square" aria-hidden="true" />
          </button>
        ) : (
          <button type="submit" className="btn btn-primary send-btn" disabled={!text.trim()} aria-label="Send message">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12.6 2-12.6 2z" fill="currentColor" />
            </svg>
          </button>
        )}
      </div>
      {mic.error && (
        <p className="composer-error" role="status">
          {mic.error}{" "}
          <button type="button" className="link-btn" onClick={mic.clearError}>Dismiss</button>
        </p>
      )}
    </form>
  );
}
