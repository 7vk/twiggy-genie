import type { Diet, OrderStatus } from "./types";

const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

export const rupees = (n: number | null | undefined): string => `₹${inr.format(n ?? 0)}`;

/** Parses backend ISO timestamps; treats a timestamp without a zone as UTC. */
export function parseDate(s: string): Date {
  const hasZone = /([zZ]|[+-]\d\d:?\d\d)$/.test(s);
  return new Date(hasZone ? s : `${s}Z`);
}

export const clockTime = (s: string): string =>
  parseDate(s).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

export function shortDate(s: string): string {
  const d = parseDate(s);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  return sameDay
    ? `Today, ${clockTime(s)}`
    : d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }) + `, ${clockTime(s)}`;
}

export const STATUS_LABEL: Record<OrderStatus, string> = {
  PLACED: "Placed",
  ACCEPTED: "Accepted",
  PREPARING: "Preparing",
  OUT_FOR_DELIVERY: "On the way",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

export const TRACK_STEPS: OrderStatus[] = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];

export const isTerminal = (s: OrderStatus): boolean => s === "DELIVERED" || s === "CANCELLED";

export const DIET_LABEL: Record<Diet, string> = {
  veg: "Veg",
  jain: "Jain",
  eggetarian: "Eggetarian",
  nonveg: "Non-veg",
};

export const allergenLabel = (a: string): string =>
  a === "tree_nut" ? "Tree nut" : a.charAt(0).toUpperCase() + a.slice(1).replace(/_/g, " ");

export const toolLabel = (name: string): string => name.replace(/_/g, " ");

export function seconds(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(1)}s`;
}

let counter = 0;
export const uid = (prefix = "m"): string => `${prefix}-${Date.now().toString(36)}-${(counter++).toString(36)}`;

export const etaRange = (m: number | null | undefined): string => {
  const n = Math.max(10, Math.round((m ?? 30) / 5) * 5);
  return `${n}-${n + 5} mins`;
};

export const km = (d: number | null | undefined): string => (d == null ? "" : `${d < 10 ? d.toFixed(1) : Math.round(d)} km`);

export const firstName = (name: string | undefined): string => (name ?? "").trim().split(/\s+/)[0] || "there";

export function greetingFor(date = new Date()): string {
  const h = date.getHours();
  if (h < 5) return "Late night cravings";
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

/** Short status headline for the tracking screen. */
export const STATUS_HEADLINE: Record<OrderStatus, string> = {
  PLACED: "Order placed! Waiting for the restaurant",
  ACCEPTED: "The restaurant has accepted your order",
  PREPARING: "Your food is being prepared",
  OUT_FOR_DELIVERY: "Your order is on the way",
  DELIVERED: "Delivered. Enjoy your meal!",
  CANCELLED: "This order was cancelled",
};

/** Backend warnings can carry a code prefix and third-person wording; make them read like the app. */
export function friendlyWarning(w: string): string {
  return w
    .replace(/^[A-Z][A-Z_]+:\s*/, "")
    .replace(/\s*Ask the user\b[^.]*\./gi, "") // instructions meant for AI agents, not for the customer
    .replace(/\bthe user's\b/gi, "your")
    .replace(/\bthe user\b/gi, "you")
    .replace(/^\w/, (c) => c.toUpperCase());
}
