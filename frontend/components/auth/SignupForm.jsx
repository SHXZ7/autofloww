"use client"
import { useState } from "react"
import { useAuthStore } from "../../stores/authStore"
import { useRouter } from 'next/navigation'
import { ErrorBanner, Field, FormHeader, PasswordField, FieldNote, SubmitButton, SwitchPrompt } from "./fields"

export default function SignupForm({ onSwitchToLogin }) {
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
  })
  const [formError, setFormError] = useState("")
  const { signup, loading, error, clearError } = useAuthStore()
  const router = useRouter()

  const handleSubmit = async (e) => {
    e.preventDefault()
    clearError()
    setFormError("")
    if (!formData.name || !formData.email || !formData.password) {
      setFormError("Please fill in all fields")
      return
    }
    if (formData.password.length < 6) {
      setFormError("Password must be at least 6 characters")
      return
    }
    if (formData.password !== formData.confirmPassword) {
      setFormError("Passwords do not match")
      return
    }
    const result = await signup(formData.name, formData.email, formData.password)
    if (result.success) {
      router.push("/")
    } else {
      setFormError(result.error || "Signup failed. Please try again.")
    }
  }

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value })
  }

  const passwordsMatch = formData.confirmPassword ? formData.password === formData.confirmPassword : true

  return (
    <div>
      <FormHeader title="Create your account" />
      <ErrorBanner>{error || formError}</ErrorBanner>

      <form onSubmit={handleSubmit} className="flex flex-col gap-3.5" noValidate>
        <Field
          label="Full name"
          type="text"
          name="name"
          autoComplete="name"
          value={formData.name}
          onChange={handleChange}
          placeholder="Jane Doe"
          required
        />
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
          autoComplete="new-password"
          value={formData.password}
          onChange={handleChange}
          required
          hint={<FieldNote>Use at least 6 characters.</FieldNote>}
        />
        <PasswordField
          label="Confirm password"
          name="confirmPassword"
          autoComplete="new-password"
          value={formData.confirmPassword}
          onChange={handleChange}
          required
          invalid={!passwordsMatch}
          hint={!passwordsMatch && <FieldNote error>Passwords do not match yet.</FieldNote>}
        />
        <SubmitButton loading={loading} loadingText="Creating account…">Create account</SubmitButton>
      </form>

      <SwitchPrompt question="Already have an account?" action="Log in" onClick={onSwitchToLogin} />
    </div>
  )
}
