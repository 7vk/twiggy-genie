// Twiggy brand mark: a coral tile with a white sprouting twig that also reads as a "t".

export function LogoMark({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden focusable={false} className="logo-mark">
      <rect width="40" height="40" rx="12" fill="var(--brand)" />
      <path d="M20 31V14.5" stroke="#fff" strokeWidth="3.6" strokeLinecap="round" />
      <path d="M13 19.5h14" stroke="#fff" strokeWidth="3.6" strokeLinecap="round" />
      <path d="M20 14.5c0-4.4 2.9-7.4 8-7.6-.2 4.8-3.3 7.6-8 7.6Z" fill="#FFD3B8" />
      <path d="M20 31c2.6 0 4.4-1 5.4-2.6" stroke="#fff" strokeWidth="3.6" strokeLinecap="round" fill="none" />
    </svg>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="logo">
      <LogoMark size={compact ? 30 : 34} />
      <span className="logo-word">twiggy</span>
    </span>
  );
}

/** Genie's avatar: a charcoal disc with a warm two-point sparkle. */
export function GenieMark({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden focusable={false} className="genie-mark">
      <circle cx="20" cy="20" r="20" fill="var(--ink)" />
      <path d="M18 8.5c.8 6.6 3.4 9.4 10 10.2-6.6.8-9.2 3.6-10 10.2-.8-6.6-3.4-9.4-10-10.2 6.6-.8 9.2-3.6 10-10.2Z" fill="var(--saffron)" />
      <path d="M28.5 23.5c.4 2.7 1.4 3.8 4 4.2-2.6.4-3.6 1.5-4 4.2-.4-2.7-1.4-3.8-4-4.2 2.6-.4 3.6-1.5 4-4.2Z" fill="var(--brand)" />
    </svg>
  );
}
