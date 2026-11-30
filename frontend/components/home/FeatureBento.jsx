"use client"

/** Feature cards, each with a small looping demonstration that runs while it is on screen. */

import { useRef } from "react"
import { useInView } from "framer-motion"
import {
  CheckIcon,
  ClockIcon,
  DocumentChartBarIcon,
  DocumentTextIcon,
  EnvelopeIcon,
  LinkIcon,
  MegaphoneIcon,
  SparklesIcon,
} from "@heroicons/react/24/outline"
import { LogoMark } from "../Logo"
import { Backdrop, Reveal, SectionHeading, useSteps } from "./shared"

function Card({ title, caption, className = "", delay = 0, children }) {
  const ref = useRef(null)
  const inView = useInView(ref, { margin: "-80px" })

  // A soft light follows the pointer across the card
  const follow = (event) => {
    const box = event.currentTarget.getBoundingClientRect()
    event.currentTarget.style.setProperty("--x", `${event.clientX - box.left}px`)
    event.currentTarget.style.setProperty("--y", `${event.clientY - box.top}px`)
  }

  return (
    <Reveal delay={delay} className={className}>
      <article
        ref={ref}
        onMouseMove={follow}
        className="group relative flex h-full flex-col overflow-hidden rounded-[28px] border border-white/10 bg-gradient-to-b from-white/[0.06] to-white/[0.015] p-6 transition-colors duration-300 hover:border-[#EB5E3D]/45 sm:p-8"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
          style={{ background: "radial-gradient(420px circle at var(--x, 50%) var(--y, 0%), rgba(235,94,61,0.13), transparent 70%)" }}
        />
        <h3 className="relative text-xl font-bold tracking-tight text-[#F6F1EA] sm:text-2xl">{title}</h3>
        <p className="relative mt-2 max-w-md text-sm leading-relaxed text-[#A8998E]">{caption}</p>
        <div className="relative mt-6 flex flex-1 flex-col justify-center">{children(inView)}</div>
      </article>
    </Reveal>
  )
}

const panel = "rounded-xl border border-white/10 bg-[#17100D]"

/* ── AI models ─────────────────────────────────────────────────────────── */

const MODELS = ["GPT-OSS 120B", "GPT-OSS 20B", "Qwen 3.8 27B", "Allam 2 7B"]

function Wire({ active }) {
  return (
    <div className="relative mx-auto h-6 w-0.5 bg-white/10">
      {active && <span className="absolute -left-[3px] h-2 w-2 animate-flow-down rounded-full bg-[#EB5E3D] shadow-[0_0_10px_2px_rgba(235,94,61,0.6)]" />}
    </div>
  )
}

