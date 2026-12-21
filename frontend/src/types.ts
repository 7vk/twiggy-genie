// Shapes mirrored from the FastAPI backend (app/schemas.py) and the Genie SSE contract.

export type Diet = "veg" | "jain" | "eggetarian" | "nonveg";

export const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"] as const;
export const ALLERGENS = ["dairy", "egg", "gluten", "peanut", "shellfish", "soy", "tree_nut"] as const;
export const DIETS: { value: Diet; label: string; hint: string }[] = [
  { value: "veg", label: "Veg", hint: "No meat, fish or egg" },
  { value: "jain", label: "Jain", hint: "Veg, no root vegetables" },
  { value: "eggetarian", label: "Eggetarian", hint: "Veg plus egg" },
  { value: "nonveg", label: "Non-veg", hint: "Everything" },
];

export interface Profile {
  user_id: number;
  email: string;
  name: string;
  city: string;
  address: string;
  diet: Diet;
  allergens: string[];
  default_budget: number;
}

export type ProfileUpdate = Partial<Pick<Profile, "name" | "city" | "address" | "diet" | "allergens" | "default_budget">>;

export interface SignupBody {
  email: string;
  password: string;
  name: string;
  city: string;
  address: string;
  diet: Diet;
  allergens: string[];
  default_budget: number;
}

export interface AuthResponse {
  token: string;
  user: Profile;
}

export interface CartLine {
  dish_id: string;
  name: string;
  price: number;
  quantity: number;
  line_total: number;
  veg_type: string;
  allergens: string[];
  spice_level: number;
}

export interface Cart {
  restaurant_id: string | null;
  restaurant_name: string | null;
  items: CartLine[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  eta_minutes: number | null;
  warnings: string[];
  message: string;
}

export type OrderStatus = "PLACED" | "ACCEPTED" | "PREPARING" | "OUT_FOR_DELIVERY" | "DELIVERED" | "CANCELLED";

export interface TimelineStep {
  status: OrderStatus;
  at: string;
  done: boolean;
}

export interface Order {
  order_id: string;
  status: OrderStatus;
  restaurant_id: string;
  restaurant_name: string;
  items: CartLine[];
  total: number;
  delivery_address: string;
  placed_at: string;
  eta_minutes: number;
  minutes_remaining: number | null;
  timeline: TimelineStep[];
  can_cancel: boolean;
  message: string;
}

export interface Usual {
  restaurant_id: string;
  restaurant_name: string;
  times_ordered: number;
  favourite_dishes: { dish_id: string; name: string; quantity_total: number }[];
}

export interface OrderHistory {
  orders: Order[];
  usual: Usual | null;
}

// ---------- Genie ----------

export interface Preview {
  confirmation_id: string;
  items: CartLine[];
  total: number;
  subtotal?: number;
  delivery_fee?: number;
  taxes?: number;
  eta_minutes: number;
  delivery_address: string;
  warnings: string[];
  requires_high_value_confirmation: boolean;
  restaurant_name: string;
  expires_at: string;
}

export interface ToolCallState {
  id: string;
  name: string;
  arguments: unknown;
  status: "running" | "ok" | "blocked" | "failed";
  summary?: string;
  durationMs?: number;
  result?: unknown;
  error?: unknown;
}

export interface TurnStats {
  tool_calls: number;
  latency_ms: number;
  cost_usd?: number;
}

export type MessagePart =
  | { kind: "text"; text: string }
  | { kind: "tool"; tool: ToolCallState }
  | { kind: "preview"; preview: Preview }
  | { kind: "order"; order: Order }
  | { kind: "error"; message: string };

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  parts: MessagePart[];
  streaming?: boolean;
  stats?: TurnStats;
}

export interface HistoryMessage {
  role: "user" | "assistant";
  content: string;
  tools?: { name: string; arguments?: unknown; ok?: boolean; summary?: string }[];
}
