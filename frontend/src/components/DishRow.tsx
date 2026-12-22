// Menu row in the familiar food-app pattern: details on the left, photo with overlapping ADD on the right.

import { useState } from "react";
import { allergenLabel, rupees } from "../format";
import type { DishCard } from "../types";
import { AddButton } from "./AddButton";
import { Img, Spice, VegMark } from "./bits";
import { ShieldIcon, StarIcon } from "./Icons";
import { useStore } from "../store";

export function blockedReason(dish: DishCard): string {
  return dish.blocked_reasons[0] ?? "Doesn't match your preferences";
}

export function safetyTooltip(dish: DishCard, allergens: string[]): string {
  const hit = dish.allergens.find((a) => allergens.includes(a));
  if (hit) return `Hidden from your orders because of your ${allergenLabel(hit).toLowerCase()} allergy. Genie won't add it either.`;
  return `Hidden from your orders because it doesn't fit your food preference. Genie won't add it either.`;
}

export function DishRow({ dish }: { dish: DishCard }) {
  const { user } = useStore();
  const [expanded, setExpanded] = useState(false);
  const blocked = !dish.suitable_for_you;
  const long = dish.description.length > 110;
  return (
    <article className={`dish ${blocked ? "is-blocked" : ""}`}>
      <div className="dish-info">
        <div className="dish-tags">
          <VegMark type={dish.veg_type} />
          {dish.bestseller && <span className="tag-bestseller"><StarIcon size={10} /> Bestseller</span>}
        </div>
        <h4 className="dish-name">{dish.name}</h4>
        <div className="dish-price">{rupees(dish.price)}</div>
        <div className="dish-rating">
          {dish.rating > 0 && (
            <span className="dish-stars"><StarIcon size={11} /> {dish.rating.toFixed(1)}</span>
          )}
          <Spice level={dish.spice_level} />
        </div>
        {dish.description && (
          <p className={`dish-desc ${expanded ? "is-open" : ""}`}>
            {dish.description}
            {long && !expanded && (
              <button type="button" className="linkish" onClick={() => setExpanded(true)}>more</button>
            )}
          </p>
        )}
        {blocked && (
          <span className="safety-label" tabIndex={0} data-tip={safetyTooltip(dish, user?.allergens ?? [])}>
            <ShieldIcon size={13} />
            {blockedReason(dish)} · not for you
          </span>
        )}
      </div>
      <div className="dish-media">
        <Img src={dish.image} alt={dish.name} className="dish-img" />
        <div className="dish-add">
          <AddButton dish={dish} />
        </div>
      </div>
    </article>
  );
}

export function DishRowSkeleton() {
  return (
    <div className="dish" aria-hidden>
      <div className="dish-info">
        <span className="skeleton" style={{ width: 14, height: 14 }} />
        <span className="skeleton" style={{ width: "55%", height: 18, marginTop: 10 }} />
        <span className="skeleton" style={{ width: 60, height: 14, marginTop: 8 }} />
        <span className="skeleton" style={{ width: "85%", height: 12, marginTop: 14 }} />
      </div>
      <div className="dish-media"><span className="skeleton dish-img" /></div>
    </div>
  );
}
