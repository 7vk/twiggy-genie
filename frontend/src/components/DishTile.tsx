// Compact dish card used in search results and Genie result carousels.

import { etaRange, rupees } from "../format";
import { href } from "../router";
import type { DishCard } from "../types";
import { AddButton } from "./AddButton";
import { Img, VegMark } from "./bits";
import { ShieldIcon, StarIcon } from "./Icons";
import { blockedReason } from "./DishRow";

export function DishTile({ dish, eta, compact }: { dish: DishCard; eta?: number; compact?: boolean }) {
  const blocked = !dish.suitable_for_you;
  const e = dish.eta_minutes ?? eta;
  return (
    <article className={`dtile ${compact ? "dtile-compact" : ""} ${blocked ? "is-blocked" : ""}`}>
      <div className="dtile-media">
        <Img src={dish.image} alt={dish.name} className="dtile-img" />
        {dish.bestseller && <span className="dtile-best"><StarIcon size={9} /> Bestseller</span>}
      </div>
      <div className="dtile-body">
        <div className="dtile-top">
          <VegMark type={dish.veg_type} size={12} />
          <h4 className="dtile-name" title={dish.name}>{dish.name}</h4>
        </div>
        <a className="dtile-rest" href={href(`/r/${encodeURIComponent(dish.restaurant_id)}`)}>
          {dish.restaurant_name}
        </a>
        {blocked ? (
          <span className="safety-label safety-label-sm"><ShieldIcon size={12} /> {blockedReason(dish)}</span>
        ) : (
          <div className="dtile-meta">
            {e ? <span>{etaRange(e)}</span> : null}
            {dish.rating > 0 && <span className="dtile-rate"><StarIcon size={10} /> {dish.rating.toFixed(1)}</span>}
          </div>
        )}
        <div className="dtile-foot">
          <span className="dtile-price">{rupees(dish.price)}</span>
          <AddButton dish={dish} size="sm" />
        </div>
      </div>
    </article>
  );
}
