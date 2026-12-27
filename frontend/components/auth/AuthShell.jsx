"use client"

/** The frame shared by the sign-in, sign-up and password pages: one card in the middle. */

import { useEffect, useState } from "react"
import Link from "next/link"
import { useReducedMotion } from "framer-motion"
import {
  ChatBubbleLeftRightIcon,
  CheckIcon,
  CpuChipIcon,
  EnvelopeIcon,
  LinkIcon,
  TableCellsIcon,
} from "@heroicons/react/24/outline"
import Logo, { LogoMark } from "../Logo"

// The dotted canvas of the workflow editor
const CANVAS = {
  backgroundImage: "radial-gradient(#DDD0C1 1px, transparent 1px)",
  backgroundSize: "22px 22px",
}

/** Shown while we find out whether the visitor is already signed in. */
export function AuthLoading() {
  return (
    <div className="flex min-h-[100svh] flex-col items-center justify-center gap-3 bg-[#F6F1EA]" style={CANVAS} role="status">
      <LogoMark size={44} />
      <p className="text-sm text-[#736357]">Loading…</p>
    </div>
  )
}

// The "Inbound Lead Qualification" template
const STEPS = [
  ["Lead Form Webhook", "Webhook", LinkIcon, "#4FC3AA"],
  ["Lead Scoring AI", "AI model", CpuChipIcon, "#E8B45C"],
  ["Log Lead", "Google Sheets", TableCellsIcon, "#4FC3AA"],
  ["Email Sales", "Email", EnvelopeIcon, "#A99BF0"],
  ["Sales Channel Alert", "Discord", ChatBubbleLeftRightIcon, "#8B95F8"],
]

/** Ticks the steps off one at a time, holds the finished run, then starts again. */
function ExampleRun() {
  const reduced = useReducedMotion()
  const [step, setStep] = useState(0)

  useEffect(() => {
    if (reduced) return
    const timer = setInterval(() => setStep((value) => (value + 1) % (STEPS.length + 3)), 1100)
    return () => clearInterval(timer)
  }, [reduced])

  const current = reduced ? STEPS.length : step

  return (
    <figure className="w-full max-w-[320px]">
      <figcaption className="mb-5">
        <p className="font-display text-xl font-bold tracking-tight text-[#F6F1EA]">Build it once. Let it run.</p>
        <p className="mt-1.5 text-sm leading-relaxed text-[#B9ABA0]">
          An example run of the Inbound Lead Qualification template.
        </p>
      </figcaption>
      <ol>
        {STEPS.map(([title, app, Icon, colour], i) => {
          const done = i < current
          const running = i === current
          return (
            <li key={title}>
              {i > 0 && (
                <div
                  aria-hidden="true"
                  className={`ml-[26px] h-3.5 w-px transition-colors duration-500 ${i <= current ? "bg-[#4FC3AA]" : "bg-white/15"}`}
                />
              )}
              <div
                className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors duration-500 ${
                  running ? "border-[#EB5E3D] bg-[#3A251C]" : "border-white/10 bg-[#30221B]"
                }`}
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.07]" style={{ color: colour }}>
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold text-[#F6F1EA]">{title}</span>
                  <span className="block text-[11px] text-[#A8998E]">{app}</span>
                </span>
                {done ? (
                  <CheckIcon className="h-4 w-4 shrink-0 stroke-[3] text-[#4FC3AA]" />
                ) : running ? (
                  <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-[#EB5E3D] border-t-transparent" />
                ) : null}
              </div>
            </li>
          )
        })}
      </ol>
    </figure>
  )
}

export default function AuthShell({ children }) {
  return (
    <div className="flex min-h-[100svh] flex-col items-center bg-[#F6F1EA] px-3 py-5 text-[#241812] sm:justify-center sm:px-4 sm:py-8" style={CANVAS}>
      <Link href="/homepage" className="mb-3 inline-flex min-h-11 items-center sm:mb-6 sm:min-h-0">
        <Logo size={32} textClassName="text-xl" />
      </Link>

      <div className="grid w-full max-w-[460px] overflow-hidden rounded-2xl border border-[#E5DCD0] bg-white shadow-[0_24px_60px_-28px_rgba(36,24,18,0.28)] lg:max-w-[940px] lg:grid-cols-[1.05fr_1fr]">
        <main className="flex min-w-0 items-center justify-center px-5 py-6 sm:px-12 sm:py-10">
          <div className="w-full min-w-0 max-w-[360px]">{children}</div>
        </main>
        <aside className="hidden items-center justify-center bg-[#241812] p-9 lg:flex">
          <ExampleRun />
        </aside>
      </div>

      <Link href="/homepage" className="mt-2 inline-flex min-h-11 items-center px-3 text-sm text-[#736357] underline-offset-4 hover:text-[#241812] hover:underline sm:mt-6 sm:min-h-0 sm:px-0">
        Back to home
      </Link>
    </div>
  )
}
