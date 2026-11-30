"use client"

import Link from "next/link"
import Logo from "../Logo"
import { Reveal } from "./shared"

const GITHUB = "https://github.com/SHXZ7/autofloww.git"

const SOCIALS = [
  {
    href: GITHUB,
    label: "GitHub",
    path: "M12 .5C5.7.5.5 5.7.5 12c0 5.1 3.3 9.4 7.9 10.9.6.1.8-.2.8-.6v-2c-3.2.7-3.9-1.5-3.9-1.5-.5-1.4-1.3-1.7-1.3-1.7-1-.7.1-.7.1-.7 1.1.1 1.7 1.1 1.7 1.1 1 1.7 2.6 1.2 3.2.9.1-.7.4-1.2.7-1.5-2.5-.3-5.2-1.3-5.2-5.8 0-1.3.5-2.3 1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.3 11.3 0 0 1 6 0C17.3 5.3 18.3 5.6 18.3 5.6c.6 1.7.2 2.9.1 3.2.8.9 1.2 1.9 1.2 3.2 0 4.5-2.7 5.5-5.3 5.8.4.4.8 1.1.8 2.2v3.3c0 .4.2.7.8.6C20.2 21.4 23.5 17.1 23.5 12 23.5 5.7 18.3.5 12 .5z",
  },
  {
    href: "#",
    label: "LinkedIn",
    path: "M20.45 20.45h-3.55v-5.57c0-1.33-.03-3.04-1.85-3.04-1.85 0-2.13 1.44-2.13 2.93v5.68H9.37V9h3.41v1.56h.05c.47-.9 1.63-1.85 3.36-1.85 3.6 0 4.26 2.37 4.26 5.45v6.29zM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12zm1.78 13.02H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.72v20.56C0 23.23.79 24 1.77 24h20.45C23.21 24 24 23.23 24 22.28V1.72C24 .77 23.21 0 22.22 0z",
  },
  {
    href: "#",
    label: "X / Twitter",
    path: "M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.746l7.73-8.835L1.254 2.25H8.08l4.253 5.622L18.244 2.25zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77z",
  },
]

const LINKS = [
  ["Product", "#how-it-works"],
  ["Workflows", "#workflows"],
  ["Templates", "/templates"],
  ["Pricing", "#"],
  ["GitHub", GITHUB],
]

export default function SiteFooter() {
  const link = "font-medium transition-colors hover:text-[#EB5E3D]"

  return (
    <footer className="relative overflow-hidden border-t border-white/10 bg-[#0E0908]">
      <div className="mx-auto max-w-[1300px] px-5 pt-14 sm:px-10">
        <div className="flex flex-col items-center justify-between gap-8 md:flex-row">
          <div className="flex flex-col items-center gap-4 sm:flex-row sm:gap-6">
            <a href="#" aria-label="Back to top">
              <Logo size={30} inverse textClassName="text-xl" />
            </a>
            <div className="flex items-center gap-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#8A7C72]">Follow</span>
              {SOCIALS.map(({ href, label, path }) => (
                <a
                  key={label}
                  href={href}
                  aria-label={label}
                  target={href.startsWith("http") ? "_blank" : undefined}
                  rel="noopener noreferrer"
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-[#F6F1EA] transition-colors hover:border-[#EB5E3D] hover:bg-[#EB5E3D]"
                >
                  <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4">
                    <path d={path} />
                  </svg>
                </a>
              ))}
            </div>
          </div>

          <nav aria-label="Footer" className="flex flex-wrap items-center justify-center gap-6 text-sm text-[#B9ABA0]">
            {LINKS.map(([label, href]) =>
              href.startsWith("/") ? (
                <Link key={label} href={href} className={link}>{label}</Link>
              ) : (
                <a
                  key={label}
                  href={href}
                  target={href.startsWith("http") ? "_blank" : undefined}
                  rel="noopener noreferrer"
                  className={link}
                >
                  {label}
                </a>
              )
            )}
          </nav>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-white/10 pt-6 text-xs text-[#8A7C72] sm:flex-row">
          <p>© {new Date().getFullYear()} AutoFlow. All rights reserved.</p>
          <div className="flex gap-6">
            <a href="#" className="hover:text-[#F6F1EA]">Privacy Policy</a>
            <a href="#" className="hover:text-[#F6F1EA]">Terms of Service</a>
            <a href="#" className="hover:text-[#F6F1EA]">Security</a>
          </div>
        </div>
      </div>

      {/* Oversized wordmark rising from the bottom edge */}
      <Reveal className="pointer-events-none select-none">
        <p
          aria-hidden="true"
          className="-mb-[3.2vw] mt-8 whitespace-nowrap bg-gradient-to-b from-white/[0.13] to-transparent bg-clip-text text-center font-display text-[19vw] font-bold leading-none tracking-[-0.05em] text-transparent"
        >
          AutoFlow
        </p>
      </Reveal>
    </footer>
  )
}
