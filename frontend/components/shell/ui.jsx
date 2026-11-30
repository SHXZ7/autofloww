"use client"

/** Pieces shared by the settings sections: panels, buttons, pills, switches. */

import { useId } from "react"

const button =
  "inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border text-[13px] font-semibold transition-colors disabled:cursor-not-allowed"

export const primary = `${button} border-[#EB5E3D] bg-[#EB5E3D] px-4 py-2 text-white enabled:hover:border-[#D94F2F] enabled:hover:bg-[#D94F2F] disabled:border-[#E5DCD0] disabled:bg-[#EDE6DC] disabled:text-[#8A7C72]`
export const secondary = `${button} border-[#E0D6CA] bg-white px-4 py-2 text-[#241812] enabled:hover:border-[#241812] disabled:opacity-50`

export const surface = "rounded-2xl border border-[#E5DCD0] bg-white shadow-[0_18px_40px_-30px_rgba(36,24,18,0.45)]"

export function Spinner({ className = "h-4 w-4" }) {
  return <span aria-hidden="true" className={`animate-spin rounded-full border-2 border-current border-t-transparent ${className}`} />
}

/**
 * One settings topic: its name and explanation on the left, the controls in a card on the
 * right. With `onSubmit` the card is a form, so Enter saves it.
 */
export function Panel({ title, description, footer, onSubmit, children }) {
  const Body = onSubmit ? "form" : "div"
  const id = useId()
  return (
    <section
      aria-labelledby={id}
      className="grid gap-3.5 border-b border-[#E5DCD0] py-7 first:pt-0 last:border-b-0 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-10"
    >
      <header>
        <h2 id={id} className="text-base font-bold tracking-tight text-[#241812]">{title}</h2>
        {description && <p className="mt-1.5 text-[13px] leading-relaxed text-[#736357]">{description}</p>}
      </header>
      <Body
        noValidate={onSubmit ? true : undefined}
        onSubmit={onSubmit ? (event) => { event.preventDefault(); onSubmit() } : undefined}
        className={`min-w-0 self-start overflow-hidden ${surface}`}
      >
        <div className="p-4 sm:p-6">{children}</div>
        {footer && (
          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EFE8DF] bg-[#FCFAF7] px-4 py-3 sm:px-6">
            {footer}
          </footer>
        )}
      </Body>
    </section>
  )
}

/** The footer of an editable card: what state it is in, then undo and save. */
export function SaveActions({ dirty, saving, onReset, label = "Save changes" }) {
  return (
    <>
      <p className="flex items-center gap-2 text-xs font-medium text-[#736357]">
        <span aria-hidden="true" className={`h-2 w-2 rounded-full ${dirty ? "bg-[#DDA449]" : "bg-[#2EA38D]"}`} />
        {dirty ? "You have unsaved changes" : "Everything is saved"}
      </p>
      <div className="flex gap-2">
        {dirty && (
          <button type="button" onClick={onReset} disabled={saving} className={secondary}>
            Discard
          </button>
        )}
        <button type="submit" disabled={!dirty || saving} className={primary}>
          {saving && <Spinner />}
          {saving ? "Saving…" : label}
        </button>
      </div>
    </>
  )
}

const TONES = {
  good: "bg-[#E4F4EF] text-[#1F7A69]",
  warn: "bg-[#FBF0DA] text-[#8A5A0B]",
  muted: "bg-[#F6F1EA] text-[#736357]",
}

const DOTS = { good: "bg-[#2EA38D]", warn: "bg-[#DDA449]", muted: "bg-[#B9ABA0]" }

export function Pill({ tone = "muted", children }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold ${TONES[tone]}`}>
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${DOTS[tone]}`} />
      {children}
    </span>
  )
}

/** A small tinted square holding an icon. */
export function IconTile({ icon: Icon, className = "bg-[#F6F1EA] text-[#EB5E3D]" }) {
  return (
    <span aria-hidden="true" className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${className}`}>
      <Icon className="h-5 w-5" />
    </span>
  )
}

export function Notice({ children }) {
  return (
    <div className="rounded-xl border border-[#EEDDB8] bg-[#FDF7EA] px-3.5 py-2.5 text-[13px] leading-relaxed text-[#6F4A0B]">
      {children}
    </div>
  )
}

export function Switch({ icon, label, description, checked, onChange }) {
  const id = useId()
  return (
    <div className="flex items-center gap-3.5 py-4 first:pt-0 last:pb-0">
      {icon && <IconTile icon={icon} />}
      <div className="min-w-0 flex-1">
        <p id={`${id}-label`} className="text-sm font-semibold text-[#241812]">{label}</p>
        <p id={`${id}-text`} className="mt-0.5 text-[13px] text-[#736357]">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-text`}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors ${checked ? "bg-[#EB5E3D]" : "bg-[#DDD2C5]"}`}
      >
        <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${checked ? "translate-x-5" : ""}`} />
      </button>
    </div>
  )
}
