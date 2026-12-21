// Live order tracking: one EventSource per active order (GET /api/orders/{id}/stream?token=...).
// If the stream can't be opened or drops, falls back to polling GET /api/orders/{id}.

import { useEffect, useRef } from "react";
import { api } from "../api";
import { isTerminal } from "../format";
import type { Order } from "../types";

const POLL_MS = 15_000;

interface Tracker {
  close: () => void;
}

export function useOrderTracking(orders: Order[], onUpdate: (o: Order) => void, enabled: boolean) {
  const trackers = useRef(new Map<string, Tracker>());
  const cb = useRef(onUpdate);
  cb.current = onUpdate;

  const activeIds = orders.filter((o) => !isTerminal(o.status)).map((o) => o.order_id);
  const key = activeIds.sort().join(",");

  useEffect(() => {
    const map = trackers.current;
    const wanted = new Set(enabled && key ? key.split(",") : []);

    for (const [id, t] of map) {
      if (!wanted.has(id)) {
        t.close();
        map.delete(id);
      }
    }

    for (const id of wanted) {
      if (map.has(id)) continue;
      let es: EventSource | null = null;
      let timer: number | null = null;
      let closed = false;

      const handle = (o: Order) => {
        cb.current(o);
        if (isTerminal(o.status)) tracker.close();
      };
      const poll = () => {
        if (closed || timer !== null) return;
        timer = window.setInterval(() => {
          api.order(id).then(handle).catch(() => {});
        }, POLL_MS);
        api.order(id).then(handle).catch(() => {});
      };
      const tracker: Tracker = {
        close: () => {
          closed = true;
          es?.close();
          if (timer !== null) window.clearInterval(timer);
        },
      };

      try {
        es = new EventSource(api.orderStreamUrl(id));
        const onMessage = (e: MessageEvent<string>) => {
          try {
            handle(JSON.parse(e.data) as Order);
          } catch {
            /* ignore malformed frame */
          }
        };
        es.addEventListener("order", onMessage as EventListener);
        es.onmessage = onMessage;
        es.onerror = () => {
          // Stream ended or unavailable: stop EventSource's auto-reconnect and poll instead.
          es?.close();
          es = null;
          poll();
        };
      } catch {
        poll();
      }
      map.set(id, tracker);
    }
  }, [key, enabled]);

  useEffect(() => {
    const map = trackers.current;
    return () => {
      for (const t of map.values()) t.close();
      map.clear();
    };
  }, []);
}
