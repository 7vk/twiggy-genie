import { useEffect, useMemo, useState } from "react";
import { api, errorMessage } from "../api";
import { DishRow, DishRowSkeleton } from "../components/DishRow";
import { Img, RatingBadge, Skeleton } from "../components/bits";
import { ChevronDown, ChevronLeft, ClockIcon, PinIcon, SearchIcon, ShieldIcon, SparkleIcon } from "../components/Icons";
import { etaRange, km, rupees } from "../format";
import { useStore } from "../store";
import type { RestaurantDetail } from "../types";

export function RestaurantPage({ id }: { id: string }) {
  const { user, openGenie } = useStore();
  const [data, setData] = useState<RestaurantDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [vegOnly, setVegOnly] = useState(false);
  const [hideUnsafe, setHideUnsafe] = useState(false);
  const [q, setQ] = useState("");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let alive = true;
    setData(null);
    setError(null);
    api.restaurant(id).then((d) => alive && setData(d)).catch((e) => alive && setError(errorMessage(e)));
    window.scrollTo({ top: 0 });
    return () => {
      alive = false;
    };
  }, [id]);

  const allDishes = useMemo(() => {
    const seen = new Map<string, boolean>();
    data?.sections.forEach((s) => s.dishes.forEach((d) => seen.set(d.dish_id, d.suitable_for_you)));
    return seen;
  }, [data]);
  const unsafeCount = [...allDishes.values()].filter((v) => !v).length;

  const sections = useMemo(() => {
    if (!data) return [];
    const term = q.trim().toLowerCase();
    return data.sections
      .map((s) => ({
        ...s,
        dishes: s.dishes.filter(
          (d) =>
            (!vegOnly || d.veg_type === "veg") &&
            (!hideUnsafe || d.suitable_for_you) &&
            (!term || d.name.toLowerCase().includes(term) || d.description.toLowerCase().includes(term)),
        ),
      }))
      .filter((s) => s.dishes.length > 0);
  }, [data, vegOnly, hideUnsafe, q]);

  if (error) {
    return (
      <div className="page">
        <div className="empty">
          <h2>Couldn't open this restaurant</h2>
          <p className="muted">{error}</p>
          <a className="btn btn-primary" href="#/">Back to home</a>
        </div>
      </div>
    );
  }

  const r = data?.restaurant;
  const personalised = !!user && (user.diet !== "nonveg" || user.allergens.length > 0);

  return (
    <div className="page rpage">
      <button type="button" className="back-link" onClick={() => history.length > 1 ? history.back() : (location.hash = "#/")}>
        <ChevronLeft size={18} /> Back
      </button>
      <section className="rhero">
        <div className="rhero-media">{r ? <Img src={r.image} alt={r.name} eager /> : <Skeleton className="fill" />}</div>
        <div className="rhero-card">
          {r ? (
            <>
              <div className="rhero-top">
                <div>
                  <h1>{r.name}</h1>
                  <p className="rhero-cuisine">{r.tagline || r.cuisine}</p>
                </div>
                <div className="rhero-rating">
                  <RatingBadge rating={r.rating} />
                  <span>{r.rating_count.toLocaleString("en-IN")}+ ratings</span>
                </div>
              </div>
              {r.description && <p className="rhero-desc">{r.description}</p>}
              <div className="rhero-facts">
                <span><ClockIcon size={16} /> {r.is_open ? etaRange(r.eta_minutes) : "Closed now"}</span>
                <span><PinIcon size={16} /> {km(r.distance_km)}</span>
                <span>{rupees(r.cost_for_two)} for two</span>
                <span className={`openpill ${r.is_open ? "is-open" : ""}`}>{r.is_open ? "Open now" : `Opens ${r.open_hours.split("-")[0]}`}</span>
              </div>
              {personalised && (
                <div className="rhero-safe">
                  <ShieldIcon size={16} />
                  <span><strong>{r.safe_dish_count} of {r.total_dishes} dishes</strong> fit your food preferences. Dishes you can't eat are marked and can't be added.</span>
                </div>
              )}
            </>
          ) : (
            <>
              <Skeleton style={{ width: "50%", height: 28 }} />
              <Skeleton style={{ width: "30%", height: 14, marginTop: 10 }} />
              <Skeleton style={{ width: "70%", height: 14, marginTop: 18 }} />
            </>
          )}
        </div>
      </section>

      <div className="menu-controls">
        <label className="toggle">
          <input type="checkbox" checked={vegOnly} onChange={(e) => setVegOnly(e.target.checked)} />
          <span className="toggle-track toggle-veg"><span className="toggle-thumb" /></span>
          Veg only
        </label>
        {unsafeCount > 0 && (
          <label className="toggle">
            <input type="checkbox" checked={hideUnsafe} onChange={(e) => setHideUnsafe(e.target.checked)} />
            <span className="toggle-track"><span className="toggle-thumb" /></span>
            Hide dishes I can't eat <span className="toggle-count">{unsafeCount}</span>
          </label>
        )}
        <div className="menu-search">
          <SearchIcon size={16} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search in menu" aria-label="Search in menu" />
        </div>
      </div>

      <div className="menu-sections">
        {!data
          ? Array.from({ length: 4 }, (_, i) => <DishRowSkeleton key={i} />)
          : sections.map((s) => {
              const open = !collapsed[s.title];
              return (
                <section key={s.title} className="msection">
                  <button type="button" className="msection-head" onClick={() => setCollapsed((c) => ({ ...c, [s.title]: open }))} aria-expanded={open}>
                    <h2>{s.title} <span>({s.dishes.length})</span></h2>
                    <ChevronDown size={20} className={open ? "rot" : ""} />
                  </button>
                  {open && <div className="msection-body">{s.dishes.map((d) => <DishRow key={`${s.title}-${d.dish_id}`} dish={d} />)}</div>}
                </section>
              );
            })}
        {data && sections.length === 0 && (
          <div className="empty">
            <h3>No dishes match</h3>
            <p className="muted">Try turning off a filter.</p>
          </div>
        )}
        {r && (
          <button type="button" className="genie-nudge" onClick={() => openGenie(`What should I order from ${r.name}?`)}>
            <SparkleIcon size={18} />
            <span><strong>Can't pick?</strong> Ask Genie what's good at {r.name}.</span>
          </button>
        )}
      </div>
    </div>
  );
}
