"use client"

/**
 * The frame shared by the signed-in pages: side navigation (bottom bar on phones), the
 * scrolling area, the sign-in check and the pop-up messages.
 */

import { createContext, useCallback, useContext, useEffect, useState, useSyncExternalStore } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import {
  BoltIcon,
  CheckCircleIcon,
  Cog6ToothIcon,
  DocumentDuplicateIcon,
  ExclamationCircleIcon,
  InformationCircleIcon,
  PlayCircleIcon,
  RectangleStackIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline"
import { useAuthStore } from "../../stores/authStore"
import TopNav from "../TopNav"
import MobileBottomNav from "../MobileBottomNav"

const MOBILE_NAV_ITEMS = [
  { href: "/", label: "Flow", icon: BoltIcon },
  { href: "/workflows", label: "Workflows", icon: RectangleStackIcon },
  { href: "/templates", label: "Templates", icon: DocumentDuplicateIcon },
  { href: "/runs", label: "Runs", icon: PlayCircleIcon },
  { href: "/settings", label: "Settings", icon: Cog6ToothIcon },
]

const PHONE = "(max-width: 900px)"
const onPhoneChange = (callback) => {
  const query = window.matchMedia(PHONE)
  query.addEventListener("change", callback)
  return () => query.removeEventListener("change", callback)
}
const never = () => () => {}

const NotifyContext = createContext(() => {})

/**
 * `notify(text)`, `notify(text, "error")` or `notify(text, "info")`. A third argument can add
 * `{ detail, action: { label, href } }`; such messages stay up longer.
 */
export const useNotify = () => useContext(NotifyContext)

/** Its children only render once signed in, so they can fetch straight away. */
export default function AppShell({ children }) {
  const router = useRouter()
  const pathname = usePathname()
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const user = useAuthStore((state) => state.user)
  const loading = useAuthStore((state) => state.loading)
  const checkAuth = useAuthStore((state) => state.checkAuth)
  const isMobile = useSyncExternalStore(onPhoneChange, () => window.matchMedia(PHONE).matches, () => false)
  // False while the server's markup is being taken over: it knows nothing of the saved sign-in
  const inBrowser = useSyncExternalStore(never, () => true, () => false)
  const [toast, setToast] = useState(null)

  useEffect(() => { checkAuth() }, [checkAuth])
  useEffect(() => {
    if (!loading && isAuthenticated === false) router.push("/homepage")
  }, [loading, isAuthenticated, router])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), toast.action ? 9000 : toast.type === "error" ? 6000 : 3000)
    return () => clearTimeout(timer)
  }, [toast])

  const notify = useCallback((text, type = "success", extra = {}) => setToast({ text, type, ...extra, at: Date.now() }), [])

  // Not tied to the store's `loading` flag: saving sets it, and must not unmount the page
  if (!inBrowser || !isAuthenticated || !user) return <div className="min-h-[100dvh] bg-[#F6F1EA]" />

  return (
    <NotifyContext.Provider value={notify}>
      <div className="flex h-[100dvh] overflow-hidden bg-[#F6F1EA] text-[#241812]">
        {!isMobile && <TopNav />}

        <main className="min-w-0 flex-1 overflow-y-auto">
          {children}
          {isMobile && (
            <MobileBottomNav items={MOBILE_NAV_ITEMS} pathname={pathname} onNavigate={(href) => router.push(href)} />
          )}
        </main>

        {toast && (
          <div
            key={toast.at}
            role={toast.type === "error" ? "alert" : "status"}
            className="settings-enter fixed inset-x-3 top-3 z-[130] flex items-start gap-2.5 rounded-xl border border-[#E5DCD0] bg-white py-3 pl-4 pr-2 text-[13px] shadow-[0_18px_40px_-18px_rgba(36,24,18,0.45)] sm:left-auto sm:right-5 sm:top-5 sm:w-[380px]"
          >
            {toast.type === "error"
              ? <ExclamationCircleIcon aria-hidden="true" className="h-5 w-5 shrink-0 text-[#C2441F]" />
              : toast.type === "info"
                ? <InformationCircleIcon aria-hidden="true" className="h-5 w-5 shrink-0 text-[#EB5E3D]" />
                : <CheckCircleIcon aria-hidden="true" className="h-5 w-5 shrink-0 text-[#2EA38D]" />}
            <div className="min-w-0 flex-1 pt-px">
              <p className="break-words font-semibold">{toast.text}</p>
              {toast.detail && <p className="mt-0.5 break-words text-xs leading-relaxed text-[#736357]">{toast.detail}</p>}
              {toast.action && (
                <Link href={toast.action.href} onClick={() => setToast(null)} className="mt-1.5 inline-block text-xs font-semibold text-[#C2441F] underline-offset-4 hover:underline">
                  {toast.action.label}
                </Link>
              )}
            </div>
            <button type="button" onClick={() => setToast(null)} aria-label="Dismiss" className="shrink-0 cursor-pointer rounded-md p-1 text-[#8A7C72] hover:bg-[#F6F1EA] hover:text-[#241812]">
              <XMarkIcon className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </NotifyContext.Provider>
  )
}

export const PAGE_WIDTH = "mx-auto w-full max-w-[1160px] px-3.5 sm:px-6 min-[901px]:px-10"

export function PageBody({ children }) {
  return (
    <div className={`${PAGE_WIDTH} settings-enter pb-28 pt-5 min-[901px]:pb-16 min-[901px]:pt-8`}>
      {children}
    </div>
  )
}

export function PageHeader({ title, description, children }) {
  return (
    <header className="mb-4 flex flex-wrap items-end justify-between gap-3 min-[901px]:mb-5">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight min-[901px]:text-3xl">{title}</h1>
        <p className="mt-1 text-sm text-[#736357]">{description}</p>
      </div>
      {children}
    </header>
  )
}
