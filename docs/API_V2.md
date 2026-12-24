# Twiggy consumer API (v2): contract for the web app

All JSON. Auth: `Authorization: Bearer <token>` (token in localStorage `twiggy.token`). Errors: `{error_code, message, hint?}` or FastAPI `{detail}`.
Images are same-origin URLs like `/media/dishes/masala-dosa.jpg` (may 404 → show a warm gradient placeholder with the dish initial).

> Web app routing: Genie is the landing page (`#/`); the restaurant feed from `/api/home` is shown on **Explore** (`#/explore`).

## Types
```ts
type VegType = "veg" | "egg" | "nonveg";
interface RestaurantCard {
  restaurant_id: string; name: string; cuisine: string; rating: number; rating_count: number;
  eta_minutes: number; distance_km: number; cost_for_two: number; is_open: boolean; open_hours: string;
  image: string; tagline: string;              // e.g. "Biryani, Mughlai"
  top_dishes: string[];                         // up to 3 names
  safe_dish_count: number; total_dishes: number;// dishes this user can eat
  pure_veg: boolean; price_band: number;
}
interface DishCard {
  dish_id: string; restaurant_id: string; restaurant_name: string; name: string; description: string;
  category: string; price: number; veg_type: VegType; jain_friendly: boolean; spice_level: number; // 1..5
  allergens: string[]; prep_minutes: number; rating: number; bestseller: boolean; image: string;
  suitable_for_you: boolean; blocked_reasons: string[];   // e.g. ["Contains peanut"]
  eta_minutes?: number;
}
interface CartLine { dish_id; name; price; quantity; line_total; veg_type; allergens; spice_level; image: string }
interface Cart { restaurant_id: string|null; restaurant_name: string|null; restaurant_image: string|null; items: CartLine[];
  item_count; subtotal; delivery_fee; taxes; total; eta_minutes: number|null; warnings: string[]; message: string }
interface Order { order_id; status: "PLACED"|"ACCEPTED"|"PREPARING"|"OUT_FOR_DELIVERY"|"DELIVERED"|"CANCELLED";
  restaurant_id; restaurant_name; restaurant_image: string; items: CartLine[]; total; delivery_address; placed_at;
  eta_minutes; minutes_remaining: number|null; progress: number /*0..1*/; rider_name: string; timeline:{status,at,done}[]; can_cancel; message }
```

## Endpoints (new)
- `GET /api/home` → `{ greeting: string, meal_slot: "breakfast"|"lunch"|"snacks"|"dinner"|"late night", city, address,
   usual: {restaurant_id, restaurant_name, restaurant_image, dishes:[{dish_id,name}], times_ordered} | null,
   cuisines: [{name, image, count}], restaurants: RestaurantCard[], genie_prompts: string[] }`
- `GET /api/restaurants/browse?cuisine=&veg=true&sort=relevance|rating|eta|cost_low|cost_high&min_rating=4&max_eta=30&max_cost_for_two=500&q=`
   → `{count, restaurants: RestaurantCard[]}` (user's city only; closed restaurants included at the end with `is_open:false`)
- `GET /api/restaurants/{id}` → `{restaurant: RestaurantCard & {description}, sections: [{title, dishes: DishCard[]}]}`
   (first section "Recommended" = bestsellers; then by category)
- `GET /api/search?q=` → `{q, dishes: DishCard[] (with eta_minutes), restaurants: RestaurantCard[], did_you_mean: string|null, note: string|null}` (typo tolerant; `note` e.g. "No dish called “biryani” near you right now. Here are related dishes." — show it above results)

## Existing (unchanged shapes, now with images)
- `POST /api/auth/signup`, `POST /api/auth/login` → `{token, user}`; `GET/PATCH /api/me`; `POST /api/me/mcp-token` → `{token}`
- `GET /api/cart`, `POST /api/cart/items {dish_id, quantity, replace_cart}` (409 `CART_HAS_OTHER_RESTAURANT` → ask "Replace cart?" then resend with replace_cart:true; 422 `ALLERGEN_CONFLICT`/`DIET_CONFLICT` → toast), `PATCH /api/cart/items/{dish_id} {quantity}`, `DELETE /api/cart`
- Checkout: `POST /api/orders/preview` → Preview `{confirmation_id, expires_at, items, subtotal, delivery_fee, taxes, total, eta_minutes, delivery_address, warnings, requires_high_value_confirmation, restaurant_name}`
  then `POST /api/orders {confirmation_id, acknowledge_high_value}` → Order. If `requires_high_value_confirmation`, show a second "This order is ₹X, above ₹2,000. Confirm?" dialog before sending acknowledge_high_value:true.
- `GET /api/orders?limit=` → `{orders: Order[], usual}`; `GET /api/orders/{id}`; `POST /api/orders/{id}/cancel`; `GET /api/orders/{id}/stream?token=` (SSE `order` events)

## Genie (SSE, `POST /api/genie/chat {message}`), events
- `token {text}` streaming reply text (markdown: **bold**, lists)
- `step {id, label, status: "running"|"done"|"blocked", detail?}`: FRIENDLY progress, e.g. "Finding spicy veg dishes under ₹300…" → done "Found 4 restaurants". Show as a small animated checklist. Technical details are behind a "How Genie did this" toggle.
- `tool_call` / `tool_result` (technical, same as before; for the details toggle only)
- `results {restaurants: [{restaurant_id, name, rating, eta_minutes, image, dishes: DishCard[]}]}`: render as horizontal dish cards with ADD buttons (add via REST, then show cart bar)
- `cart {Cart}`, `preview {Preview}` (render confirm card with "Place order ₹X" + "Change"), `order {Order}` (card with "Track order")
- `suggestions {chips: string[]}`: quick-reply chips under the last message
- `done {tool_calls, latency_ms, cost_usd, pending_confirmation}`, `error {message}`
- `GET /api/genie/history`, `POST /api/genie/reset`