function ModelDemo({ active }) {
  const model = useSteps(active, MODELS.length, 2000)
  return (
    <div>
      <div className="mb-5 flex flex-wrap gap-2">
        {MODELS.map((name, i) => (
          <span
            key={name}
            className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors duration-500 ${
              i === model ? "border-[#EB5E3D] bg-[#EB5E3D] text-white" : "border-white/10 text-[#A8998E]"
            }`}
          >
            {name}
          </span>
        ))}
      </div>
      <div className={`${panel} flex items-center justify-between px-4 py-2.5`}>
        <span className="text-sm font-semibold text-[#F6F1EA]">Input Prompt</span>
        <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-[11px] text-[#A8998E]">text</span>
      </div>
      <Wire active={active} />
      <div className="flex items-center gap-3 rounded-xl border border-[#EB5E3D]/60 bg-[#2A1710] px-4 py-3 shadow-[0_0_30px_rgba(235,94,61,0.18)]">
        <SparklesIcon className="h-5 w-5 text-[#EB5E3D]" />
        <div>
          <p className="text-sm font-bold text-[#F6F1EA]">LLM Inference Node</p>
          <p className="text-xs text-[#C9A99B]">{MODELS[model]} · Groq</p>
        </div>
      </div>
      <Wire active={active} />
      <div className={`${panel} flex items-center justify-between px-4 py-2.5`}>
        <span className="text-sm font-semibold text-[#F6F1EA]">Structured Response</span>
        <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-[11px] text-[#A8998E]">json</span>
      </div>
    </div>
  )
}

/* ── Monitoring ────────────────────────────────────────────────────────── */

const RUN = ["Inbound Webhook", "AI Analysis", "Google Sheets Sync", "Discord Notification"]

function MonitorDemo({ active }) {
  // One extra step holds the finished run on screen before it restarts
  const running = useSteps(active, RUN.length + 2, 1300)
  return (
    <div className={`${panel} p-4`}>
      <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-3">
        <span className="flex items-center gap-2 text-sm font-bold text-[#F6F1EA]">
          <span className="h-2 w-2 animate-pulse rounded-full bg-[#2EA38D]" />
          Execution Stream
        </span>
        <span className="rounded-full bg-[#2EA38D]/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#4FD1B6]">SAMPLE RUN</span>
      </div>
      <ul className="flex flex-col gap-2">
        {RUN.map((name, i) => {
          const done = i < running
          const current = i === running
          return (
            <li
              key={name}
              className={`rounded-lg border px-3 py-2.5 transition-colors duration-300 ${
                current ? "border-[#EB5E3D]/60 bg-[#2A1710]" : "border-white/[0.07] bg-white/[0.03]"
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <span className={`flex items-center gap-2.5 text-sm font-semibold ${done || current ? "text-[#F6F1EA]" : "text-[#7D6F66]"}`}>
                  <span
                    className={`flex h-4 w-4 items-center justify-center rounded-full ${
                      done ? "bg-[#2EA38D] text-white" : current ? "bg-[#EB5E3D]" : "bg-white/10"
                    }`}
                  >
                    {done && <CheckIcon className="h-2.5 w-2.5 stroke-[4]" />}
                  </span>
                  {name}
                </span>
                <span className={`font-mono text-xs ${current ? "text-[#EB5E3D]" : "text-[#8A7C72]"}`}>
                  {done ? "Success" : current ? "Running" : "Queued"}
                </span>
              </div>
              <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/[0.06]">
                <div
                  className={`h-full rounded-full ${done ? "bg-[#2EA38D]" : "bg-[#EB5E3D]"}`}
                  style={{ width: done ? "100%" : current ? "70%" : "0%", transition: "width 1.1s ease-out" }}
                />
              </div>
            </li>
          )
        })}
      </ul>
      <div className="mt-4 flex flex-wrap justify-between gap-2 text-xs text-[#8A7C72]">
        <span>Each step: <strong className="text-[#F6F1EA]">its result</strong></span>
        <span>Each run: <strong className="text-[#4FD1B6]">success or failed</strong></span>
        <span>History: <strong className="text-[#F6F1EA]">with duration</strong></span>
      </div>
    </div>
  )
}

/* ── Text to workflow ──────────────────────────────────────────────────── */

const REQUEST = "Parse inbound emails, extract receipt data with AI, and log to Google Sheets."
const BUILT = [
  ["Email Trigger", EnvelopeIcon, "#EB5E3D"],
  ["AI Node", SparklesIcon, "#DDA449"],
  ["Sheets Sync", DocumentChartBarIcon, "#2EA38D"],
]

