"use client"

/** Form pieces shared by the sign-in, sign-up and password forms. */

import { useId, useState } from "react"

export const primaryButton =
  "flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#EB5E3D] px-4 py-3 text-sm font-semibold text-white shadow-[0_8px_18px_-10px_rgba(217,79,47,0.8)] transition-colors hover:bg-[#D94F2F] disabled:cursor-not-allowed disabled:opacity-60 lg:min-h-0"

export const textLink = "inline-flex min-h-11 cursor-pointer items-center font-medium text-[#C2441F] underline-offset-4 hover:underline lg:min-h-0"

export function FormHeader({ title, text }) {
  return (
    <header className="mb-4 sm:mb-6">
      <h1 className="text-2xl font-bold leading-tight tracking-[-0.025em] text-[#241812] sm:text-[1.75rem]">{title}</h1>
      {text && <p className="mt-2 text-sm leading-relaxed text-[#736357]">{text}</p>}
    </header>
  )
}

export function ErrorBanner({ children }) {
  if (!children) return null
  return (
    <p role="alert" className="mb-4 rounded-lg border border-[#F0C4BC] bg-[#FDF1EF] px-3.5 py-2.5 text-sm text-[#9F2A16]">
      {children}
    </p>
  )
}

/** A labelled input. `action` sits opposite the label and `trailing` inside the box. */
export function Field({ label, action, trailing, hint, invalid, ...input }) {
  const id = useId()
  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-3 lg:items-baseline">
        <label htmlFor={id} className="text-sm font-medium text-[#241812]">{label}</label>
        {action}
      </div>
      <div className="relative">
        <input
          id={id}
          aria-invalid={invalid || undefined}
          // auth-field opts out of the app-wide input style in globals.css.
          // 16px text on phones stops iOS zooming in when the field is focused.
          className={`auth-field min-h-12 w-full rounded-xl border bg-[#FCFAF7] px-3.5 py-2.5 text-base text-[#241812] outline-none transition-all placeholder:text-[#A89C94] focus:bg-white focus:ring-4 lg:min-h-0 lg:text-sm ${
            trailing ? "pr-16" : ""
          } ${
            invalid
              ? "border-[#C2441F] focus:border-[#C2441F] focus:ring-[#C2441F]/15"
              : "border-[#E0D6CA] focus:border-[#EB5E3D] focus:ring-[#EB5E3D]/15"
          }`}
          {...input}
        />
        {trailing}
      </div>
      {hint}
    </div>
  )
}

export function PasswordField(props) {
  const [visible, setVisible] = useState(false)
  return (
    <Field
      {...props}
      type={visible ? "text" : "password"}
      trailing={
        <button
          type="button"
          onClick={() => setVisible(!visible)}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          className="absolute right-1.5 top-1/2 inline-flex min-h-11 min-w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md px-2 py-1 text-xs font-medium text-[#736357] hover:bg-[#F6F1EA] hover:text-[#241812] lg:min-h-0 lg:min-w-0"
        >
          {visible ? "Hide" : "Show"}
        </button>
      }
    />
  )
}

export function FieldNote({ error, children }) {
  return <p className={`mt-1.5 text-xs ${error ? "text-[#C2441F]" : "text-[#8A7C72]"}`}>{children}</p>
}

export function SubmitButton({ loading, loadingText, children }) {
  return (
    <button type="submit" disabled={loading} className={`mt-1 ${primaryButton}`}>
      {loading && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />}
      {loading ? loadingText : children}
    </button>
  )
}

export function SwitchPrompt({ question, action, onClick }) {
  return (
    <p className="mt-2 text-sm text-[#736357] sm:mt-6">
      {question}{" "}
      <button type="button" onClick={onClick} className={textLink}>
        {action}
      </button>
    </p>
  )
}
