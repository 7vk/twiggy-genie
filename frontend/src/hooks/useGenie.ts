// Genie conversation state: sends a chat turn, consumes the SSE stream and folds each event into
// the current assistant message (text, friendly steps, raw tool trace, results, preview/order cards).

import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, errorMessage } from "../api";
import { uid } from "../format";
import { readSSE, safeJSON } from "../sse";
import type { Cart, ChatMessage, GenieResultGroup, HistoryMessage, MessagePart, Order, Preview, StepState, ToolCallState, TurnStats } from "../types";

const GUARDRAIL = /ALLERGEN|DIET|CONFIRMATION|BUDGET|GUARDRAIL/;

export function errorCodeOf(error: unknown, summary?: string): string | null {
  if (error && typeof error === "object") {
    const e = error as { error_code?: unknown; code?: unknown };
    if (typeof e.error_code === "string") return e.error_code;
    if (typeof e.code === "string") return e.code;
  }
  const hay = `${typeof error === "string" ? error : ""} ${summary ?? ""}`;
  const m = /\b([A-Z]+(?:_[A-Z]+)+)\b/.exec(hay);
  return m ? m[1] : null;
}

interface ToolCallEvent { id: string; name: string; arguments: unknown }
interface ToolResultEvent { id: string; name: string; ok: boolean; summary?: string; duration_ms?: number; result?: unknown; error?: unknown }

function fromHistory(messages: HistoryMessage[]): ChatMessage[] {
  return messages
    .filter((m) => m.content || m.tools?.length)
    .map((m) => ({
      id: uid(),
      role: m.role,
      parts: m.content ? [{ kind: "text", text: m.content } as MessagePart] : [],
      steps: [],
      tools: (m.tools ?? []).map((t) => {
        const code = t.ok === false ? errorCodeOf(null, t.summary) : null;
        return {
          id: uid("t"),
          name: t.name,
          arguments: t.arguments ?? {},
          status: t.ok === false ? (code && GUARDRAIL.test(code) ? "blocked" : "failed") : "ok",
          summary: t.summary,
        } satisfies ToolCallState;
      }),
    }));
}

export interface GenieCallbacks {
  onCart: (cart: Cart) => void;
  onOrder: (order: Order) => void;
  onTurnDone: (finalText: string) => void;
}

