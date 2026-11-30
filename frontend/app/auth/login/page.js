"use client"
import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { useAuthStore } from "../../../stores/authStore"
import LoginForm from "../../../components/auth/LoginForm"
import AuthShell, { AuthLoading } from "../../../components/auth/AuthShell"

export default function LoginPage() {
  const router = useRouter()
  const { isAuthenticated, checkAuth, clearError } = useAuthStore()
  // Only the first sign-in check blanks the page. The store is also "loading" while the
  // form is submitting, and swapping the form out then would wipe what was typed.
  const [ready, setReady] = useState(false)

  useEffect(() => {
    clearError()
    checkAuth().finally(() => setReady(true))
  }, [checkAuth, clearError])

  useEffect(() => {
    if (ready && isAuthenticated) router.push("/")
  }, [ready, isAuthenticated, router])

  if (!ready) return <AuthLoading />
  if (isAuthenticated) return null

  return (
    <AuthShell>
      <LoginForm onSwitchToSignup={() => router.push("/auth/signup")} />
    </AuthShell>
  )
}
