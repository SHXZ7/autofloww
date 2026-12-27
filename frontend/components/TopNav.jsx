"use client"

import Link from "next/link"
import { useState } from "react"
import { usePathname } from "next/navigation"
import { Activity, Blocks, Ellipsis, Folders, LayoutGrid, LogOut, Settings2, Workflow } from "lucide-react"
import { useAuthStore } from "../stores/authStore"
import { LogoMark } from "./Logo"
import Modal from "./shell/Modal"
import styles from "./WorkspaceNav.module.css"

const links = [
  { href: "/", label: "Flow", icon: Workflow },
  { href: "/workflows", label: "Workflows", icon: Folders },
  { href: "/templates", label: "Templates", icon: LayoutGrid },
  { href: "/runs", label: "Runs", icon: Activity },
  { href: "/integrations", label: "Integrations", icon: Blocks, inMore: true },
  { href: "/settings", label: "Settings", icon: Settings2, inMore: true },
]

export default function TopNav({ mobile }) {
  const pathname = usePathname()
  const user = useAuthStore(state => state.user)
  const logout = useAuthStore(state => state.logout)
  const [moreOpen, setMoreOpen] = useState(false)
  const isCurrent = (href) => pathname === href || pathname.startsWith(href + "/")
  const renderLink = ({ href, label, icon: Icon }, onClick) => (
    <Link key={href} href={href} className={styles.item}
      onClick={onClick} aria-current={isCurrent(href) ? "page" : undefined}>
      <Icon aria-hidden size={21} strokeWidth={1.85} />
      <span>{label}</span>
    </Link>
  )

  if (mobile) {
    const moreLinks = links.filter(item => item.inMore)
    return (
      <nav aria-label="Workspace" className={styles.dock}>
        {links.filter(item => !item.inMore).map(item => renderLink(item))}
        <button type="button" className={styles.item} aria-haspopup="dialog" aria-expanded={moreOpen}
          data-active={moreLinks.some(item => isCurrent(item.href)) || undefined} onClick={() => setMoreOpen(true)}>
          <Ellipsis aria-hidden size={21} strokeWidth={1.85} />
          <span>More</span>
        </button>
        {moreOpen && (
          <Modal title="Workspace menu" onClose={() => setMoreOpen(false)}>
            <div className={styles.more}>
              {moreLinks.map(item => renderLink(item, () => setMoreOpen(false)))}
              <button type="button" className={styles.item} onClick={logout}>
                <LogOut aria-hidden size={21} strokeWidth={1.85} />
                <span>Sign out</span>
              </button>
            </div>
          </Modal>
        )}
      </nav>
    )
  }

  return (
    <div className={styles.rail}>
      <nav aria-label="Workspace" className={styles.panel}>
        <Link href="/homepage" className={styles.brand}>
          <LogoMark size={34} />
          <span>AutoFlow</span>
        </Link>
        {links.map(item => renderLink(item))}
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
