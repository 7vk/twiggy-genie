// Typed client for the Twiggy REST API. Token lives in localStorage; a 401 triggers the
// registered unauthorized handler (the app logs out).

import type {
  AuthResponse,
  BrowseParams,
  Cart,
  HistoryMessage,
  HomeData,
  Order,
  OrderHistory,
  Preview,
  Profile,
  ProfileUpdate,
  RestaurantCard,
  RestaurantDetail,
  SearchData,
  SignupBody,
} from "./types";

function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "" || v === false) continue;
    u.set(k, String(v));
  }
  const s = u.toString();
  return s ? `?${s}` : "";
}

const TOKEN_KEY = "twiggy.token";

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable: session-only login */
  }
}

let onUnauthorized: () => void = () => {};
export function setUnauthorizedHandler(fn: () => void): void {
  onUnauthorized = fn;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  hint?: string;

  constructor(status: number, message: string, code?: string, hint?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.hint = hint;
  }
}

interface ValidationIssue {
  loc?: (string | number)[];
  msg?: string;
}

/** Turns any backend error body ({error_code, message, hint} or FastAPI {detail}) into a friendly message. */
export async function toApiError(res: Response): Promise<ApiError> {
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* not JSON */
  }
  if (body && typeof body === "object") {
    const b = body as { error_code?: string; message?: string; hint?: string; detail?: unknown };
    if (b.message) return new ApiError(res.status, b.message, b.error_code, b.hint);
    if (typeof b.detail === "string") return new ApiError(res.status, b.detail);
    if (Array.isArray(b.detail)) {
      const msgs = (b.detail as ValidationIssue[]).map((d) => {
        const field = d.loc?.filter((x) => x !== "body").join(".");
        const msg = (d.msg ?? "is invalid").replace(/^Value error, /, "");
        return field ? `${field.replace(/_/g, " ")}: ${msg}` : msg;
      });
      return new ApiError(res.status, msgs.join("; "));
    }
  }
  const fallback =
    res.status === 401 ? "Your session has expired. Please log in again." :
    res.status >= 500 ? "Twiggy is having a moment. Please try again." :
    `Request failed (${res.status})`;
  return new ApiError(res.status, fallback);
}

export function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = getToken();
  return token ? { ...extra, Authorization: `Bearer ${token}` } : extra;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: authHeaders(body !== undefined ? { "Content-Type": "application/json" } : {}),
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "Can't reach Twiggy. Check your connection.");
  }
  if (!res.ok) {
    const err = await toApiError(res);
    if (res.status === 401 && getToken() && !path.startsWith("/api/auth/")) onUnauthorized();
    throw err;
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const api = {
  signup: (body: SignupBody) => request<AuthResponse>("POST", "/api/auth/signup", body),
  login: (email: string, password: string) => request<AuthResponse>("POST", "/api/auth/login", { email, password }),
  me: () => request<Profile>("GET", "/api/me"),
  updateMe: (patch: ProfileUpdate) => request<Profile>("PATCH", "/api/me", patch),
  mcpToken: () => request<{ token: string }>("POST", "/api/me/mcp-token"),

  home: () => request<HomeData>("GET", "/api/home"),
  browse: (p: BrowseParams) =>
    request<{ count: number; restaurants: RestaurantCard[] }>("GET", `/api/restaurants/browse${qs({ ...p })}`),
  restaurant: (id: string) => request<RestaurantDetail>("GET", `/api/restaurants/${encodeURIComponent(id)}`),
  search: (q: string) => request<SearchData>("GET", `/api/search${qs({ q })}`),

  cart: () => request<Cart>("GET", "/api/cart"),
  addItem: (dishId: string, quantity = 1, replaceCart = false) =>
    request<Cart>("POST", "/api/cart/items", { dish_id: dishId, quantity, replace_cart: replaceCart }),
  setQuantity: (dishId: string, quantity: number) =>
    request<Cart>("PATCH", `/api/cart/items/${encodeURIComponent(dishId)}`, { quantity }),
  clearCart: () => request<Cart>("DELETE", "/api/cart"),

  preview: () => request<Preview>("POST", "/api/orders/preview"),
  // acknowledgeOverBudget: the over-budget notice is on the bill the customer is confirming
  placeOrder: (confirmationId: string, acknowledgeHighValue = false, acknowledgeOverBudget = false) =>
    request<Order>("POST", "/api/orders", {
      confirmation_id: confirmationId, acknowledge_high_value: acknowledgeHighValue, acknowledge_over_budget: acknowledgeOverBudget,
    }),
  orders: (limit = 10) => request<OrderHistory>("GET", `/api/orders?limit=${limit}`),
  order: (id: string) => request<Order>("GET", `/api/orders/${encodeURIComponent(id)}`),
  cancelOrder: (id: string, reason?: string) =>
    request<Order>("POST", `/api/orders/${encodeURIComponent(id)}/cancel`, reason ? { reason } : {}),
  orderStreamUrl: (id: string) =>
    `/api/orders/${encodeURIComponent(id)}/stream?token=${encodeURIComponent(getToken() ?? "")}`,

  genieHistory: () => request<{ messages: HistoryMessage[] }>("GET", "/api/genie/history"),
  genieReset: () => request<unknown>("POST", "/api/genie/reset"),

  /** Opens the Genie SSE stream. Caller reads res.body with readSSE(). */
  async genieChat(message: string, signal: AbortSignal): Promise<Response> {
    let res: Response;
    try {
      res = await fetch("/api/genie/chat", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json", Accept: "text/event-stream" }),
        body: JSON.stringify({ message }),
        signal,
      });
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") throw e;
      throw new ApiError(0, "Can't reach Genie. Check your connection.");
    }
    if (!res.ok) {
      const err = await toApiError(res);
      if (res.status === 401) onUnauthorized();
      if (res.status === 404) throw new ApiError(404, "Genie isn't available on this server yet.");
      throw err;
    }
    return res;
  },
};

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.hint ? `${e.message} ${e.hint}` : e.message;
  if (e instanceof Error) return e.message;
  return "Something went wrong.";
}
