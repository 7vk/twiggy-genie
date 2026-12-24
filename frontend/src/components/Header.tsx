import { useEffect, useRef, useState } from "react";
import { firstName } from "../format";
import { href, navigate, type Route } from "../router";
import { useStore } from "../store";
import { CartIcon, ChevronDown, CompassIcon, LogoutIcon, PinIcon, ReceiptIcon, SearchIcon, SparkleIcon, UserIcon } from "./Icons";
import { Logo } from "./Logo";

const EXPLORE = new Set<Route["name"]>(["explore", "search", "restaurant"]);

export function Header({ route }: { route: Route }) {
  const { user, cart, signOut } = useStore();
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState(route.name === "search" ? route.params.get("q") ?? "" : "");

  useEffect(() => {
    if (route.name !== "search") setQ("");
  }, [route.name]);

  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => !menuRef.current?.contains(e.target as Node) && setMenu(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [menu]);

  const onSearch = (value: string) => {
    setQ(value);
    navigate(`/search?q=${encodeURIComponent(value)}`, { replace: route.name === "search" });
  };

  const addressLine = user?.address?.split(",").slice(0, 2).join(",") ?? "";
  const count = cart?.item_count ?? 0;

  return (
    <header className="hdr">
      <div className="hdr-inner">
        <a href={href("/")} className="hdr-logo" aria-label="Twiggy, back to Genie">
          <Logo />
        </a>
        <button type="button" className="hdr-loc" onClick={() => navigate("/profile")} aria-label="Change delivery address">
          <PinIcon size={18} className="hdr-loc-pin" />
          <span className="hdr-loc-text">
            <strong>Home</strong>
            <span>{addressLine || user?.city}</span>
          </span>
          <ChevronDown size={16} className="hdr-loc-chev" />
        </button>

        <form
          className="hdr-search"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            onSearch(q);
          }}
        >
          <SearchIcon size={18} />
          <input
            type="search"
            value={q}
            placeholder="Search for dishes or restaurants"
            aria-label="Search for dishes or restaurants"
            onFocus={() => route.name !== "search" && navigate(`/search?q=${encodeURIComponent(q)}`)}
            onChange={(e) => onSearch(e.target.value)}
          />
        </form>

        <nav className="hdr-actions" aria-label="Main">
          <a href={href("/")} className={`btn-genie ${route.name === "genie" ? "is-active" : ""}`} aria-current={route.name === "genie" ? "page" : undefined}>
            <SparkleIcon size={18} />
            <span>Genie</span>
          </a>
          <a href={href("/explore")} className={`hdr-link ${EXPLORE.has(route.name) ? "is-active" : ""}`}>
            <CompassIcon size={20} />
            <span>Explore</span>
          </a>
          <a href={href("/orders")} className={`hdr-link ${route.name === "orders" ? "is-active" : ""}`}>
            <ReceiptIcon size={20} />
            <span>Orders</span>
          </a>
          <a href={href("/checkout")} className={`hdr-link hdr-cart ${route.name === "checkout" ? "is-active" : ""}`} aria-label={`Cart, ${count} items`}>
            <span className="hdr-cart-icon">
              <CartIcon size={21} />
              {count > 0 && <span className="badge" key={count}>{count}</span>}
            </span>
            <span>Cart</span>
          </a>
          <div className="hdr-menu" ref={menuRef}>
            <button type="button" className="avatar" onClick={() => setMenu((m) => !m)} aria-haspopup="menu" aria-expanded={menu} aria-label="Account menu">
              {firstName(user?.name).charAt(0).toUpperCase()}
            </button>
            {menu && (
              <div className="menu" role="menu">
                <div className="menu-head">
                  <strong>{user?.name}</strong>
                  <span>{user?.email}</span>
                </div>
                <a role="menuitem" href={href("/profile")} onClick={() => setMenu(false)}><UserIcon size={18} /> Profile & preferences</a>
                <a role="menuitem" href={href("/orders")} onClick={() => setMenu(false)}><ReceiptIcon size={18} /> Your orders</a>
                <button role="menuitem" type="button" onClick={signOut}><LogoutIcon size={18} /> Log out</button>
              </div>
            )}
          </div>
        </nav>
      </div>
    </header>
  );
}

export function BottomNav({ route }: { route: Route }) {
  const item = (name: string, to: string, label: string, Icon: typeof CompassIcon) => (
    <a href={href(to)} className={`bnav-item ${route.name === name ? "is-active" : ""}`}>
      <Icon size={22} />
      <span>{label}</span>
    </a>
  );
  return (
    <nav className="bnav" aria-label="Primary">
      {item("explore", "/explore", "Explore", CompassIcon)}
      {item("search", "/search", "Search", SearchIcon)}
      <a href={href("/")} className={`bnav-item bnav-genie ${route.name === "genie" ? "is-active" : ""}`}>
        <span className="bnav-genie-orb"><SparkleIcon size={22} /></span>
        <span>Genie</span>
      </a>
      {item("orders", "/orders", "Orders", ReceiptIcon)}
      {item("profile", "/profile", "Profile", UserIcon)}
    </nav>
  );
}
