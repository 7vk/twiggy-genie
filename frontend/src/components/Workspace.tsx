import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api";
import { useGenie } from "../hooks/useGenie";
import { useOrderTracking } from "../hooks/useOrderTracking";
import { useSpeechSynthesis } from "../hooks/useSpeech";
import { plainText } from "../markdown";
import type { Cart, Order, Profile, Usual } from "../types";
import { CartPanel } from "./CartPanel";
import { Chat } from "./Chat";
import { ConnectCard } from "./ConnectCard";
import { OrdersPanel } from "./OrdersPanel";
import { ProfileCard } from "./ProfileCard";
import { TopBar } from "./TopBar";
import { UsualCard } from "./UsualCard";

interface Props {
  user: Profile;
  onUser: (p: Profile) => void;
  onLogout: () => void;
}

export function Workspace({ user, onUser, onLogout }: Props) {
  const [cart, setCart] = useState<Cart | null>(null);
  const [cartPulse, setCartPulse] = useState(0);
  const [orders, setOrders] = useState<Order[]>([]);
  const [usual, setUsual] = useState<Usual | null>(null);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const speech = useSpeechSynthesis();
  const cartRef = useRef<Cart | null>(null);
  cartRef.current = cart;

  const refreshCart = useCallback(() => {
    api.cart().then(setCart).catch(() => {});
  }, []);

  const refreshOrders = useCallback(() => {
    api
      .orders(10)
      .then((h) => {
        setUsual(h.usual);
        setOrders((prev) => {
          // Keep any fresher live copy we already hold for the same order.
          const live = new Map(prev.map((o) => [o.order_id, o]));
          return h.orders.map((o) => live.get(o.order_id) ?? o);
        });
      })
      .catch(() => {})
      .finally(() => setOrdersLoading(false));
  }, []);

  useEffect(() => {
    refreshCart();
    refreshOrders();
  }, [refreshCart, refreshOrders]);

  const upsertOrder = useCallback((o: Order) => {
    setOrders((prev) => {
      const i = prev.findIndex((x) => x.order_id === o.order_id);
      if (i === -1) return [o, ...prev];
      const next = prev.slice();
      next[i] = o;
      return next;
    });
  }, []);

  useOrderTracking(orders, upsertOrder, true);

  const genie = useGenie({
    onCart: (c) => {
      // Only flash the panel when the cart actually changed (view_cart also emits a cart event).
      if (JSON.stringify(c) !== JSON.stringify(cartRef.current)) setCartPulse((n) => n + 1);
      setCart(c);
    },
    onOrder: (o) => {
      upsertOrder(o);
      refreshCart();
      refreshOrders();
    },
    onTurnDone: (finalText) => {
      refreshCart();
      if (speech.enabled && finalText.trim()) speech.speak(plainText(finalText));
    },
  });

  const send = (text: string) => {
    speech.cancel();
    void genie.send(text);
  };

  return (
    <div className="app">
      <TopBar user={user} onLogout={onLogout} />
      <main className="layout">
        <aside className="col col-left" aria-label="Your profile">
          <ProfileCard user={user} onSaved={onUser} />
          <UsualCard usual={usual} onOrderUsual={() => send("Order my usual")} disabled={genie.streaming} />
          <ConnectCard />
        </aside>
        <div className="col col-center">
          <Chat
            user={user}
            messages={genie.messages}
            streaming={genie.streaming}
            loading={genie.loadingHistory}
            onSend={send}
            onStop={genie.stop}
            onReset={() => {
              speech.cancel();
              void genie.reset();
            }}
            speak={speech}
          />
        </div>
        <aside className="col col-right" aria-label="Cart and orders">
          <CartPanel cart={cart} pulse={cartPulse} onCart={setCart} onCheckout={() => send("Place the order for my cart")} busy={genie.streaming} />
          <OrdersPanel orders={orders} loading={ordersLoading} onOrder={upsertOrder} />
        </aside>
      </main>
    </div>
  );
}
