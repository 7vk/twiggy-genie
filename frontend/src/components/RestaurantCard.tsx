import { etaRange, km, rupees } from "../format";
import { href } from "../router";
import type { RestaurantCard as R } from "../types";
import { Img, RatingBadge, Skeleton } from "./bits";
import { ShieldIcon } from "./Icons";

export function RestaurantCard({ r, showSafe }: { r: R; showSafe?: boolean }) {
  const hidden = r.total_dishes - r.safe_dish_count;
  return (
    <a className={`rcard ${r.is_open ? "" : "is-closed"}`} href={href(`/r/${encodeURIComponent(r.restaurant_id)}`)}>
      <div className="rcard-media">
        <Img src={r.image} alt={r.name} className="rcard-img" />
        <div className="rcard-scrim" />
        {r.top_dishes.length > 0 && <span className="rcard-dishes">{r.top_dishes.slice(0, 2).join(" · ")}</span>}
        {!r.is_open && <span className="rcard-closed">Closed now · {r.open_hours}</span>}
        {r.pure_veg && <span className="rcard-pureveg">Pure Veg</span>}
      </div>
      <div className="rcard-body">
        <div className="rcard-row">
          <h3 className="rcard-name">{r.name}</h3>
          <RatingBadge rating={r.rating} />
        </div>
        <div className="rcard-row rcard-meta">
          <span className="rcard-tagline">{r.tagline || r.cuisine}</span>
          <span className="rcard-cost">{rupees(r.cost_for_two)} for two</span>
        </div>
        <div className="rcard-row rcard-sub">
          <span className="rcard-eta">{r.is_open ? etaRange(r.eta_minutes) : "Opens later"}</span>
          <span className="dot-sep" aria-hidden />
          <span>{km(r.distance_km)}</span>
        </div>
        {showSafe && r.safe_dish_count > 0 && (
            <span className="rcard-safe" title={hidden > 0 ? `${hidden} dishes don't match your food preferences` : "Everything here matches your preferences"}>
              <ShieldIcon size={12} />
              {r.safe_dish_count} dishes for you
            </span>
          )}
      </div>
    </a>
  );
}

export function RestaurantCardSkeleton() {
  return (
    <div className="rcard rcard-skel" aria-hidden>
      <Skeleton className="rcard-media" />
      <div className="rcard-body">
        <Skeleton style={{ width: "70%", height: 18 }} />
        <Skeleton style={{ width: "50%", height: 13, marginTop: 10 }} />
        <Skeleton style={{ width: "40%", height: 13, marginTop: 8 }} />
      </div>
    </div>
  );
}