function PromptDemo({ active }) {
  const TYPING = 28
  const tick = useSteps(active, TYPING + 22, 90)
  const typed = REQUEST.slice(0, Math.ceil((Math.min(tick, TYPING) / TYPING) * REQUEST.length))
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1.1fr] lg:items-center">
      <div className={`${panel} min-h-[128px] p-4`}>
        <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-[#EB5E3D]">
          <SparklesIcon className="h-4 w-4" /> Natural Language Prompt
        </p>
        <p className="font-mono text-[13px] leading-relaxed text-[#F6F1EA]">
          <span aria-hidden="true">{typed}</span>
          <span aria-hidden="true" className="ml-0.5 inline-block h-3.5 w-0.5 translate-y-0.5 animate-pulse bg-[#EB5E3D]" />
          <span className="sr-only">{REQUEST}</span>
        </p>
      </div>
      <ol className="flex flex-col gap-2.5">
        {BUILT.map(([name, Icon, colour], i) => {
          const shown = tick >= TYPING + 2 + i * 4
          return (
            <li
              key={name}
              className={`${panel} flex items-center gap-3 px-4 py-3 transition-all duration-500 ${
                shown ? "translate-x-0 opacity-100" : "translate-x-6 opacity-0"
              }`}
              style={{ borderLeft: `3px solid ${colour}` }}
            >
              <Icon className="h-5 w-5" style={{ color: colour }} />
              <span className="text-sm font-bold text-[#F6F1EA]">{name}</span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

/* ── Connected apps ────────────────────────────────────────────────────── */

const APPS = [
  ["Gmail", EnvelopeIcon, "#EB5E3D"],
  ["Sheets", DocumentChartBarIcon, "#2EA38D"],
  ["Discord", MegaphoneIcon, "#8B93F8"],
  ["Webhooks", LinkIcon, "#DDA449"],
  ["Notion", DocumentTextIcon, "#5B9EB5"],
]

function OrbitDemo({ active }) {
  const spin = { animationPlayState: active ? "running" : "paused" }
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[250px]">
      <div className="absolute inset-[13%] rounded-full border border-dashed border-white/15" />
      <div className="absolute inset-[32%] rounded-full border border-white/10" />
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-2xl shadow-[0_0_45px_rgba(235,94,61,0.5)]">
        <LogoMark size={56} inverse />
      </div>
      <ul className="absolute inset-0 animate-orbit" style={spin}>
        {APPS.map(([name, Icon, colour], i) => {
          const angle = (i / APPS.length) * Math.PI * 2 - Math.PI / 2
          return (
            <li
              key={name}
              className="absolute -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${50 + 37 * Math.cos(angle)}%`, top: `${50 + 37 * Math.sin(angle)}%` }}
            >
              {/* Turns the other way, so each icon stays upright */}
              <span className={`${panel} flex h-11 w-11 animate-orbit-reverse items-center justify-center`} style={spin} title={name}>
                <Icon className="h-5 w-5" style={{ color: colour }} />
                <span className="sr-only">{name}</span>
              </span>
            </li>
          )
        })}
      </ul>
      <span className="absolute bottom-0 right-0 rounded-full border border-white/10 bg-[#17100D] px-3 py-1 text-xs font-bold text-[#F6F1EA]">
        <span className="text-[#EB5E3D]">+5</span> more
      </span>
    </div>
  )
}

/* ── Ordering ──────────────────────────────────────────────────────────── */

function OrderDemo({ active }) {
  const step = useSteps(active, 5, 950)
  const lit = (from) => step >= from
  const box = (x, y, width, label, from, note) => (
    <g>
      <rect
        x={x} y={y} width={width} height="44" rx="12"
        fill={lit(from) ? "#2A1710" : "#17100D"}
        stroke={lit(from) ? "#EB5E3D" : "rgba(255,255,255,0.12)"}
        strokeWidth="1.5"
        style={{ transition: "all 0.4s" }}
      />
      <text x={x + width / 2} y={y + (note ? 19 : 27)} textAnchor="middle" fill="#F6F1EA" fontSize="13" fontWeight="700">{label}</text>
      {note && <text x={x + width / 2} y={y + 35} textAnchor="middle" fill="#A8998E" fontSize="11">{note}</text>}
    </g>
  )
  const edge = (d, from) => (
    <path d={d} fill="none" stroke={lit(from) ? "#2EA38D" : "rgba(255,255,255,0.14)"} strokeWidth="2" style={{ transition: "stroke 0.4s" }} />
  )
  return (
    <svg viewBox="0 0 400 220" className="mx-auto w-full max-w-[420px]" role="img" aria-label="A trigger splits into two branches, AI summary and data extraction, which then merge.">
      {edge("M200 48 C200 74 100 62 100 88", 1)}
      {edge("M200 48 C200 74 300 62 300 88", 2)}
      {edge("M100 132 C100 158 200 146 200 172", 3)}
      {edge("M300 132 C300 158 200 146 200 172", 3)}
      {box(122, 4, 156, "1. Trigger Received", 0)}
      {box(28, 88, 144, "AI Summary", 1, "Branch A")}
      {box(228, 88, 144, "Extract Data", 2, "Branch B")}
      {box(114, 172, 172, "Auto-Resolved Merge", 4)}
    </svg>
  )
}

/* ── Scheduling ────────────────────────────────────────────────────────── */

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

function ScheduleDemo({ active }) {
  const day = useSteps(active, DAYS.length, 800)
  return (
    <div>
      <div className={`${panel} mb-4 flex items-center justify-between px-4 py-3`}>
        <span className="flex items-center gap-2.5 text-sm font-bold text-[#F6F1EA]">
          <ClockIcon className="h-5 w-5 text-[#DDA449]" /> Daily at 09:00
        </span>
        <code className="rounded bg-white/10 px-2.5 py-1 font-mono text-xs text-[#DDA449]">0 9 * * *</code>
      </div>
      <ol className="grid grid-cols-7 gap-1.5 sm:gap-2">
        {DAYS.map((name, i) => (
          <li
            key={name}
            className={`flex flex-col items-center gap-2 rounded-xl border py-3 transition-colors duration-300 ${
              i === day ? "border-[#EB5E3D] bg-[#2A1710]" : "border-white/[0.08] bg-white/[0.02]"
            }`}
          >
            <span className="text-[11px] font-semibold text-[#A8998E]">{name}</span>
            <span className={`h-2.5 w-2.5 rounded-full ${i < day ? "bg-[#2EA38D]" : i === day ? "animate-ping bg-[#EB5E3D]" : "bg-white/15"}`} />
          </li>
        ))}
      </ol>
      <div className="mt-4 flex flex-wrap gap-2">
        {["Cron interval", "Delay step", "Webhook payload"].map((label) => (
          <span key={label} className="rounded-full border border-white/10 px-3 py-1 text-xs font-semibold text-[#A8998E]">{label}</span>
        ))}
      </div>
    </div>
  )
}

export default function FeatureBento() {
  return (
    <section id="workflows" className="relative py-24 sm:py-32">
      <Backdrop glow="50% 8%" />
      <SectionHeading
        eyebrow="The building blocks"
        title="Make your custom workflows"
        text="Mix AI, your apps and your own timing. Every piece is a node you can see, move and rewire."
      />
      <div className="relative mx-auto grid max-w-[1300px] gap-5 px-4 sm:px-8 lg:grid-cols-6">
        <Card className="lg:col-span-3" title="AI / LLM node integration" caption="Pick a model for each AI step and chain it with the rest of your workflow.">
          {(active) => <ModelDemo active={active} />}
        </Card>
        <Card className="lg:col-span-3" delay={0.1} title="Workflow monitoring" caption="See what each step returned, whether the run succeeded and how long it took.">
          {(active) => <MonitorDemo active={active} />}
        </Card>
        <Card className="lg:col-span-4" title="Natural language → workflow generation" caption="Type plain text to instantly synthesize fully editable canvas nodes and connections.">
          {(active) => <PromptDemo active={active} />}
        </Card>
        <Card className="lg:col-span-2" delay={0.1} title="Multi-app connections" caption="Gmail, Sheets, Discord, Webhooks and Notion, plus Drive, Slack, Airtable, WhatsApp and custom APIs.">
          {(active) => <OrbitDemo active={active} />}
        </Card>
        <Card className="lg:col-span-3" title="Smart node ordering & resolution" caption="Auto-detects data dependencies to execute tasks in the exact optimal sequence.">
          {(active) => <OrderDemo active={active} />}
        </Card>
        <Card className="lg:col-span-3" delay={0.1} title="Scheduling & triggers" caption="Run workflows on custom cron intervals, delays, or instant webhook payloads.">
          {(active) => <ScheduleDemo active={active} />}
        </Card>
      </div>
    </section>
  )
}
