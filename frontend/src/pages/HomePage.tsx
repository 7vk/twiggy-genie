import { useEffect, useRef, useState } from "react";
import { api, errorMessage } from "../api";
import { Img, Skeleton } from "../components/bits";
import { ChevronDown, CloseIcon, RefreshIcon, SendIcon, SlidersIcon, SparkleIcon } from "../components/Icons";
import { GenieMark } from "../components/Logo";
import { RestaurantCard, RestaurantCardSkeleton } from "../components/RestaurantCard";
import { firstName } from "../format";
import { useStore } from "../store";
import type { BrowseParams, Cuisine, HomeData, RestaurantCard as R } from "../types";

/** Used when the backend has no photo for a cuisine yet. */
const CUISINE_FALLBACK: Record<string, string> = {
  "north indian": "butter-chicken",
  "south indian": "masala-dosa",
  chinese: "chilli-paneer",
  biryani: "hyderabadi-chicken-biryani",
  "street food": "pani-puri",
  chaat: "pani-puri",
  desserts: "gulab-jamun",
  sweets: "gulab-jamun",
  bakery: "chocolate-brownie",
  mughlai: "dal-makhani",
  punjabi: "chole-bhature",
  "chettinad": "chettinad-chicken",
  seafood: "crab-masala",
  rolls: "chicken-kathi-roll",
  breakfast: "aloo-paratha",
  gujarati: "dabeli",
};

export const cuisineImage = (c: Cuisine): string => {
  if (c.image) return c.image;
  const slug = CUISINE_FALLBACK[c.name.toLowerCase()];
  return slug ? `/media/dishes/${slug}.jpg` : "";
};

const SORTS: { value: NonNullable<BrowseParams["sort"]>; label: string }[] = [
  { value: "relevance", label: "Relevance" },
  { value: "rating", label: "Rating: high to low" },
  { value: "eta", label: "Delivery time" },
  { value: "cost_low", label: "Cost: low to high" },
  { value: "cost_high", label: "Cost: high to low" },
];

const DEFAULT_PROMPTS = ["Something spicy under ₹300 in 30 min", "Kuch meetha bhejo under 150", "Order my usual", "Healthy lunch for two"];

