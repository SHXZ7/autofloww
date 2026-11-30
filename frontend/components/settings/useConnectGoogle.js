"use client"

/** Starts Google's sign-in. On success the browser leaves for Google's page. */

import { useState } from "react"

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "https://autoflow-f6hga9djg0a5b4fj.uaenorth-01.azurewebsites.net"

export function useConnectGoogle(notify) {
  const [connecting, setConnecting] = useState(false)

  const connect = async () => {
    setConnecting(true)
    try {
      const token = localStorage.getItem("token")
      if (!token) throw new Error("Please sign in again to connect Google")
      const response = await fetch(`${API_BASE_URL}/api/google/oauth/start`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      })
      const data = await response.json()
      if (!response.ok || !data?.auth_url) throw new Error(data?.detail || "Could not start the Google sign-in")
      window.location.assign(data.auth_url)
    } catch (error) {
      notify(error?.message || "Could not connect Google", "error")
      setConnecting(false)
    }
  }

  return { connect, connecting }
}
