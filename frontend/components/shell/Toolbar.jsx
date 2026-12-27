"use client"

/** Filtering controls and the empty / loading / failed states used by the list pages. */

import { MagnifyingGlassIcon } from "@heroicons/react/24/outline"
import { Spinner, surface } from "./ui"

export function Segmented({ label, options, value, onChange }) {
  return (
    <div role="group" aria-label={label} className="no-scrollbar flex max-w-full gap-1 overflow-x-auto rounded-xl border border-[#E5DCD0] bg-white p-1">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          onClick={() => onChange(option)}
          aria-pressed={value === option}
          className={`min-h-11 shrink-0 grow cursor-pointer whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors min-[901px]:min-h-0 ${
            value === option ? "bg-[#241812] text-white" : "text-[#736357] hover:bg-[#F6F1EA] hover:text-[#241812]"
          }`}
        >
          {option}
        </button>
      ))}
    </div>
  )
}

export function SearchBox({ label, value, onChange }) {
  return (
    <label className="relative block sm:w-60">
      <span className="sr-only">{label}</span>
      <MagnifyingGlassIcon aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A7C72]" />
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={label}
        className="auth-field min-h-11 w-full rounded-xl border border-[#E5DCD0] bg-white py-2 pl-9 pr-3 text-base text-[#241812] outline-none placeholder:text-[#A89C94] focus:border-[#EB5E3D] focus:ring-4 focus:ring-[#EB5E3D]/15 min-[901px]:min-h-0 min-[901px]:text-[13px]"
      />
    </label>
  )
}

/** Filters on the left, search on the right; stacked on narrow screens. */
export function Toolbar({ children }) {
  return <div className="my-5 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">{children}</div>
}

export function Loading({ children }) {
  return (
    <div role="status" className={`flex items-center justify-center gap-2.5 py-16 text-sm text-[#736357] ${surface}`}>
      <Spinner className="h-5 w-5" />
      {children}
    </div>
  )
}

export function Empty({ icon: Icon, title, text, children, alert }) {
  return (
    <div role={alert ? "alert" : undefined} className="flex flex-col items-center rounded-2xl border border-dashed border-[#D9CCBD] px-5 py-14 text-center">
      {Icon && (
        <span aria-hidden="true" className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-[#EB5E3D] shadow-sm">
          <Icon className="h-6 w-6" />
        </span>
      )}
      <p className="text-base font-bold text-[#241812]">{title}</p>
      {text && <p className="mt-1.5 max-w-[42ch] text-[13px] leading-relaxed text-[#736357]">{text}</p>}
      {children && <div className="mt-5 flex flex-wrap justify-center gap-2.5">{children}</div>}
    </div>
  )
}
