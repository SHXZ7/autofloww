"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Activity, Blocks, LayoutGrid, LogOut, Settings2, Workflow, Folders } from "lucide-react"
import { useAuthStore } from "../stores/authStore"
import { LogoMark } from "./Logo"
import styles from "./WorkspaceNav.module.css"

const links = [
  { href: "/", label: "Flow", icon: Workflow },
  { href: "/workflows", label: "Workflows", icon: Folders },
  { href: "/templates", label: "Templates", icon: LayoutGrid },
  { href: "/runs", label: "Runs", icon: Activity },
  { href: "/integrations", label: "Integrations", icon: Blocks, desktopOnly: true },
  { href: "/settings", label: "Settings", icon: Settings2 },
]

export default function TopNav({ mobile }) {
  const pathname = usePathname()
  const user = useAuthStore(state => state.user)
  const logout = useAuthStore(state => state.logout)
  const items = links.filter(item => !mobile || !item.desktopOnly).map(({ href, label, icon: Icon }) => (
    <Link key={href} href={href} className={styles.item}
      aria-current={pathname === href || pathname.startsWith(href + "/") ? "page" : undefined}>
      <Icon aria-hidden size={21} strokeWidth={1.85} />
      <span>{label}</span>
    </Link>
  ))

  if (mobile) return <nav aria-label="Workspace" className={styles.dock}>{items}</nav>

  return (
    <div className={styles.rail}>
      <nav aria-label="Workspace" className={styles.panel}>
        <Link href="/homepage" className={styles.brand}>
          <LogoMark size={34} />
          <span>AutoFlow</span>
        </Link>
        {items}
        <div className={styles.account}>
          <Link href="/settings?tab=profile" className={styles.profile} aria-label="Your profile">
            <b>{user?.name?.[0]?.toUpperCase() || "U"}</b>
            <span>{user?.name || "Workspace user"}<small>{user?.email}</small></span>
          </Link>
          <button type="button" className={styles.item} onClick={logout}>
            <LogOut size={19} strokeWidth={1.85} aria-hidden />
            <span>Sign out</span>
          </button>
        </div>
      </nav>
    </div>
  )
}
