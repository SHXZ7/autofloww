"use client"

/**
 * Settings used to be a pop-up. It now has its own page, and this sends older callers
 * (ProfileBar) there. The sections live in `components/settings/`.
 */

import { useEffect } from "react"
import { useRouter } from "next/navigation"

export default function ProfileSettings({ isOpen, onClose, activeTab = "profile" }) {
  const router = useRouter()

  useEffect(() => {
    if (!isOpen) return
    onClose?.()
    router.push(`/settings?tab=${activeTab === "billing" ? "plan" : activeTab}`)
  }, [isOpen, activeTab, onClose, router])

  return null
}
