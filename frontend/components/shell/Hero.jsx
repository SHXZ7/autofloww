"use client"

/** The espresso panel at the top of a page: something on the left, key figures on the right. */

import { ChevronRightIcon } from "@heroicons/react/24/outline"

// The editor's dotted canvas, on espresso
const DOTS = {
  backgroundImage: "radial-gradient(rgba(246,241,234,0.09) 1px, transparent 1px)",
  backgroundSize: "20px 20px",
}

function Figure({ label, value, bar, onClick, active }) {
  const Box = onClick ? "button" : "div"
  return (
    <Box
      type={onClick ? "button" : undefined}
      onClick={onClick}
      aria-pressed={active}
      className={`group flex min-w-0 flex-col rounded-xl border bg-[#30221B] p-2.5 text-left transition-colors sm:p-3.5 ${
        active ? "border-[#EB5E3D]" : "border-white/10"
      } ${onClick ? "cursor-pointer hover:border-[#EB5E3D]" : ""}`}
    >
      <span className="flex items-center justify-between gap-1 text-[11px] font-medium text-[#B9ABA0] sm:text-xs">
        <span className="truncate">{label}</span>
        {onClick && (
          <ChevronRightIcon aria-hidden="true" className="hidden h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:text-[#EB5E3D] sm:block" />
        )}
      </span>
      <span className="mt-1.5 truncate font-display text-[13px] font-bold leading-tight text-[#F6F1EA] min-[360px]:text-sm sm:text-xl">
        {value}
      </span>
      {bar && <span className="mt-auto block pt-2">{bar}</span>}
    </Box>
  )
}

/** A thin bar for a figure. `share` runs from 0 to 1. */
export function Meter({ share, colour = "#4FC3AA" }) {
  return (
    <span className="block h-1.5 overflow-hidden rounded-full bg-white/15">
      <span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${Math.round(share * 100)}%`, backgroundColor: colour }} />
    </span>
  )
}

export default function Hero({ label, figures, children }) {
  return (
    <section aria-label={label} className="overflow-hidden rounded-2xl bg-[#241812] text-[#F6F1EA]" style={DOTS}>
      <div className="flex flex-col gap-5 p-4 sm:p-6 lg:flex-row lg:items-center lg:justify-between lg:gap-8">
        <div className="min-w-0 flex-1">{children}</div>
        {figures && (
          <div className="grid grid-cols-3 gap-2 sm:gap-3 lg:w-[500px] lg:shrink-0">
            {figures.map((figure) => (
              <Figure key={figure.label} {...figure} />
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

/** The usual left side of a hero: a heading and a line under it, with an optional action. */
export function HeroText({ title, text, children }) {
  return (
    <div>
      <h2 className="font-display text-xl font-bold tracking-tight !text-[#F6F1EA] sm:text-2xl">{title}</h2>
      <p className="mt-1.5 max-w-[46ch] text-[13px] leading-relaxed text-[#B9ABA0]">{text}</p>
      {children && <div className="mt-4 flex flex-wrap items-center gap-2.5">{children}</div>}
    </div>
  )
}
