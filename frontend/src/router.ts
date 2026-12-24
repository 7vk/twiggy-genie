// Tiny hash router: #/ (Genie, the landing page) , #/explore , #/search?q= , #/r/<id> , #/checkout , #/track/<id> , #/orders , #/profile , #/browse?cuisine=

import { useEffect, useState } from "react";

export type Route =
  | { name: "genie"; params: URLSearchParams }
  | { name: "explore"; params: URLSearchParams }
  | { name: "search"; params: URLSearchParams }
  | { name: "restaurant"; id: string; params: URLSearchParams }
  | { name: "checkout"; params: URLSearchParams }
  | { name: "track"; id: string; params: URLSearchParams }
  | { name: "orders"; params: URLSearchParams }
  | { name: "profile"; params: URLSearchParams };

export function parseHash(hash: string): Route {
  const raw = hash.replace(/^#/, "") || "/";
  const [path, query = ""] = raw.split("?");
  const params = new URLSearchParams(query);
  const seg = path.split("/").filter(Boolean).map(decodeURIComponent);
  switch (seg[0]) {
    case "explore":
      return { name: "explore", params };
    case "search":
      return { name: "search", params };
    case "r":
      if (seg[1]) return { name: "restaurant", id: seg[1], params };
      break;
    case "checkout":
      return { name: "checkout", params };
    case "track":
      if (seg[1]) return { name: "track", id: seg[1], params };
      break;
    case "orders":
      return { name: "orders", params };
    case "profile":
      return { name: "profile", params };
  }
  return { name: "genie", params };
}

export function navigate(to: string, opts: { replace?: boolean } = {}): void {
  const hash = to.startsWith("#") ? to : `#${to}`;
  if (opts.replace) {
    history.replaceState(null, "", hash);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  } else if (location.hash !== hash) {
    location.hash = hash;
  }
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(location.hash));
  useEffect(() => {
    const on = () => {
      setRoute(parseHash(location.hash));
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}

export const href = (to: string) => `#${to}`;
