/**
 * The AutoFlow logo: two workflow steps joined by the path between them.
 *
 * This is the only place the logo is drawn in the app. The browser tab icon in
 * app/icon.svg and app/apple-icon.png use the same shapes, so change them together.
 */

const INK = "#241812"
const PAPER = "#F6F1EA"
const CORAL = "#EB5E3D"

/** The square mark on its own. Use `inverse` on dark backgrounds. */
export function LogoMark({ size = 32, inverse = false, className = "", label }) {
  const tile = inverse ? PAPER : INK
  const line = inverse ? INK : PAPER

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      className={`block shrink-0 ${className}`}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <rect width="48" height="48" rx="13" fill={tile} />
      <path d="M14 34C27 34 21 14 34 14" fill="none" stroke={line} strokeWidth="4.6" strokeLinecap="round" />
      <circle cx="13.5" cy="34" r="5.4" fill={line} />
      <circle cx="34.5" cy="14" r="5.4" fill={CORAL} />
    </svg>
  )
}

/** The mark with the name beside it. */
export default function Logo({ size = 32, inverse = false, className = "", textClassName = "text-xl" }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark size={size} inverse={inverse} />
      <span
        className={`font-display font-bold leading-none tracking-[-0.035em] ${textClassName}`}
        style={{ color: inverse ? PAPER : INK }}
      >
        AutoFlow
      </span>
    </span>
  )
}
