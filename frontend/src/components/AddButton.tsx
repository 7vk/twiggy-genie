// The ADD pill that turns into a − qty + stepper. Disabled (with a reason) for dishes the user can't eat.

import { useEffect, useRef, useState } from "react";
import { useStore } from "../store";
import type { DishCard } from "../types";
import { MinusIcon, PlusIcon } from "./Icons";

type DishLike = Pick<DishCard, "dish_id" | "name" | "restaurant_name" | "restaurant_id"> & { suitable_for_you?: boolean };

export function AddButton({ dish, size = "md", blockedLabel }: { dish: DishLike; size?: "sm" | "md"; blockedLabel?: string }) {
  const { qtyOf, add, setQty, busyDish } = useStore();
  const qty = qtyOf(dish.dish_id);
  const busy = busyDish === dish.dish_id;
  const [pop, setPop] = useState(false);
  const prev = useRef(qty);

  useEffect(() => {
    if (qty !== prev.current) {
      setPop(true);
      const t = window.setTimeout(() => setPop(false), 320);
      prev.current = qty;
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [qty]);

  if (dish.suitable_for_you === false) {
    return (
      <button type="button" className={`addbtn addbtn-${size} addbtn-blocked`} disabled aria-label={`${dish.name} is not available for you`}>
        {blockedLabel ?? "ADD"}
      </button>
    );
  }

  if (qty > 0) {
    return (
      <div className={`addbtn addbtn-${size} stepper ${pop ? "pop" : ""} ${busy ? "is-busy" : ""}`} role="group" aria-label={`${dish.name} quantity`}>
        <button type="button" onClick={() => setQty(dish.dish_id, qty - 1)} disabled={busy} aria-label={`Remove one ${dish.name}`}>
          <MinusIcon size={size === "sm" ? 14 : 16} />
        </button>
        <span aria-live="polite">{qty}</span>
        <button type="button" onClick={() => add(dish)} disabled={busy || qty >= 10} aria-label={`Add one more ${dish.name}`}>
          <PlusIcon size={size === "sm" ? 14 : 16} />
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      className={`addbtn addbtn-${size} ${busy ? "is-busy" : ""}`}
      onClick={() => add(dish)}
      disabled={busy}
      aria-label={`Add ${dish.name} to cart`}
    >
      ADD
      <PlusIcon size={11} className="addbtn-plus" />
    </button>
  );
}
