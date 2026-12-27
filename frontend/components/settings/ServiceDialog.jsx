"use client"

/** The side panel (a bottom sheet on phones) where one service's keys are entered. */

import { useLayoutEffect, useRef, useState } from "react"
import { ArrowTopRightOnSquareIcon, LockClosedIcon, XMarkIcon } from "@heroicons/react/24/outline"
import { ErrorBanner, FieldNote, PasswordField } from "../auth/fields"
import ServiceMark from "./ServiceMark"
import { Spinner, primary, secondary } from "../shell/ui"

export default function ServiceDialog({ service, isSaved, onSave, onClose }) {
  const dialog = useRef(null)
  const [values, setValues] = useState({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [checking, setChecking] = useState(false)
  const [connected, setConnected] = useState(false)
  const testConnection = async () => {
    setChecking(true)
    setConnected(false)
    setError("")
    try {
      const base = process.env.NEXT_PUBLIC_API_URL || "https://autoflow-f6hga9djg0a5b4fj.uaenorth-01.azurewebsites.net"
      const response = await fetch(base + "/api/user/cloudflare/test", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + localStorage.getItem("token") },
        body: JSON.stringify(Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value.trim()]))),
        signal: AbortSignal.timeout(20000),
      })
      const result = await response.json()
      if (response.ok && result.connected) setConnected(true)
      else setError(typeof result.detail === "string" ? result.detail : "Could not verify Cloudflare access.")
    } catch {
      setError("Connection check failed. Please try again.")
    } finally {
      setChecking(false)
    }
  }
  const typed = Object.values(values).some((value) => value.trim())

  // A modal <dialog> traps focus and gives it back to the card when it closes. It has to be
  // closed while still on the page for that to happen, hence a layout effect.
  useLayoutEffect(() => {
    const element = dialog.current
    if (!element.open) element.showModal()
    element.querySelector("input")?.focus()
    return () => element.close()
  }, [])

  const submit = async (event) => {
    event.preventDefault()
    if (!typed || saving) return
    setSaving(true)
    setError("")
    const result = await onSave(values)
    if (!result.success) {
      setSaving(false)
      setError(result.error || "Could not save. Please try again.")
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="service-dialog-title"
      onCancel={(event) => { event.preventDefault(); onClose() }}
      onClick={(event) => { if (event.target === dialog.current) onClose() }}
      className="settings-drawer fixed bottom-0 left-0 right-0 top-auto m-0 max-h-[90dvh] w-full max-w-none rounded-t-2xl border-0 bg-white p-0 text-[#241812] shadow-[0_0_60px_-20px_rgba(36,24,18,0.5)] backdrop:bg-[#241812]/45 sm:left-auto sm:top-0 sm:h-[100dvh] sm:max-h-[100dvh] sm:w-[440px] sm:rounded-none sm:rounded-l-2xl"
    >
      <form onSubmit={submit} className="flex max-h-[90dvh] flex-col sm:h-full sm:max-h-full">
        <header className="flex items-start gap-3.5 border-b border-[#EFE8DF] p-5">
          <ServiceMark service={service} />
          <div className="min-w-0 flex-1">
            <h2 id="service-dialog-title" className="text-lg font-bold tracking-tight">{service.name}</h2>
            <p className="mt-0.5 text-[13px] leading-relaxed text-[#736357]">
              {service.unused ? "Workflows do not use this key yet. You can still save it for later." : service.about}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="cursor-pointer rounded-lg p-1.5 text-[#8A7C72] hover:bg-[#F6F1EA] hover:text-[#241812]">
            <XMarkIcon className="h-5 w-5" />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          <ErrorBanner>{error}</ErrorBanner>
          {service.fields.map((field) => (
            <PasswordField
              key={field.key}
              label={field.label}
              value={values[field.key] || ""}
              onChange={(event) => {
                const { value } = event.target
                setConnected(false)
                setError("")
                setValues((previous) => ({ ...previous, [field.key]: value }))
              }}
              placeholder={isSaved(field.key) ? "Saved. Type to replace it." : field.placeholder}
              // Stops the browser filling the sign-in password into a key field
              disabled={checking}
              autoComplete="new-password"
              spellCheck={false}
              hint={field.help && <FieldNote>{field.help}</FieldNote>}
            />
          ))}

          {service.id === "cloudflare" && (
            <div className="space-y-2 text-sm">
              <button type="button" className={secondary} disabled={checking || saving} onClick={testConnection}>
                {checking ? "Checking…" : "Test connection"}
              </button>
              <p role="status" className={connected ? "text-[#1F7A69]" : "text-[#736357]"}>
                {connected ? "Workers AI model list accessible." : "Leave both fields blank to test the saved or server connection."}
              </p>
            </div>
          )}
          {service.link && (
            <a
              href={service.link[1]}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#C2441F] underline-offset-4 hover:underline"
            >
              {service.link[0]}
              <ArrowTopRightOnSquareIcon aria-hidden="true" className="h-3.5 w-3.5" />
            </a>
          )}

          <p className="flex items-start gap-2 rounded-xl bg-[#F6F1EA] px-3.5 py-3 text-xs leading-relaxed text-[#5F5047]">
            <LockClosedIcon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            Keys are encrypted before they are stored. Give each one only the permissions it needs.
          </p>
        </div>

        <footer className="flex justify-end gap-2 border-t border-[#EFE8DF] bg-[#FCFAF7] p-4">
          <button type="button" onClick={onClose} className={secondary}>Cancel</button>
          <button type="submit" disabled={!typed || saving || checking} className={primary}>
            {saving && <Spinner />}
            {saving ? "Saving…" : "Save"}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