export function HomePage() {
  const { user, openGenie } = useStore();
  const [home, setHome] = useState<HomeData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<BrowseParams>({});
  const [browse, setBrowse] = useState<R[] | null>(null);
  const [browsing, setBrowsing] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [ask, setAsk] = useState("");
  const gridRef = useRef<HTMLDivElement>(null);
  const sortRef = useRef<HTMLDivElement>(null);

  const load = () => {
    setError(null);
    api.home().then(setHome).catch((e) => setError(errorMessage(e)));
  };
  useEffect(load, []);

  const active = Object.values(filters).some((v) => v !== undefined && v !== false && v !== "relevance");

  useEffect(() => {
    if (!active) {
      setBrowse(null);
      return;
    }
    let alive = true;
    setBrowsing(true);
    api
      .browse(filters)
      .then((r) => alive && setBrowse(r.restaurants))
      .catch(() => alive && setBrowse([]))
      .finally(() => alive && setBrowsing(false));
    return () => {
      alive = false;
    };
  }, [filters, active]);

  useEffect(() => {
    if (!sortOpen) return;
    const close = (e: MouseEvent) => !sortRef.current?.contains(e.target as Node) && setSortOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [sortOpen]);

  const toggle = (patch: BrowseParams, on: boolean) =>
    setFilters((f) => {
      const next = { ...f };
      for (const k of Object.keys(patch) as (keyof BrowseParams)[]) {
        if (on) delete next[k];
        else (next as Record<string, unknown>)[k] = patch[k];
      }
      return next;
    });

  const pickCuisine = (name: string) => {
    setFilters((f) => ({ ...f, cuisine: f.cuisine === name ? undefined : name }));
    window.setTimeout(() => gridRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };

  const prompts = home?.genie_prompts?.length ? home.genie_prompts : DEFAULT_PROMPTS;
  const restaurants = active ? browse : home?.restaurants ?? null;
  const loadingGrid = active ? browsing && !browse : !home;
  const personalised = !!user && (user.diet !== "nonveg" || user.allergens.length > 0);
  const usual = home?.usual;
  const usualDishes = usual?.dishes ?? usual?.favourite_dishes ?? [];
  const greeting = home?.greeting ?? `Hi ${firstName(user?.name)}`;
  const sortLabel = SORTS.find((s) => s.value === (filters.sort ?? "relevance"))?.label ?? "Sort";

  if (error && !home) {
    return (
      <div className="page">
        <div className="empty">
          <h2>We couldn't load your feed</h2>
          <p className="muted">{error}</p>
          <button type="button" className="btn btn-primary" onClick={load}><RefreshIcon size={18} /> Try again</button>
        </div>
      </div>
    );
  }

  return (
    <div className="page home">
      <section className="home-top">
        <div className="hero-genie">
          <div className="hero-genie-copy">
            <p className="eyebrow">{home ? greeting : <Skeleton style={{ width: 180, height: 14 }} />}</p>
            <h1>Hungry but can't decide?<br /><span>Tell Genie.</span></h1>
            <p className="hero-sub">Say it like you'd tell a friend. Genie picks dishes that fit your taste, diet and budget, and can place the order for you.</p>
            <form
              className="hero-ask"
              onSubmit={(e) => {
                e.preventDefault();
                if (ask.trim()) {
                  openGenie(ask.trim());
                  setAsk("");
                }
              }}
            >
              <SparkleIcon size={20} className="hero-ask-icon" />
              <input value={ask} onChange={(e) => setAsk(e.target.value)} placeholder="e.g. Paneer something under ₹250, quick" aria-label="Tell Genie what you're craving" />
              <button type="submit" className="hero-ask-go" aria-label="Ask Genie"><SendIcon size={18} /></button>
            </form>
            <div className="hero-chips">
              {prompts.slice(0, 3).map((p) => (
                <button key={p} type="button" className="prompt-chip" onClick={() => openGenie(p)}>{p}</button>
              ))}
            </div>
          </div>
          <div className="hero-genie-art" aria-hidden>
            <div className="hero-plate p1"><Img src="/media/dishes/masala-dosa.jpg" alt="" /></div>
            <div className="hero-plate p2"><Img src="/media/dishes/butter-chicken.jpg" alt="" /></div>
            <div className="hero-plate p3"><Img src="/media/dishes/gulab-jamun.jpg" alt="" /></div>
            <div className="hero-bubble"><GenieMark size={26} /><span>Found 4 spicy picks under ₹300</span></div>
          </div>
        </div>

        {(usual || !home) && (
          <div className="usual">
            {usual ? (
              <>
                <div className="usual-media"><Img src={usual.restaurant_image} alt={usual.restaurant_name} /></div>
                <div className="usual-body">
                  <p className="eyebrow">Order again</p>
                  <h3>{usual.restaurant_name}</h3>
                  <p className="usual-dishes">{usualDishes.map((d) => d.name).join(", ") || "Your favourites"}</p>
                  <p className="muted usual-times">Ordered {usual.times_ordered} time{usual.times_ordered === 1 ? "" : "s"}</p>
                  <button type="button" className="btn btn-outline" onClick={() => openGenie("Order my usual")}>
                    <RefreshIcon size={16} /> Reorder
                  </button>
                </div>
              </>
            ) : (
              <>
                <Skeleton className="usual-media" />
                <div className="usual-body">
                  <Skeleton style={{ width: 80, height: 12 }} />
                  <Skeleton style={{ width: "70%", height: 20, marginTop: 10 }} />
                  <Skeleton style={{ width: "90%", height: 14, marginTop: 10 }} />
                </div>
              </>
            )}
          </div>
        )}
      </section>

      <section className="section">
        <h2 className="section-title">{firstName(user?.name)}, what's on your mind?</h2>
        <div className="cuisines" role="list">
          {home
            ? home.cuisines.map((c) => (
                <button
                  key={c.name}
                  type="button"
                  role="listitem"
                  className={`cuisine ${filters.cuisine === c.name ? "is-on" : ""}`}
                  onClick={() => pickCuisine(c.name)}
                  aria-pressed={filters.cuisine === c.name}
                >
                  <span className="cuisine-img"><Img src={cuisineImage(c)} alt="" label={c.name} /></span>
                  <span className="cuisine-name">{c.name}</span>
                </button>
              ))
            : Array.from({ length: 8 }, (_, i) => (
                <div key={i} className="cuisine"><Skeleton className="cuisine-img" /><Skeleton style={{ width: 60, height: 12 }} /></div>
              ))}
        </div>
      </section>

      <section className="section" ref={gridRef}>
        <div className="grid-head">
          <h2 className="section-title">
            {filters.cuisine ? `${filters.cuisine} restaurants` : `Restaurants delivering to you`}
            {restaurants && <span className="count">{restaurants.length}</span>}
          </h2>
        </div>
        <div className="filterbar" role="toolbar" aria-label="Filters">
          <div className="sort" ref={sortRef}>
            <button type="button" className={`fchip ${filters.sort && filters.sort !== "relevance" ? "is-on" : ""}`} onClick={() => setSortOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={sortOpen}>
              <SlidersIcon size={16} /> {filters.sort && filters.sort !== "relevance" ? sortLabel : "Sort"} <ChevronDown size={14} />
            </button>
            {sortOpen && (
              <div className="menu sort-menu" role="listbox">
                {SORTS.map((s) => (
                  <button
                    key={s.value}
                    type="button"
                    role="option"
                    aria-selected={(filters.sort ?? "relevance") === s.value}
                    className={(filters.sort ?? "relevance") === s.value ? "is-on" : ""}
                    onClick={() => { setFilters((f) => ({ ...f, sort: s.value === "relevance" ? undefined : s.value })); setSortOpen(false); }}
                  >
                    <span className="radio" aria-hidden />{s.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="filters">
          <FilterChip on={filters.max_eta === 30} label="Fast delivery" onClick={(on) => toggle({ max_eta: 30 }, on)} />
          <FilterChip on={filters.min_rating === 4} label="Ratings 4.0+" onClick={(on) => toggle({ min_rating: 4 }, on)} />
          <FilterChip on={!!filters.veg} label="Pure Veg" onClick={(on) => toggle({ veg: true }, on)} />
          <FilterChip on={filters.max_cost_for_two === 300} label="Less than ₹300" onClick={(on) => toggle({ max_cost_for_two: 300 }, on)} />
          <FilterChip on={filters.max_cost_for_two === 600} label="₹300-₹600" onClick={(on) => toggle({ max_cost_for_two: 600 }, on)} />
          {filters.cuisine && (
            <button type="button" className="fchip is-on" onClick={() => setFilters((f) => ({ ...f, cuisine: undefined }))}>
              {filters.cuisine} <CloseIcon size={14} />
            </button>
          )}
          {active && <button type="button" className="linkish clear-all" onClick={() => setFilters({})}>Clear all</button>}
          </div>
        </div>

        <div className={`rgrid ${browsing && browse ? "is-refreshing" : ""}`}>
          {loadingGrid
            ? Array.from({ length: 8 }, (_, i) => <RestaurantCardSkeleton key={i} />)
            : restaurants?.map((r) => <RestaurantCard key={r.restaurant_id} r={r} showSafe={personalised} />)}
        </div>
        {!loadingGrid && restaurants?.length === 0 && (
          <div className="empty">
            <h3>No restaurants match these filters</h3>
            <p className="muted">Try removing a filter, or ask Genie to find something close.</p>
            <button type="button" className="btn btn-outline" onClick={() => setFilters({})}>Clear filters</button>
          </div>
        )}
      </section>
    </div>
  );
}

function FilterChip({ on, label, onClick }: { on: boolean; label: string; onClick: (on: boolean) => void }) {
  return (
    <button type="button" className={`fchip ${on ? "is-on" : ""}`} aria-pressed={on} onClick={() => onClick(on)}>
      {label}
      {on && <CloseIcon size={14} />}
    </button>
  );
}
