// Shapes mirrored from the FastAPI backend (docs/API_V2.md).

export type Diet = "veg" | "jain" | "eggetarian" | "nonveg";
export type VegType = "veg" | "egg" | "nonveg";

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

export interface RestaurantCard {
  restaurant_id: string;
  name: string;
  cuisine: string;
  rating: number;
  rating_count: number;
  eta_minutes: number;
  distance_km: number;
  cost_for_two: number;
  is_open: boolean;
  open_hours: string;
  image: string;
  tagline: string;
  top_dishes: string[];
  safe_dish_count: number;
  total_dishes: number;
  pure_veg: boolean;
  price_band: number;
  description?: string;
}

export interface DishCard {
  dish_id: string;
  restaurant_id: string;
  restaurant_name: string;
  name: string;
  description: string;
  category: string;
  price: number;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  prep_minutes: number;
  rating: number;
  bestseller: boolean;
  image: string;
  suitable_for_you: boolean;
  blocked_reasons: string[];
  eta_minutes?: number;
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
  image?: string;
}

export interface Cart {
  restaurant_id: string | null;
  restaurant_name: string | null;
  restaurant_image?: string | null;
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
  at: string | null;
  done: boolean;
}

export interface Order {
  order_id: string;
  status: OrderStatus;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_image?: string;
  items: CartLine[];
  total: number;
  delivery_address: string;
  placed_at: string;
  eta_minutes: number;
  minutes_remaining: number | null;
  progress?: number;
  rider_name?: string;
  timeline: TimelineStep[];
  can_cancel: boolean;
  message: string;
}

/** /api/home and /api/orders return slightly different "usual" shapes; both are accepted. */
export interface Usual {
  restaurant_id: string;
  restaurant_name: string;
  restaurant_image?: string;
  times_ordered: number;
  dishes?: { dish_id: string; name: string }[];
  favourite_dishes?: { dish_id: string; name: string; quantity_total?: number }[];
}

export interface OrderHistory {
  orders: Order[];
  usual: Usual | null;
}

export interface Cuisine {
  name: string;
  image: string;
  count: number;
}

export interface HomeData {
  greeting: string;
  meal_slot: string;
  city: string;
  address: string;
  usual: Usual | null;
  cuisines: Cuisine[];
  restaurants: RestaurantCard[];
  genie_prompts: string[];
}

export interface BrowseParams {
  cuisine?: string;
  veg?: boolean;
  sort?: "relevance" | "rating" | "eta" | "cost_low" | "cost_high";
  min_rating?: number;
  max_eta?: number;
  max_cost_for_two?: number;
  q?: string;
}

export interface SearchData {
  q: string;
  dishes: DishCard[];
  restaurants: RestaurantCard[];
  did_you_mean: string | null;
  note?: string | null;
}

export interface RestaurantDetail {
  restaurant: RestaurantCard;
  sections: { title: string; dishes: DishCard[] }[];
}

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
  requires_budget_confirmation?: boolean;
  restaurant_name: string;
  expires_at: string;
}

// ---------- Genie ----------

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

export interface StepState {
  id: string;
  label: string;
  status: "running" | "done" | "blocked";
  detail?: string;
}

export interface GenieResultGroup {
  restaurant_id: string;
  name: string;
  rating: number;
  eta_minutes: number;
  image: string;
  dishes: DishCard[];
}

export interface TurnStats {
  tool_calls: number;
  latency_ms: number;
  cost_usd?: number;
  pending_confirmation?: boolean;
}

export type MessagePart =
  | { kind: "text"; text: string }
  | { kind: "results"; groups: GenieResultGroup[] }
  | { kind: "preview"; preview: Preview }
  | { kind: "order"; order: Order }
  | { kind: "error"; message: string };

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  parts: MessagePart[];
  steps: StepState[];
  tools: ToolCallState[];
  suggestions?: string[];
  streaming?: boolean;
  stats?: TurnStats;
}

export interface HistoryMessage {
  role: "user" | "assistant";
  content: string;
  tools?: { name: string; arguments?: unknown; ok?: boolean; summary?: string }[];
}
