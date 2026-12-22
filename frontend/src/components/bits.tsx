// Small food-app building blocks: image with warm fallback, veg marks, rating badge, skeletons.

import { useState, type CSSProperties } from "react";
import { StarIcon, ChilliIcon } from "./Icons";
import type { VegType } from "../types";

const WARM = [
  ["#F9A26C", "#F2542D"],
  ["#F6C177", "#E07A2E"],
  ["#F4B58A", "#C8553D"],
  ["#FFCF8B", "#EF8A3C"],
  ["#E9B384", "#B5523B"],
];

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function Img({ src, alt, className, label, eager }: { src?: string | null; alt: string; className?: string; label?: string; eager?: boolean }) {
  const [failed, setFailed] = useState(!src);
  const [loaded, setLoaded] = useState(false);
  const name = label ?? alt;
  if (failed || !src) {
    const [a, b] = WARM[hash(name) % WARM.length];
    const style: CSSProperties = { background: `radial-gradient(120% 90% at 20% 10%, ${a}, ${b})` };
    return (
      <div className={`img-fallback ${className ?? ""}`} style={style} role="img" aria-label={alt}>
        <span>{name.trim().charAt(0).toUpperCase()}</span>
      </div>
    );
  }
  return (
    <img
      className={`${className ?? ""} ${loaded ? "is-loaded" : "is-loading"}`}
      src={src}
      alt={alt}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      onLoad={() => setLoaded(true)}
      onError={() => setFailed(true)}
    />
  );
}

export function VegMark({ type, size = 14 }: { type: VegType | string; size?: number }) {
  const t = type === "veg" ? "veg" : type === "egg" ? "egg" : "nonveg";
  const label = t === "veg" ? "Vegetarian" : t === "egg" ? "Contains egg" : "Non-vegetarian";
  return (
    <span className={`vegmark vegmark-${t}`} style={{ width: size, height: size }} role="img" aria-label={label} title={label}>
      {t === "nonveg" ? <i className="tri" /> : <i className="dot" />}
    </span>
  );
}

export function RatingBadge({ rating, small }: { rating: number; small?: boolean }) {
  const tone = rating >= 4 ? "good" : rating >= 3.5 ? "ok" : "meh";
  return (
    <span className={`rating rating-${tone} ${small ? "rating-sm" : ""}`} aria-label={`Rated ${rating.toFixed(1)} out of 5`}>
      <StarIcon size={small ? 9 : 11} />
      {rating.toFixed(1)}
    </span>
  );
}

export function Spice({ level }: { level: number }) {
  if (!level || level < 2) return null;
  const n = Math.min(3, level >= 4 ? 3 : level >= 3 ? 2 : 1);
  return (
    <span className="spice" title={`Spice level ${level} of 5`} aria-label={`Spice level ${level} of 5`}>
      {Array.from({ length: n }, (_, i) => <ChilliIcon key={i} size={12} />)}
    </span>
  );
}

export function Skeleton({ className, style }: { className?: string; style?: CSSProperties }) {
  return <span className={`skeleton ${className ?? ""}`} style={style} aria-hidden />;
}

export function Spinner({ size = 16 }: { size?: number }) {
  return <span className="spinner" style={{ width: size, height: size }} aria-hidden />;
}
