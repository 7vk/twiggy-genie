// Genie: the food concierge. Right-side drawer on desktop, full-screen sheet on mobile.
// Always mounted so the conversation survives closing and navigating.

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { CloseIcon, MicIcon, RefreshIcon, SendIcon, SpeakerIcon, SpeakerOffIcon } from "../components/Icons";
import { GenieMark } from "../components/Logo";
import { useGenie } from "../hooks/useGenie";
import { useSpeechRecognition, useSpeechSynthesis } from "../hooks/useSpeech";
import { plainText } from "../markdown";
import { firstName } from "../format";
import { useStore } from "../store";
import { GenieMessage } from "./GenieMessage";

const STARTERS = [
  "Something spicy under ₹300 in 30 min",
  "Kuch meetha bhejo under 150",
  "Order my usual",
  "Healthy lunch for two",
  "Best biryani near me",
  "Comfort food, it's raining",
];

export function GenieDrawer() {
  const { genieOpen, closeGenie, genieQueue, clearGenieQueue, setCart, refreshCart, user } = useStore();
  const tts = useSpeechSynthesis();
  const ttsRef = useRef(tts);
  ttsRef.current = tts;

  const genie = useGenie(
    {
      onCart: setCart,
      onOrder: () => void refreshCart(),
      onTurnDone: (t) => {
        void refreshCart();
        if (ttsRef.current.enabled && t) ttsRef.current.speak(plainText(t));
      },
    },
    genieOpen,
  );

  const [input, setInput] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  const send = useCallback(
    (text: string) => {
      if (!text.trim()) return;
      ttsRef.current.cancel();
      stick.current = true;
      void genie.send(text);
    },
    [genie],
  );

  const mic = useSpeechRecognition((t) => send(t));

  useEffect(() => {
    if (genieOpen && genieQueue && !genie.streaming && !genie.loadingHistory) {
      send(genieQueue);
      clearGenieQueue();
    }
  }, [genieOpen, genieQueue, genie.streaming, genie.loadingHistory, send, clearGenieQueue]);

  useEffect(() => {
    if (genieOpen) window.setTimeout(() => inputRef.current?.focus(), 250);
  }, [genieOpen]);

  useEffect(() => {
    if (!genieOpen) return;
    const onKey = (e: globalThis.KeyboardEvent) => e.key === "Escape" && closeGenie();
    window.addEventListener("keydown", onKey);
    document.body.classList.add("genie-locked");
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.classList.remove("genie-locked");
    };
  }, [genieOpen, closeGenie]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [genie.messages]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  const submit = () => {
    if (genie.streaming) return;
    send(input);
    setInput("");
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  const empty = genie.messages.length === 0 && !genie.loadingHistory;
  const lastId = genie.messages[genie.messages.length - 1]?.id;

  return (
    <>
      <div className={`genie-scrim ${genieOpen ? "is-open" : ""}`} onClick={closeGenie} aria-hidden />
      <aside className={`genie ${genieOpen ? "is-open" : ""}`} aria-label="Genie, your food concierge" aria-hidden={!genieOpen} inert={!genieOpen}>
        <header className="genie-head">
          <GenieMark size={38} />
          <div className="genie-title">
            <strong>Genie</strong>
            <span>{genie.streaming ? <span className="typing-label">Working on it…</span> : "Your food concierge"}</span>
          </div>
          {tts.supported && (
            <button type="button" className={`icon-btn ${tts.enabled ? "is-on" : ""}`} onClick={tts.toggle} aria-pressed={tts.enabled} aria-label={tts.enabled ? "Turn off spoken replies" : "Read replies aloud"} title={tts.enabled ? "Spoken replies on" : "Spoken replies off"}>
              {tts.enabled ? <SpeakerIcon size={18} /> : <SpeakerOffIcon size={18} />}
            </button>
          )}
          <button type="button" className="icon-btn" onClick={() => void genie.reset()} aria-label="New chat" title="New chat" disabled={genie.messages.length === 0}>
            <RefreshIcon size={18} />
          </button>
          <button type="button" className="icon-btn" onClick={closeGenie} aria-label="Close Genie">
            <CloseIcon size={20} />
          </button>
        </header>

        <div className="genie-scroll" ref={scrollRef} onScroll={onScroll}>
          {empty ? (
            <div className="genie-empty">
              <div className="genie-empty-orb"><GenieMark size={64} /></div>
              <h2>Hi {firstName(user?.name)}, what are you craving?</h2>
              <p>Tell me a mood, a budget or a dish. I'll only suggest food that fits your diet and allergies, and I'll always check with you before placing an order.</p>
              <div className="genie-starters">
                {STARTERS.map((s) => (
                  <button key={s} type="button" className="prompt-chip" onClick={() => send(s)}>{s}</button>
                ))}
              </div>
            </div>
          ) : (
            <div className="genie-msgs">
              {genie.loadingHistory && <div className="genie-loading"><span className="typing"><i /><i /><i /></span></div>}
              {genie.messages.map((m) => (
                <GenieMessage
                  key={m.id}
                  m={m}
                  isLast={m.id === lastId}
                  busy={genie.streaming}
                  onSend={send}
                  onChange={() => inputRef.current?.focus()}
                />
              ))}
            </div>
          )}
        </div>

        <footer className="genie-foot">
          {mic.listening && <div className="genie-listening"><span className="pulse" /> {mic.interim || "Listening…"}</div>}
          {mic.error && <div className="genie-mic-err" onClick={mic.clearError}>{mic.error}</div>}
          <div className="genie-input">
            <textarea
              ref={inputRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKey}
              placeholder={genie.streaming ? "Genie is on it…" : "Ask for anything to eat…"}
              aria-label="Message Genie"
            />
            {mic.supported && (
              <button type="button" className={`genie-mic ${mic.listening ? "is-on" : ""}`} onClick={mic.listening ? mic.stop : mic.start} aria-label={mic.listening ? "Stop listening" : "Speak to Genie"}>
                <MicIcon size={19} />
              </button>
            )}
            {genie.streaming ? (
              <button type="button" className="genie-send is-stop" onClick={genie.stop} aria-label="Stop">
                <span className="stop-square" />
              </button>
            ) : (
              <button type="button" className="genie-send" onClick={submit} disabled={!input.trim()} aria-label="Send">
                <SendIcon size={18} />
              </button>
            )}
          </div>
          <p className="genie-fine">Genie double-checks allergies and always asks before ordering.</p>
        </footer>
      </aside>
    </>
  );
}
