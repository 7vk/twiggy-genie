import { rupees } from "../format";
import { href } from "../router";
import { useStore } from "../store";
import { CartIcon, ChevronRight } from "./Icons";

export function CartBar({ hidden }: { hidden: boolean }) {
  const { cart } = useStore();
  const show = !hidden && !!cart && cart.item_count > 0;
  return (
    <div className={`cartbar-wrap ${show ? "is-shown" : ""}`} aria-hidden={!show}>
      {cart && cart.item_count > 0 && (
        <a className="cartbar" href={href("/checkout")} tabIndex={show ? 0 : -1}>
          <span className="cartbar-left">
            <span className="cartbar-count">
              {cart.item_count} item{cart.item_count > 1 ? "s" : ""} <span className="cartbar-sep">|</span> {rupees(cart.subtotal)}
            </span>
            <span className="cartbar-from">From {cart.restaurant_name}</span>
          </span>
          <span className="cartbar-cta">
            <CartIcon size={18} /> View cart <ChevronRight size={18} />
          </span>
        </a>
      )}
    </div>
  );
}
