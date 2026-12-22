import { useEffect, useRef, useState } from "react";
import { api, errorMessage } from "../api";
import { DishTile } from "../components/DishTile";
import { SearchIcon, SparkleIcon } from "../components/Icons";
import { RestaurantCard, RestaurantCardSkeleton } from "../components/RestaurantCard";
import { Skeleton } from "../components/bits";
import { navigate } from "../router";
import { useStore } from "../store";
import type { SearchData } from "../types";

const POPULAR = ["Biryani", "Masala dosa", "Paneer", "Pizza", "Momos", "Gulab jamun", "Butter chicken", "Rolls"];

export function SearchPage({ q }: { q: string }) {
  const { openGenie } = useStore();
  const [input, setInput] = useState(q);
  const [data, setData] = useState<SearchData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"dishes" | "restaurants">("dishes");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => setInput(q), [q]);
  useEffect(() => inputRef.current?.focus(), []);

  useEffect(() => {
    const term = input.trim();
    if (term !== q) {
      const t = window.setTimeout(() => navigate(`/search?q=${encodeURIComponent(term)}`, { replace: true }), 250);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [input, q]);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setData(null);
      return;
    }
    let alive = true;
    setLoading(true);
    setError(null);
    const t = window.setTimeout(() => {
      api
        .search(term)
        .then((d) => {
          if (!alive) return;
          setData(d);
          if (d.dishes.length === 0 && d.restaurants.length > 0) setTab("restaurants");
          else if (d.dishes.length > 0) setTab("dishes");
        })
        .catch((e) => alive && setError(errorMessage(e)))
        .finally(() => alive && setLoading(false));
    }, 200);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [q]);

  const term = q.trim();

  return (
    <div className="page search-page">
      <form className="search-big" role="search" onSubmit={(e) => e.preventDefault()}>
        <SearchIcon size={20} />
        <input ref={inputRef} type="search" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Search for dishes or restaurants" aria-label="Search" />
      </form>

      {term.length < 2 ? (
        <section className="section">
          <h2 className="section-title">Popular searches</h2>
          <div className="chips">
            {POPULAR.map((p) => (
              <button key={p} type="button" className="chip chip-lg" onClick={() => setInput(p)}><SearchIcon size={14} /> {p}</button>
            ))}
          </div>
          <button type="button" className="genie-nudge" onClick={() => openGenie()}>
            <SparkleIcon size={18} />
            <span><strong>Not sure what to search?</strong> Describe a craving and Genie will find it.</span>
          </button>
        </section>
      ) : (
        <>
          {data?.did_you_mean && (
            <p className="dym">
              Did you mean{" "}
              <button type="button" className="linkish" onClick={() => setInput(data.did_you_mean ?? "")}>“{data.did_you_mean}”</button>?
            </p>
          )}
          {data?.note && <p className="search-note">{data.note}</p>}
          <div className="tabs" role="tablist">
            <button role="tab" type="button" aria-selected={tab === "dishes"} className={tab === "dishes" ? "is-on" : ""} onClick={() => setTab("dishes")}>
              Dishes{data ? ` (${data.dishes.length})` : ""}
            </button>
            <button role="tab" type="button" aria-selected={tab === "restaurants"} className={tab === "restaurants" ? "is-on" : ""} onClick={() => setTab("restaurants")}>
              Restaurants{data ? ` (${data.restaurants.length})` : ""}
            </button>
          </div>
          {error && <p className="form-error">{error}</p>}
          {loading && !data ? (
            <div className="dgrid">{Array.from({ length: 6 }, (_, i) => <div key={i} className="dtile"><Skeleton className="dtile-media" /><div className="dtile-body"><Skeleton style={{ width: "70%", height: 16 }} /></div></div>)}</div>
          ) : tab === "dishes" ? (
            data && data.dishes.length > 0 ? (
              <div className={`dgrid ${loading ? "is-refreshing" : ""}`}>{data.dishes.map((d) => <DishTile key={d.dish_id} dish={d} />)}</div>
            ) : data ? (
              <NoResults term={term} onGenie={() => openGenie(`I'm looking for ${term}`)} />
            ) : null
          ) : loading && !data ? (
            <div className="rgrid">{Array.from({ length: 4 }, (_, i) => <RestaurantCardSkeleton key={i} />)}</div>
          ) : data && data.restaurants.length > 0 ? (
            <div className={`rgrid ${loading ? "is-refreshing" : ""}`}>{data.restaurants.map((r) => <RestaurantCard key={r.restaurant_id} r={r} />)}</div>
          ) : data ? (
            <NoResults term={term} onGenie={() => openGenie(`I'm looking for ${term}`)} />
          ) : null}
        </>
      )}
    </div>
  );
}

function NoResults({ term, onGenie }: { term: string; onGenie: () => void }) {
  return (
    <div className="empty">
      <h3>Nothing for “{term}” yet</h3>
      <p className="muted">Check the spelling, or let Genie hunt for something similar.</p>
      <button type="button" className="btn btn-primary" onClick={onGenie}><SparkleIcon size={16} /> Ask Genie</button>
    </div>
  );
}
