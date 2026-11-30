"use client"
import { useState } from "react"
import { useAuthStore } from "../../stores/authStore"
import { useRouter } from 'next/navigation'
import ForgotPassword from "./ForgotPassword"
import { ErrorBanner, Field, FormHeader, PasswordField, SubmitButton, SwitchPrompt, textLink } from "./fields"

export default function LoginForm({ onSwitchToSignup }) {
  const [currentView, setCurrentView] = useState("login")
  const [formData, setFormData] = useState({ email: "", password: "" })
  const [loginError, setLoginError] = useState("")

  const { login, loading, error, clearError } = useAuthStore()
  const router = useRouter()

  const handleSubmit = async (e) => {
    e.preventDefault()
    clearError()
    setLoginError("")
    if (!formData.email || !formData.password) return
    try {
      const result = await login(formData.email, formData.password)
      if (result.success) {
        router.push('/')
      } else {
        setLoginError(result.error || "Invalid email or password")
      }
    } catch {
      setLoginError("An unexpected error occurred. Please try again.")
    }
  }

  const handleChange = (e) => setFormData({ ...formData, [e.target.name]: e.target.value })

  const handleBackToLogin = () => {
    setCurrentView("login")
    setLoginError("")
    clearError()
  }

  if (currentView === "forgot-password") {
    return <ForgotPassword onBack={handleBackToLogin} />
  }

  return (
    <div>
      <FormHeader title="Log in to AutoFlow" />
      <ErrorBanner>{error || loginError}</ErrorBanner>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <Field
          label="Email address"
          type="email"
          name="email"
          autoComplete="email"
          value={formData.email}
          onChange={handleChange}
          placeholder="name@company.com"
          required
        />
        <PasswordField
          label="Password"
          name="password"
          autoComplete="current-password"
          value={formData.password}
          onChange={handleChange}
                    required
          action={
            <button
              type="button"
              onClick={() => setCurrentView("forgot-password")}
              className={`text-sm ${textLink}`}
            >
              Forgot password?
            </button>
          }
        />
        <SubmitButton loading={loading} loadingText="Logging in…">Log in</SubmitButton>
      </form>

      <SwitchPrompt question="New to AutoFlow?" action="Create an account" onClick={onSwitchToSignup} />
    </div>
  )
}
