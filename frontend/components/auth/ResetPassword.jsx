"use client"
import { useState, useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import AuthShell from "./AuthShell"
import { ErrorBanner, FieldNote, FormHeader, PasswordField, SubmitButton, primaryButton } from "./fields"

export default function ResetPassword() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const token = searchParams.get('token')
  const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'https://autoflow-f6hga9djg0a5b4fj.uaenorth-01.azurewebsites.net'


  
  const [formData, setFormData] = useState({
    password: "",
    confirmPassword: ""
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState(false)
  const [tokenValid, setTokenValid] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    async function validateToken() {
      if (!token) {
        setError("Invalid or missing reset token")
        setTokenValid(false)
        return
      }
      try {
        const response = await fetch(`${API_BASE_URL}/auth/validate-reset-token/${encodeURIComponent(token)}`, {
          signal: controller.signal,
        })
        const data = await response.json()
        if (controller.signal.aborted) return
        setTokenValid(response.ok)
        setError(response.ok ? "" : data.detail || "Invalid or expired reset token")
      } catch {
        if (controller.signal.aborted) return
        setTokenValid(false)
        setError("Failed to validate reset token")
      }
    }
    validateToken()
    return () => controller.abort()
  }, [token, API_BASE_URL])

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError("")

    // Validation
    if (!formData.password) {
      setError("Password is required")
      return
    }

    if (formData.password.length < 6) {
      setError("Password must be at least 6 characters long")
      return
    }

    if (formData.password !== formData.confirmPassword) {
      setError("Passwords do not match")
      return
    }

    setLoading(true)

    try {
      const response = await fetch(`${API_BASE_URL}/auth/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          new_password: formData.password
        }),
      })

      const data = await response.json()

      if (response.ok) {
        setSuccess(true)
        // Redirect to login after 3 seconds
        setTimeout(() => {
          router.push('/auth/login')
        }, 3000)
      } else {
        setError(data.detail || data.error || "Failed to reset password")
      }
    } catch {
      setError("Network error - please try again")
    } finally {
      setLoading(false)
    }
  }

  const handleChange = (field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }))
    setError("") // Clear error when user types
  }

  const backToSignIn = (label) => (
    <button type="button" onClick={() => router.push('/auth/login')} className={primaryButton}>
      {label}
    </button>
  )

  const mismatch = formData.confirmPassword !== "" && formData.password !== formData.confirmPassword
  let content

  // Loading state while validating token
  if (tokenValid === null) {
    content = <p className="text-sm text-[#736357]" role="status">Checking your reset link…</p>
  } else if (tokenValid === false && !success) {
    content = (
      <div>
        <FormHeader title="This reset link isn&rsquo;t valid" text={error} />
        {backToSignIn("Back to log in")}
      </div>
    )
  } else if (success) {
    content = (
      <div>
        <FormHeader title="Password updated" text="You will be taken to the log in page shortly." />
        {backToSignIn("Continue to log in")}
      </div>
    )
  } else {
    content = (
      <div>
        <FormHeader title="Set a new password" />
        <ErrorBanner>{error}</ErrorBanner>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          <PasswordField
            label="New password"
            name="password"
            autoComplete="new-password"
            value={formData.password}
            onChange={(e) => handleChange("password", e.target.value)}
            required
            hint={<FieldNote>Use at least 6 characters.</FieldNote>}
          />
          <PasswordField
            label="Confirm new password"
            name="confirmPassword"
            autoComplete="new-password"
            value={formData.confirmPassword}
            onChange={(e) => handleChange("confirmPassword", e.target.value)}
            required
            invalid={mismatch}
            hint={mismatch && <FieldNote error>Passwords do not match yet.</FieldNote>}
          />
          <SubmitButton loading={loading} loadingText="Updating password…">Update password</SubmitButton>
        </form>
      </div>
    )
  }

  return <AuthShell>{content}</AuthShell>
}
