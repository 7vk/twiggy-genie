/** Twiggy brand mark: a sprouting twig inside a rounded bowl tile. */
export function Logo({ size = 36, withWord = true }: { size?: number; withWord?: boolean }) {
  return (
    <span className="logo">
      <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id="tg-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ff9a3c" />
            <stop offset="1" stopColor="#f2610c" />
          </linearGradient>
        </defs>
        <rect width="48" height="48" rx="14" fill="url(#tg-grad)" />
        <path d="M11 27h26a13 13 0 0 1-26 0z" fill="#fff" />
        <path d="M24 26V13" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
        <path d="M24 18c0-4 3-7 8-7 0 4-3 7-8 7z" fill="#fff" />
        <path d="M24 21c0-3-2.5-5.5-6.5-5.5 0 3 2.5 5.5 6.5 5.5z" fill="#fff" opacity=".85" />
      </svg>
      {withWord && (
        <span className="logo-word">
          Twiggy<span className="logo-genie">Genie</span>
        </span>
      )}
    </span>
  );
}
