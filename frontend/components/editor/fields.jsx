"use client"

/** Form controls for the step settings panel. Every change is applied to the step at once. */

import { useId, useState } from "react"
import { CheckIcon, ChevronDownIcon, ClipboardDocumentIcon } from "@heroicons/react/24/outline"

const box =
  "auth-field w-full rounded-lg border border-[#E0D6CA] bg-[#FCFAF7] px-3 py-2 text-base text-[#241812] outline-none transition-colors placeholder:text-[#A89C94] focus:border-[#EB5E3D] focus:bg-white focus:ring-4 focus:ring-[#EB5E3D]/15 disabled:opacity-60 sm:text-[13px]"

export function FieldShell({ label, help, error, aside, children }) {
  const id = useId()
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-[13px] font-semibold text-[#241812]">{label}</label>
        {aside}
      </div>
      {children(id)}
      {error ? (
        <p role="alert" className="mt-1.5 text-xs text-[#C2441F]">{error}</p>
      ) : help ? (
        <p className="mt-1.5 text-xs leading-relaxed text-[#8A7C72]">{help}</p>
      ) : null}
    </div>
  )
}

export function TextField({ label, help, value, onChange, type = "text", placeholder, mono, aside, ...rest }) {
  return (
    <FieldShell label={label} help={help} aside={aside}>
      {(id) => (
        <input
          id={id}
          type={type}
          value={value ?? ""}
          onChange={(event) => onChange(type === "number" ? event.target.value : event.target.value)}
          placeholder={placeholder}
          spellCheck={type === "text" && !mono ? undefined : false}
          className={`${box} ${mono ? "font-mono" : ""}`}
          {...rest}
        />
      )}
    </FieldShell>
  )
}

export function TextArea({ label, help, value, onChange, placeholder, rows = 4, mono, error, aside }) {
  return (
    <FieldShell label={label} help={help} error={error} aside={aside}>
      {(id) => (
        <textarea
          id={id}
          value={value ?? ""}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          rows={rows}
          aria-invalid={error ? true : undefined}
          spellCheck={mono ? false : undefined}
          className={`${box} resize-y leading-relaxed ${mono ? "font-mono text-xs sm:text-xs" : ""}`}
        />
      )}
    </FieldShell>
  )
}

export function Select({ label, help, value, onChange, options }) {
  return (
    <FieldShell label={label} help={help}>
      {(id) => (
        <div className="relative">
          <select id={id} value={value} onChange={(event) => onChange(event.target.value)} className={`${box} cursor-pointer appearance-none pr-9`}>
            {options.map(([optionValue, optionLabel, disabled]) => (
              <option disabled={disabled} key={optionValue} value={optionValue}>{optionLabel}</option>
            ))}
          </select>
          <ChevronDownIcon aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A7C72]" />
        </div>
      )}
    </FieldShell>
  )
}

/** Small buttons that pick one value, like days of the week. */
export function Choice({ label, value, onChange, options }) {
  return (
    <div>
      <p className="mb-1.5 text-[13px] font-semibold text-[#241812]">{label}</p>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
        {options.map(([optionValue, optionLabel]) => {
          const on = String(optionValue) === String(value)
          return (
            <button
              key={optionValue}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(optionValue)}
              className={`cursor-pointer rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                on ? "border-[#241812] bg-[#241812] text-white" : "border-[#E0D6CA] bg-white text-[#5F5047] hover:border-[#241812]"
              }`}
            >
              {optionLabel}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** A value to copy, such as the address a webhook listens on. */
export function CopyField({ label, help, value }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch { /* the text can still be selected by hand */ }
  }
  return (
    <FieldShell label={label} help={help}>
      {(id) => (
        <div className="flex gap-1.5">
          <input id={id} readOnly value={value} onFocus={(event) => event.target.select()} className={`${box} min-w-0 font-mono text-xs sm:text-xs`} />
          <button
            type="button"
            onClick={copy}
            aria-label={copied ? "Copied" : `Copy ${label.toLowerCase()}`}
            className="flex w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#E0D6CA] bg-white text-[#5F5047] hover:border-[#241812] hover:text-[#241812]"
          >
            {copied ? <CheckIcon className="h-4 w-4 text-[#1F7A69]" /> : <ClipboardDocumentIcon className="h-4 w-4" />}
          </button>
        </div>
      )}
    </FieldShell>
  )
}

export function Note({ tone = "info", children }) {
  const colours = tone === "warn"
    ? "border-[#EEDDB8] bg-[#FDF7EA] text-[#6F4A0B]"
    : "border-[#EFE8DF] bg-[#FCFAF7] text-[#5F5047]"
  return <div className={`rounded-lg border px-3 py-2.5 text-xs leading-relaxed ${colours}`}>{children}</div>
}
