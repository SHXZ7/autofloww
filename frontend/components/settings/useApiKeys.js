"use client"

/**
 * The user's saved keys, shared by the settings banner and the API keys section.
 * The server never returns a key, only whether each one is saved.
 */

import { useCallback, useEffect, useState } from "react"
import { useAuthStore } from "../../stores/authStore"
import { ALL_KEYS, SERVICES } from "./services"

// What the server sends, and expects back, in place of a saved key
const SAVED = { key: "•".repeat(20), isActive: true }
const EMPTY = { key: "", isActive: false }

export function useApiKeys() {
  const getApiKeys = useAuthStore((state) => state.getApiKeys)
  const updateApiKeys = useAuthStore((state) => state.updateApiKeys)
  const [cloudflareDefault, setCloudflareDefault] = useState(false)
  const [saved, setSaved] = useState({})
  const [status, setStatus] = useState("loading") // "loading" | "ready" | "error"
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    getApiKeys().then((result) => {
      if (!current) return
      if (result.success && result.apiKeys) {
        setCloudflareDefault(Boolean(result.imageProviders?.cloudflare && !result.apiKeys.cloudflare_api_token?.isActive))
        setSaved(result.apiKeys)
        setStatus("ready")
      } else {
        setStatus("error")
      }
    })
    return () => { current = false }
  }, [getApiKeys, attempt])

  const retry = () => {
    setStatus("loading")
    setAttempt((n) => n + 1)
  }

  const isSaved = useCallback((key) => Boolean(saved[key]?.isActive), [saved])

  /** Save newly typed values, keeping every other key as it is. */
  const save = async (values) => {
    const payload = { ...saved }
    const added = []
    for (const key of ALL_KEYS) {
      const typed = values[key]?.trim()
      if (typed) added.push(key)
      payload[key] = typed ? { key: typed, isActive: true } : saved[key] || EMPTY
    }
    if (added.some(key => key.startsWith("cloudflare_"))) {
      if (!payload.cloudflare_api_token.isActive || !payload.cloudflare_account_id.isActive) {
        return { success: false, error: "Enter both your Cloudflare account ID and API token." }
      }
      if (values.cloudflare_account_id?.trim() && !/^[a-f0-9]{32}$/i.test(values.cloudflare_account_id.trim())) {
        return { success: false, error: "Enter a 32-character hexadecimal account ID." }
      }
    }
    const result = await updateApiKeys(payload)
    if (result.success) {
      setSaved((previous) => ({ ...previous, ...Object.fromEntries(added.map((key) => [key, SAVED])) }))
    }
    return result
  }

  /** How many of a service's required fields are saved. */
  const progress = (service) => {
    if (service.id === "cloudflare" && cloudflareDefault && !isSaved("cloudflare_api_token")) return { saved: 2, total: 2, server: true }
    const required = service.fields.filter((field) => !field.optional)
    return { saved: required.filter((field) => isSaved(field.key)).length, total: required.length }
  }

  const usable = SERVICES.filter((service) => !service.unused)
  const connected = usable.filter((service) => {
    const { saved: done, total } = progress(service)
    return done === total
  }).length

  return {
    status,
    retry,
    save,
    isSaved,
    progress,
    connected,
    available: usable.length,
    google: isSaved("google_token_json") || isSaved("gmail_token_json"),
  }
}
