"use client"
import { Suspense, useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { motion, useReducedMotion } from 'framer-motion'
import {
  MicrophoneIcon,
  CpuChipIcon,
  BellIcon,
  CreditCardIcon,
  KeyIcon,
  ShieldCheckIcon,
  UserCircleIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline'
import { useAuthStore } from '../../stores/authStore'
import AppShell, { PAGE_WIDTH, PageHeader, useNotify } from '../../components/shell/AppShell'
import ModelSettings from "../../components/settings/ModelSettings"
import ProfileSection from '../../components/settings/ProfileSection'
import SecuritySection from '../../components/settings/SecuritySection'
import ApiKeysSection from '../../components/settings/ApiKeysSection'
import NotificationsSection from '../../components/settings/NotificationsSection'
import { VoiceSettings } from '../../components/VoiceInput'
import PlanSection from '../../components/settings/PlanSection'
import SettingsBanner from '../../components/settings/SettingsBanner'
import { useApiKeys } from '../../components/settings/useApiKeys'

const TABS = [
  { id: 'profile', label: 'Profile', icon: UserCircleIcon, Section: ProfileSection },
  { id: 'security', label: 'Security', icon: ShieldCheckIcon, Section: SecuritySection },
  { id: 'api', label: 'API keys', icon: KeyIcon, Section: ApiKeysSection },
  { id: 'models', label: 'AI models', icon: CpuChipIcon, Section: ModelSettings },
  { id: 'voice', label: 'Voice', icon: MicrophoneIcon, Section: VoiceSettings },
  { id: 'notifications', label: 'Notifications', icon: BellIcon, Section: NotificationsSection },
  { id: 'plan', label: 'Plan', icon: CreditCardIcon, Section: PlanSection },
]

export default function SettingsPage() {
  return (
    <Suspense fallback={<div className="min-h-[100dvh] bg-[#F6F1EA]" />}>
      <AppShell>
        <Settings />
      </AppShell>
    </Suspense>
  )
}

function Settings() {
  const user = useAuthStore((state) => state.user)
  const router = useRouter()
  const params = useSearchParams()
  const google = params.get('google_connect')
  const notify = useNotify()
  const keys = useApiKeys()
  const reduced = useReducedMotion()
  const top = useRef(null)

  // The address decides the section, so links such as /settings?tab=api work.
  // Google sends people back here with ?google_connect=success|error.
  const requested = google ? 'api' : params.get('tab')
  const tab = TABS.some((item) => item.id === requested) ? requested : 'profile'

  const [connectNotice, setConnectNotice] = useState(() => {
    if (!google) return null
    const success = google === 'success'
    return {
      type: success ? 'success' : 'error',
      text: params.get('message') || (success ? 'Google account connected.' : 'Google connection failed.'),
    }
  })

  // Tidy the address once the message has been read from it
  useEffect(() => {
    if (google) router.replace('/settings?tab=api', { scroll: false })
  }, [google, router])

  const openTab = (id) => {
    router.replace(`/settings?tab=${id}`, { scroll: false })
    // Keep the tabs at the top if the page was scrolled past the banner
    const scroller = top.current?.closest('main')
    const above = (top.current?.offsetHeight || 0) + 16
    if (scroller && scroller.scrollTop > above) scroller.scrollTo({ top: above })
  }

  return (
    <>
      <div ref={top} className={`${PAGE_WIDTH} pt-5 min-[901px]:pt-8`}>
        <PageHeader title="Settings" description="Manage your account, connections and preferences." />

        {connectNotice && (
          <div
            role={connectNotice.type === 'error' ? 'alert' : 'status'}
            className={`mb-5 flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-[13px] font-medium ${
              connectNotice.type === 'success'
                ? 'border-[#BFE3D9] bg-[#E4F4EF] text-[#1F6A5A]'
                : 'border-[#F0C4BC] bg-[#FDF1EF] text-[#9F2A16]'
            }`}
          >
            <p className="min-w-0 flex-1 break-words">{connectNotice.text}</p>
            <button type="button" onClick={() => setConnectNotice(null)} aria-label="Dismiss message" className="cursor-pointer">
              <XMarkIcon className="h-4 w-4" />
            </button>
          </div>
        )}

        <SettingsBanner user={user} keys={keys} onOpen={openTab} />
      </div>

      {/* Stays at the top while the section scrolls under it */}
      <nav aria-label="Settings sections" className="sticky top-0 z-20 mt-4 border-b border-[#E5DCD0] bg-[#F6F1EA]/95 backdrop-blur">
        <div className="px-3.5 pb-2 sm:hidden">
          <select aria-label="Settings section" value={tab} onChange={(event) => openTab(event.target.value)}
            className="auth-field min-h-11 w-full rounded-xl border border-[#E5DCD0] bg-white px-3 text-base font-semibold text-[#241812]">
            {TABS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
        </div>
        <ul className="no-scrollbar mx-auto hidden w-full max-w-[1160px] gap-2 overflow-x-auto sm:flex sm:px-4 min-[901px]:px-8">
          {TABS.map(({ id, label, icon: Icon }) => {
            const active = id === tab
            return (
              <li key={id} className="shrink-0 grow sm:grow-0">
                <button
                  type="button"
                  onClick={() => openTab(id)}
                  aria-current={active ? 'page' : undefined}
                  className={`relative flex w-full cursor-pointer items-center justify-center gap-2 whitespace-nowrap px-2 py-3.5 text-[13px] font-semibold transition-colors ${
                    active ? 'text-[#241812]' : 'text-[#8A7C72] hover:text-[#241812]'
                  }`}
                >
                  <Icon aria-hidden="true" className={`hidden h-[18px] w-[18px] sm:block ${active ? 'text-[#EB5E3D]' : ''}`} />
                  {label}
                  {active && (
                    <motion.span
                      layoutId="settings-tab"
                      transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 500, damping: 40 }}
                      className="absolute inset-x-1 -bottom-px h-[3px] rounded-full bg-[#EB5E3D]"
                    />
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      </nav>

      {/* Sections stay mounted so that unsaved edits survive a change of tab */}
      <div className="mx-auto w-full max-w-[1160px] px-3.5 pb-6 pt-6 sm:px-6 min-[901px]:px-10 min-[901px]:pb-16 min-[901px]:pt-8">
        {TABS.map(({ id, Section }) => (
          <div key={id} hidden={id !== tab} className={id === tab ? 'settings-enter' : undefined}>
            <Section notify={notify} keys={keys} />
          </div>
        ))}
      </div>
    </>
  )
}
