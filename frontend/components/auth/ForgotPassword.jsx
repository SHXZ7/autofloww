"use client"
import { useState } from "react"
import { ErrorBanner, Field, FormHeader, SubmitButton, primaryButton, textLink } from "./fields"

export default function ForgotPassword({ onBack }) {
  const [email, setEmail] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState(false)

  const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'https://autoflow-f6hga9djg0a5b4fj.uaenorth-01.azurewebsites.net'


  const handleSubmit = async (e) => {
    e.preventDefault()
    setError("")
    
    if (!email) {
      setError("Email is required")
      return
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("Please enter a valid email address")
      return
    }

    setLoading(true)

    try {
      const response = await fetch(`${API_BASE_URL}/auth/forgot-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      })

      const data = await response.json()

      if (response.ok) {
        setSuccess(true)
      } else {
        setError(data.detail || data.error || "Failed to send reset email")
      }
    } catch {
      setError("Network error - please check if the backend is running")
    } finally {
      setLoading(false)
    }
  }

  if (success) {
    return (
      <div>
        <FormHeader title="Check your email" />
        <p className="-mt-2 text-sm leading-relaxed text-[#736357] sm:-mt-4">
          We&rsquo;ve sent a password reset link to <span className="font-semibold text-[#241812] [overflow-wrap:anywhere]">{email}</span>.
          The link is valid for 1 hour. If you can&rsquo;t find it, check your spam folder.
        </p>
        <button type="button" onClick={onBack} className={`mt-6 ${primaryButton}`}>
          Back to log in
        </button>
        <button
          type="button"
          onClick={() => {
            setSuccess(false)
            setEmail("")
          }}
          className={`mt-2 text-sm sm:mt-4 ${textLink}`}
        >
          Send another reset email
        </button>
      </div>
    )
  }

  return (
    <div>
      <FormHeader title="Reset your password" text="Enter your email address and we&rsquo;ll send you a reset link." />
      <ErrorBanner>{error}</ErrorBanner>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <Field
          label="Email address"
          type="email"
          name="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="name@company.com"
          required
        />
        <SubmitButton loading={loading} loadingText="Sending link…">Send reset link</SubmitButton>
      </form>

      <button type="button" onClick={onBack} className={`mt-2 text-sm sm:mt-6 ${textLink}`}>
        Back to log in
      </button>
    </div>
  )
}
