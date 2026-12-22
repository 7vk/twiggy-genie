// App-wide state: signed-in user, cart (with the "replace cart?" flow), Genie drawer, toasts.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, ApiError, errorMessage, getToken, setToken, setUnauthorizedHandler } from "./api";
import type { Cart, DishCard, Profile } from "./types";

export interface Toast {
  id: number;
  text: string;
  tone: "info" | "safety" | "error" | "success";
}

interface ReplacePrompt {
  dish: Pick<DishCard, "dish_id" | "name" | "restaurant_name">;
  currentRestaurant: string;
}

interface Store {
  user: Profile | null;
  booting: boolean;
  signIn: (token: string, user: Profile) => void;
  signOut: () => void;
  setUser: (u: Profile) => void;

  cart: Cart | null;
  setCart: (c: Cart) => void;
  refreshCart: () => Promise<void>;
  qtyOf: (dishId: string) => number;
  add: (dish: Pick<DishCard, "dish_id" | "name" | "restaurant_name" | "restaurant_id">) => Promise<void>;
  setQty: (dishId: string, qty: number) => Promise<void>;
  busyDish: string | null;
  replacePrompt: ReplacePrompt | null;
  resolveReplace: (ok: boolean) => void;

  genieOpen: boolean;
  openGenie: (message?: string) => void;
  closeGenie: () => void;
  genieQueue: string | null;
  clearGenieQueue: () => void;

  toasts: Toast[];
  toast: (text: string, tone?: Toast["tone"]) => void;
  dismissToast: (id: number) => void;
}

const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore outside provider");
  return s;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Profile | null>(null);
  const [booting, setBooting] = useState(() => !!getToken());
  const [cart, setCart] = useState<Cart | null>(null);
  const [busyDish, setBusyDish] = useState<string | null>(null);
  const [replacePrompt, setReplacePrompt] = useState<ReplacePrompt | null>(null);
  const replaceResolver = useRef<((ok: boolean) => void) | null>(null);
  const [genieOpen, setGenieOpen] = useState(false);
  const [genieQueue, setGenieQueue] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);

  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback(
    (text: string, tone: Toast["tone"] = "info") => {
      const id = ++toastId.current;
      setToasts((t) => [...t.slice(-2), { id, text, tone }]);
      window.setTimeout(() => dismissToast(id), tone === "safety" || tone === "error" ? 5200 : 3200);
    },
    [dismissToast],
  );

  const signOut = useCallback(() => {
    setToken(null);
    setUser(null);
    setCart(null);
    setGenieOpen(false);
    location.hash = "#/";
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(signOut);
  }, [signOut]);

  const refreshCart = useCallback(async () => {
    try {
      setCart(await api.cart());
    } catch {
      /* keep last cart */
    }
  }, []);

  useEffect(() => {
    if (!getToken()) return;
    api
      .me()
      .then((u) => {
        setUser(u);
        void refreshCart();
      })
      .catch(() => setToken(null))
      .finally(() => setBooting(false));
  }, [refreshCart]);

  const signIn = useCallback(
    (token: string, u: Profile) => {
      setToken(token);
      setUser(u);
      void refreshCart();
    },
    [refreshCart],
  );

  const qtyOf = useCallback(
    (dishId: string) => cart?.items.find((l) => l.dish_id === dishId)?.quantity ?? 0,
    [cart],
  );

  const handleCartError = useCallback(
    (e: unknown) => {
      if (e instanceof ApiError && (e.code === "ALLERGEN_CONFLICT" || e.code === "DIET_CONFLICT")) {
        toast(e.message, "safety");
      } else {
        toast(errorMessage(e), "error");
      }
    },
    [toast],
  );

  const add: Store["add"] = useCallback(
    async (dish) => {
      setBusyDish(dish.dish_id);
      try {
        setCart(await api.addItem(dish.dish_id, 1, false));
      } catch (e) {
        if (e instanceof ApiError && (e.code === "CART_HAS_OTHER_RESTAURANT" || e.status === 409)) {
          const ok = await new Promise<boolean>((resolve) => {
            replaceResolver.current = resolve;
            setReplacePrompt({ dish, currentRestaurant: cart?.restaurant_name ?? "another restaurant" });
          });
          if (ok) {
            try {
              setCart(await api.addItem(dish.dish_id, 1, true));
              toast(`Started a fresh cart with ${dish.name}`, "success");
            } catch (e2) {
              handleCartError(e2);
            }
          }
        } else {
          handleCartError(e);
        }
      } finally {
        setBusyDish(null);
      }
    },
    [cart?.restaurant_name, handleCartError, toast],
  );

  const setQty = useCallback(
    async (dishId: string, qty: number) => {
      setBusyDish(dishId);
      try {
        setCart(await api.setQuantity(dishId, Math.max(0, qty)));
      } catch (e) {
        handleCartError(e);
      } finally {
        setBusyDish(null);
      }
    },
    [handleCartError],
  );

  const resolveReplace = useCallback((ok: boolean) => {
    replaceResolver.current?.(ok);
    replaceResolver.current = null;
    setReplacePrompt(null);
  }, []);

  const openGenie = useCallback((message?: string) => {
    if (message) setGenieQueue(message);
    setGenieOpen(true);
  }, []);
  const closeGenie = useCallback(() => setGenieOpen(false), []);
  const clearGenieQueue = useCallback(() => setGenieQueue(null), []);

  const value = useMemo<Store>(
    () => ({
      user, booting, signIn, signOut, setUser,
      cart, setCart, refreshCart, qtyOf, add, setQty, busyDish, replacePrompt, resolveReplace,
      genieOpen, openGenie, closeGenie, genieQueue, clearGenieQueue,
      toasts, toast, dismissToast,
    }),
    [user, booting, signIn, signOut, cart, refreshCart, qtyOf, add, setQty, busyDish, replacePrompt, resolveReplace,
      genieOpen, openGenie, closeGenie, genieQueue, clearGenieQueue, toasts, toast, dismissToast],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
