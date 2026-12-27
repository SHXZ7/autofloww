"use client"

import { useEffect, useRef, useState } from "react"
import { ArrowRight, Check, MessageSquareText, Workflow } from "lucide-react"
import { DEFAULT_FORM_FIELDS, normalizeFormFields } from "../../lib/leadFormFields"

const api = process.env.NEXT_PUBLIC_API_URL || "https://autoflow-f6hga9djg0a5b4fj.uaenorth-01.azurewebsites.net"
const input = "mt-1.5 w-full rounded-xl border border-[#DFD6CB] bg-white px-3 py-2.5 text-base font-normal text-[#30211B] outline-none focus:border-[#CF4C27] focus:ring-2 focus:ring-[#FDE4DA] sm:text-sm"

export default function LeadForm() {
  const [state, setState] = useState("checking")
  const [preview, setPreview] = useState(false)
  const [formFields, setFormFields] = useState(DEFAULT_FORM_FIELDS)
  const [error, setError] = useState("")
  const endpoint = useRef("")
  const sending = useRef(false)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const id = params.get("f")
    const controller = new AbortController()
    async function check() {
      setPreview(params.get("preview") === "1")
      if (!/^[a-f0-9]{32}$/.test(id)) return setState("closed")
      endpoint.current = api + "/lead-forms/" + id
      try {
        const response = await fetch(endpoint.current, { signal: controller.signal, cache: "no-store", credentials: "omit" })
        if (response.status === 404) return setState("closed")
        const form = await response.json()
        if (!response.ok || !form.open) throw new Error()
        setFormFields(normalizeFormFields(form.fields))
        setState("open")
      } catch {
        if (!controller.signal.aborted) setState("offline")
      }
    }
    check()
    return () => controller.abort()
  }, [])

  async function submit(event) {
    event.preventDefault()
    if (preview || sending.current || state !== "open") return
    const data = Object.fromEntries(new FormData(event.currentTarget))
    if (data.phone && (!/^\+?[\d ()-]+$/.test(data.phone.trim()) || !/^\d{7,15}$/.test(data.phone.replace(/\D/g, "")))) {
      return setError("Check your phone number or leave it blank.")
    }
    sending.current = true
    setState("sending")
    setError("")
    try {
      const response = await fetch(endpoint.current, {
        method: "POST", credentials: "omit", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
      })
      if (response.status === 404) return setState("closed")
      if (response.ok && (await response.json()).received) return setState("done")
      setError(response.status === 429 ? "Please wait a minute and try again." :
        response.status === 422 ? "Check your email and fill in all required fields." : "Unable to submit. Please try again later.")
    } catch {
      setError("We couldn’t confirm receipt. Check your connection.")
    }
    sending.current = false
    setState("open")
  }

  return <main className="min-h-dvh overflow-auto bg-[#F6F1EA] px-4 py-6 text-[#30211B] sm:py-12"
    style={{ backgroundImage: "radial-gradient(#E5DCD0 1px, transparent 1px)", backgroundSize: "22px 22px" }}>
    <section className="mx-auto max-w-xl overflow-hidden rounded-[24px] border border-[#E5DCD0] bg-white shadow-[0_16px_50px_#40271512]">
      <header className="bg-gradient-to-br from-[#281D19] to-[#503327] p-6 text-white sm:px-8">
        <div className="mb-4 flex items-center gap-2 text-xs font-semibold text-[#FFD7C8]">
          <span className="grid size-9 place-items-center rounded-xl bg-[#F46B46] text-white"><MessageSquareText size={19} /></span>
          {preview ? "Preview · Submissions disabled" : "Contact form"}
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">Tell us what you need</h1>
        <p className="mt-1 text-sm text-[#EBDDD6]">Share a few details so our team can follow up.</p>
      </header>
      {["open", "sending"].includes(state) ? <form onSubmit={submit} className="grid gap-5 p-6 sm:grid-cols-2 sm:p-8">
        {formFields.map((field) => {
          const label = <>{field.label}{!field.required && <span className="text-xs font-normal text-[#79685B]"> (optional)</span>}</>
          return field.type === "textarea" ? (
            <label key={field.name} className="text-sm font-semibold sm:col-span-2">{label}
              <textarea name={field.name} maxLength={field.max_length} rows={4} required={field.required} className={input} placeholder={field.placeholder || ""} />
            </label>
          ) : (
            <label key={field.name} className="text-sm font-semibold">{label}
              <input name={field.name} type={field.type} autoComplete={field.autocomplete || "off"} maxLength={field.max_length} required={field.required} className={input} placeholder={field.placeholder || ""} />
            </label>
          )
        })}
        <div className="sm:col-span-2">
          {error && <p role="alert" className="mb-3 text-sm text-[#B42318]">{error}</p>}
          <p className="mb-4 text-xs leading-5 text-[#746459]">Your details will be shared with the team that sent you this link and may be processed by AI. Please leave out sensitive information.</p>
          <button disabled={preview || state === "sending"} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#BC401F] py-3 text-sm font-semibold text-white hover:bg-[#9B351B] disabled:opacity-60">
            {state === "sending" ? "Submitting…" : "Submit request"}<ArrowRight size={16} />
          </button>
        </div>
      </form> : <div role="status" className="p-10 text-center">
        {state === "done" ? <><Check className="mx-auto mb-3 text-emerald-700" /><h2 className="text-xl font-semibold">Thank you!</h2><p>We received your request.</p></> :
          state === "checking" ? "Opening form…" : state === "closed" ? "This form is closed or unavailable." : "Unable to load the form. Please refresh to try again."}
      </div>}
    </section>
    <div className="mt-5 flex items-center justify-center gap-1.5 text-xs font-medium text-[#726254]"><Workflow size={15} />Powered by AutoFlow</div>
  </main>
}
