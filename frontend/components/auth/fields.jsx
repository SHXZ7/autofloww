"use client"

/** Form pieces shared by the sign-in, sign-up and password forms. */

import { useId, useState } from "react"

export const primaryButton =
  "flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#EB5E3D] px-4 py-3 text-sm font-semibold text-white shadow-[0_8px_18px_-10px_rgba(217,79,47,0.8)] transition-colors hover:bg-[#D94F2F] disabled:cursor-not-allowed disabled:opacity-60"

export const textLink = "cursor-pointer font-medium text-[#C2441F] underline-offset-4 hover:underline"

export function FormHeader({ title, text }) {
  return (
    <header className="mb-6">
      <h1 className="text-[1.75rem] font-bold leading-tight tracking-[-0.025em] text-[#241812]">{title}</h1>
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
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium text-[#241812]">{label}</label>
        {action}
      </div>
      <div className="relative">
        <input
          id={id}
          aria-invalid={invalid || undefined}
          // auth-field opts out of the app-wide input style in globals.css.
          // 16px text on phones stops iOS zooming in when the field is focused.
          className={`auth-field w-full rounded-xl border bg-[#FCFAF7] px-3.5 py-2.5 text-base text-[#241812] outline-none transition-all placeholder:text-[#A89C94] focus:bg-white focus:ring-4 sm:text-sm ${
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
          className="absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer rounded-md px-2 py-1 text-xs font-medium text-[#736357] hover:bg-[#F6F1EA] hover:text-[#241812]"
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
    <p className="mt-6 text-sm text-[#736357]">
      {question}{" "}
      <button type="button" onClick={onClick} className={textLink}>
        {action}
      </button>
    </p>
  )
}
