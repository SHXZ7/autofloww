"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { useFlowStore } from "../../stores/flowStore"

const endpoint = (process.env.NEXT_PUBLIC_API_URL || "https://autoflow-f6hga9djg0a5b4fj.uaenorth-01.azurewebsites.net") + "/api/user/model-preferences"

async function preferences(next) {
  const response = await fetch(endpoint, {
    method: next ? "PUT" : "GET",
    headers: { Authorization: "Bearer " + localStorage.getItem("token"), "Content-Type": "application/json" },
    body: next ? JSON.stringify(next) : undefined,
    cache: "no-store",
  })
  if (!response.ok) throw new Error("Model preferences unavailable")
  return response.json()
}

export default function ModelSettings({ notify, keys }) {
  const [prefs, setPrefs] = useState(null)
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    let current = true
    preferences().then(value => { if (current) setPrefs(value) })
      .catch(() => { if (current) setPrefs(false) })
    return () => { current = false }
  }, [])

  async function toggle(id) {
    setSaving(true)
    try {
      setPrefs(await preferences({ ...prefs, [id]: !prefs[id] }))
      useFlowStore.getState().fetchAvailableModels()
    } catch {
      notify("Couldn’t save model preferences. Try again.", "error")
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="max-w-2xl rounded-2xl border border-[#E5DCD0] bg-white p-5 sm:p-7">
      <h2 className="text-xl font-bold tracking-tight">AI models</h2>
      <p className="mt-2 mb-5 text-sm leading-6 text-[#736357]">
        Groq and Google Gemini appear by default when available. Choose which additional providers appear in the workflow builder and AI steps. Saved workflows keep their models.
      </p>
      {prefs === false ? <p role="alert">Couldn’t load preferences. Refresh to try again.</p> :
        [["openai", "OpenAI", "GPT"], ["anthropic", "Anthropic", "Claude"]].map(([id, name, family]) => (
          <div key={id} className="flex items-center justify-between gap-4 border-t border-[#EEE7DE] py-4">
            <div>
              <h3 className="text-sm font-semibold">{name} · {family}</h3>
              <p className="mt-1 text-xs text-[#736357]">{keys.isSaved(id) ? "API key saved" :
                <Link className="underline underline-offset-2" href="/settings?tab=api">Add an API key to load models</Link>}</p>
            </div>
            <button type="button" role="switch" aria-label={name} aria-checked={!!prefs?.[id]} disabled={!prefs || saving}
              onClick={() => toggle(id)}
              className="flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full bg-[#C4BAB2] p-0.5 aria-checked:bg-[#CA4627] disabled:opacity-60">
              <span className={`size-5 rounded-full bg-white shadow-sm motion-safe:transition-transform ${prefs?.[id] ? "translate-x-5" : ""}`} />
            </button>
          </div>
        ))}
    </section>
  )
}
