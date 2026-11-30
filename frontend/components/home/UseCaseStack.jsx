"use client"

/** Use cases as large cards that stack on top of one another while scrolling. */

import { Fragment, useRef } from "react"
import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion"
import {
  BoltIcon,
  ChatBubbleLeftRightIcon,
  ClockIcon,
  CloudArrowUpIcon,
  CpuChipIcon,
  DocumentTextIcon,
  EnvelopeIcon,
  LinkIcon,
  MegaphoneIcon,
  TableCellsIcon,
} from "@heroicons/react/24/outline"
import { Backdrop, SectionHeading } from "./shared"

const USE_CASES = [
  {
    title: "Data & integrations",
    subtitle: "Webhooks, Sheets & Drive sync",
    description:
      "Capture inbound webhooks, ingest files from Google Drive, and append structured data rows directly into Google Sheets in real time.",
    colour: "#5B9EB5",
    flow: [["Webhook", LinkIcon], ["Google Drive", CloudArrowUpIcon], ["Sheets row", TableCellsIcon]],
  },
  {
    title: "AI agents & workflows",
    subtitle: "GPT-OSS & Qwen on Groq",
    description:
      "Deploy AI nodes powered by GPT-OSS and Qwen to read, reason, summarize content, and extract structured data automatically.",
    colour: "#DDA449",
    flow: [["Document", DocumentTextIcon], ["AI node", CpuChipIcon], ["Structured data", TableCellsIcon]],
  },
  {
    title: "Scheduling & triggers",
    subtitle: "Cron jobs & Gmail listeners",
    description:
      "Trigger automations on inbound Gmail messages, configure time-based cron schedules, and coordinate timed execution delays.",
    colour: "#D9776B",
    flow: [["Gmail", EnvelopeIcon], ["Delay", ClockIcon], ["Run", BoltIcon]],
  },
  {
    title: "Communication & alerts",
    subtitle: "Discord, WhatsApp & Email dispatch",
    description:
      "Dispatch automated Discord channel notifications, broadcast WhatsApp messages, and send transactional emails effortlessly.",
    colour: "#37B89B",
    flow: [["Discord", MegaphoneIcon], ["WhatsApp", ChatBubbleLeftRightIcon], ["Email", EnvelopeIcon]],
  },
]

function Flow({ steps, colour }) {
  return (
    <div className="flex w-full flex-col items-center sm:flex-row sm:justify-center">
      {steps.map(([label, Icon], i) => (
        <Fragment key={label}>
          {i > 0 && (
            <div className="relative h-6 w-0.5 shrink-0 sm:h-0.5 sm:w-auto sm:min-w-6 sm:flex-1" style={{ background: `${colour}44` }}>
              <span
                className="absolute -left-[3px] h-2 w-2 animate-flow-down rounded-full sm:-top-[3px] sm:left-0 sm:animate-flow-right"
                style={{ background: colour, boxShadow: `0 0 12px 3px ${colour}99`, animationDelay: `${i * 0.4}s` }}
              />
            </div>
          )}
          <div
            className="flex w-full max-w-[220px] shrink-0 items-center gap-3 rounded-2xl border bg-[#120C0A] px-4 py-3 sm:w-[132px] sm:flex-col sm:gap-2.5 sm:px-3 sm:py-5 sm:text-center"
            style={{ borderColor: `${colour}66`, boxShadow: `0 14px 40px -18px ${colour}` }}
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ background: `${colour}26`, color: colour }}>
              <Icon className="h-5 w-5" />
            </span>
            <span className="text-[13px] font-bold leading-tight text-[#F6F1EA]">{label}</span>
          </div>
        </Fragment>
      ))}
    </div>
  )
}

function StackCard({ item, index, progress, reduced }) {
  const count = USE_CASES.length
  const last = index === count - 1
  // Each card shrinks and darkens a little as the ones after it slide over
  const scale = useTransform(progress, [index / count, 1], [1, 1 - (count - 1 - index) * 0.045])
  const shade = useTransform(progress, [(index + 0.35) / count, (index + 1) / count], [0, last ? 0 : 0.55])

  return (
    <div
      className={reduced ? "mb-6" : "sticky mb-[12vh] last:mb-0"}
      style={reduced ? undefined : { top: `calc(88px + ${index * 16}px)` }}
    >
      <motion.article
        style={reduced ? undefined : { scale, transformOrigin: "50% 0%" }}
        className="relative grid min-h-[460px] items-center gap-8 overflow-hidden rounded-[32px] border border-white/10 bg-[#17100D] p-7 shadow-[0_-18px_60px_rgba(0,0,0,0.55)] sm:p-12 lg:h-[min(64vh,540px)] lg:grid-cols-[0.9fr_1.1fr]"
      >
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{ background: `radial-gradient(ellipse 70% 90% at 85% 50%, ${item.colour}30, transparent 70%)` }}
        />
        <span aria-hidden="true" className="absolute -right-2 -top-8 font-display text-[11rem] font-bold leading-none text-white/[0.04]">
          0{index + 1}
        </span>
        <div className="relative">
          <p className="mb-3 font-mono text-xs font-bold uppercase tracking-[0.18em]" style={{ color: item.colour }}>
            {item.subtitle}
          </p>
          <h3 className="text-3xl font-bold leading-[1.06] tracking-[-0.03em] text-[#F6F1EA] sm:text-5xl">{item.title}</h3>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-[#B9ABA0] sm:text-base">{item.description}</p>
        </div>
        <div className="relative">
          <Flow steps={item.flow} colour={item.colour} />
        </div>
        {!reduced && <motion.div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-black" style={{ opacity: shade }} />}
      </motion.article>
    </div>
  )
}

export default function UseCaseStack() {
  const ref = useRef(null)
  const reduced = useReducedMotion()
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] })

  return (
    <section id="features" className="relative py-24 sm:py-32">
      <Backdrop glow="50% 4%" colour="rgba(221,164,73,0.12)" />
      <SectionHeading
        eyebrow="Built for every use case"
        title="Transform any process into a workflow"
        text="Scroll through the ways teams use AutoFlow across departments and platforms."
      />
      <div ref={ref} className="relative mx-auto max-w-[1180px] px-4 sm:px-8">
        {USE_CASES.map((item, index) => (
          <StackCard key={item.title} item={item} index={index} progress={scrollYProgress} reduced={reduced} />
        ))}
      </div>
    </section>
  )
}