export function useGenie(callbacks: GenieCallbacks, enabled: boolean) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const loaded = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const cbRef = useRef(callbacks);
  cbRef.current = callbacks;

  useEffect(() => {
    if (!enabled || loaded.current) return;
    loaded.current = true;
    setLoadingHistory(true);
    api
      .genieHistory()
      .then((h) => setMessages((cur) => (cur.length ? cur : fromHistory(h.messages ?? []))))
      .catch(() => {
        /* no history yet */
      })
      .finally(() => setLoadingHistory(false));
  }, [enabled]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const send = useCallback(async (raw: string) => {
    const text = raw.trim();
    if (!text || abortRef.current) return;
    const assistantId = uid();
    setMessages((prev) => [
      ...prev.map((m) => (m.suggestions ? { ...m, suggestions: undefined } : m)),
      { id: uid(), role: "user", parts: [{ kind: "text", text }], steps: [], tools: [] },
      { id: assistantId, role: "assistant", parts: [], steps: [], tools: [], streaming: true },
    ]);
    setStreaming(true);
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    const update = (fn: (m: ChatMessage) => ChatMessage) =>
      setMessages((prev) => prev.map((m) => (m.id === assistantId ? fn(m) : m)));
    const addPart = (part: MessagePart) => update((m) => ({ ...m, parts: [...m.parts, part] }));

    let finalText = "";
    try {
      const res = await api.genieChat(text, ctrl.signal);
      if (!res.body) throw new ApiError(0, "Genie returned an empty response.");
      for await (const ev of readSSE(res.body, ctrl.signal)) {
        switch (ev.event) {
          case "token": {
            const chunk = safeJSON<{ text?: string }>(ev.data)?.text ?? "";
            if (!chunk) break;
            finalText += chunk;
            update((m) => {
              const last = m.parts[m.parts.length - 1];
              if (last?.kind === "text") return { ...m, parts: [...m.parts.slice(0, -1), { kind: "text", text: last.text + chunk }] };
              return { ...m, parts: [...m.parts, { kind: "text", text: chunk }] };
            });
            break;
          }
          case "step": {
            const d = safeJSON<StepState>(ev.data);
            if (!d) break;
            update((m) => {
              const i = m.steps.findIndex((s) => s.id === d.id);
              const steps = i >= 0 ? m.steps.map((s, j) => (j === i ? { ...s, ...d } : s)) : [...m.steps, d];
              return { ...m, steps };
            });
            break;
          }
          case "tool_call": {
            const d = safeJSON<ToolCallEvent>(ev.data);
            if (!d) break;
            finalText = "";
            update((m) => ({ ...m, tools: [...m.tools, { id: d.id || uid("t"), name: d.name, arguments: d.arguments, status: "running" }] }));
            break;
          }
          case "tool_result": {
            const d = safeJSON<ToolResultEvent>(ev.data);
            if (!d) break;
            const code = d.ok ? null : errorCodeOf(d.error, d.summary);
            update((m) => ({
              ...m,
              tools: m.tools.map((t) =>
                t.id === d.id
                  ? { ...t, status: d.ok ? "ok" : code && GUARDRAIL.test(code) ? "blocked" : "failed", summary: d.summary, durationMs: d.duration_ms, result: d.result, error: d.error }
                  : t,
              ),
            }));
            break;
          }
          case "results": {
            const d = safeJSON<{ restaurants?: GenieResultGroup[] }>(ev.data);
            if (d?.restaurants?.length) addPart({ kind: "results", groups: d.restaurants });
            break;
          }
          case "suggestions": {
            const d = safeJSON<{ chips?: string[] }>(ev.data);
            if (d?.chips?.length) update((m) => ({ ...m, suggestions: d.chips }));
            break;
          }
          case "cart": {
            const d = safeJSON<Cart | { cart: Cart }>(ev.data);
            if (d) cbRef.current.onCart("cart" in d ? d.cart : d);
            break;
          }
          case "preview": {
            const d = safeJSON<Preview | { preview: Preview }>(ev.data);
            if (d) addPart({ kind: "preview", preview: "preview" in d ? d.preview : d });
            break;
          }
          case "order": {
            const d = safeJSON<Order | { order: Order }>(ev.data);
            if (!d) break;
            const order = "order" in d ? d.order : d;
            addPart({ kind: "order", order });
            cbRef.current.onOrder(order);
            break;
          }
          case "error": {
            const d = safeJSON<{ message?: string }>(ev.data);
            addPart({ kind: "error", message: d?.message || "Genie hit a snag. Please try again." });
            break;
          }
          case "done": {
            const d = safeJSON<TurnStats>(ev.data);
            update((m) => ({ ...m, stats: d ?? undefined, streaming: false }));
            break;
          }
          default:
            break;
        }
      }
      cbRef.current.onTurnDone(finalText);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) {
        update((m) => ({ ...m, parts: [...m.parts, { kind: "error", message: errorMessage(e) }] }));
      }
    } finally {
      update((m) => ({
        ...m,
        streaming: false,
        steps: m.steps.map((s) => (s.status === "running" ? { ...s, status: "done" } : s)),
        tools: m.tools.map((t) => (t.status === "running" ? { ...t, status: "failed", summary: t.summary ?? "No result" } : t)),
      }));
      if (abortRef.current === ctrl) abortRef.current = null;
      setStreaming(false);
    }
  }, []);

  const stop = useCallback(() => abortRef.current?.abort(), []);

  const reset = useCallback(async () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setMessages([]);
    setStreaming(false);
    try {
      await api.genieReset();
    } catch {
      /* best effort */
    }
  }, []);

  return { messages, streaming, loadingHistory, send, stop, reset };
}
