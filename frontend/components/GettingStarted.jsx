"use client"

/**
 * The setup guide in the workflow editor.
 *
 * `GettingStarted` is the full welcome panel for someone who has not run anything yet and
 * has an empty canvas. `SetupBar` is the one-line reminder shown once they are working.
 */

import {
  ArrowPathIcon,
  ArrowRightIcon,
  CheckIcon,
  SparklesIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline"
import { LogoMark } from "./Logo"

const primary =
  "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#EB5E3D] px-3.5 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#D94F2F]"
const secondary =
  "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#E0D6CA] bg-white px-3.5 py-2 text-[13px] font-semibold text-[#241812] transition-colors hover:border-[#241812]"

// Services the editor has steps for
const APPS = ["Gmail", "Google Sheets", "Google Drive", "Slack", "Discord", "Notion", "Airtable", "WhatsApp", "Webhooks"]

const EXAMPLE_PROMPTS = [
  "Every weekday at 9am, write a short summary of AI news and email it to me.",
  "When a form webhook arrives, score the lead with AI, log it to Google Sheets and alert Discord.",
  "Watch my Gmail for invoices, extract the vendor and total, and add a row to a sheet.",
]

function steps({ hasGoogleToken, hasNodes, hasRunWorkflow }) {
  return [
    {
      id: "google",
      title: "Connect your Google account",
      text: "Gmail, Sheets and Drive steps run on your own account. You can skip this if you do not need them.",
      done: hasGoogleToken,
    },
    {
      id: "build",
      title: "Build your first workflow",
      text: "Start from a template, describe it in your own words, or drag steps in from the left panel.",
      done: hasNodes || hasRunWorkflow,
    },
    {
      id: "run",
      title: "Run it once",
      text: "Press Run in the top bar. Each step reports its result, and the run is saved to your history.",
      done: hasRunWorkflow,
    },
  ]
}

export default function GettingStarted({
  name,
  status,
  hasNodes,
  templates,
  onUseTemplate,
  onBrowseTemplates,
  onUsePrompt,
  onConnectGoogle,
  onOpenRuns,
  onRefresh,
  onDismiss,
}) {
  const list = steps({ ...status, hasNodes })
  const completed = list.filter((step) => step.done).length
  const nextId = list.find((step) => !step.done)?.id

  const actions = {
    google: (
      <button type="button" onClick={onConnectGoogle} className={nextId === "google" ? primary : secondary}>
        Connect Google
      </button>
    ),
    build: (
      <button type="button" onClick={onBrowseTemplates} className={nextId === "build" ? primary : secondary}>
        Browse all templates
      </button>
    ),
    run: (
      <button type="button" onClick={onOpenRuns} className={secondary}>
        Open run history
      </button>
    ),
  }

  return (
    <section
      aria-labelledby="getting-started-title"
      className="mx-auto w-full max-w-[1040px] overflow-hidden rounded-2xl border border-[#E5DCD0] bg-white text-[#241812] shadow-[0_24px_60px_-30px_rgba(36,24,18,0.35)]"
    >
      <header className="flex items-start gap-4 border-b border-[#EFE8DF] px-5 py-4 sm:px-7">
        <LogoMark size={44} className="hidden sm:block" />
        <div className="min-w-0 flex-1">
          <h2 id="getting-started-title" className="text-xl font-bold tracking-tight sm:text-2xl">
            {name ? `Welcome to AutoFlow, ${name}` : "Welcome to AutoFlow"}
          </h2>
          <p className="mt-1 text-sm text-[#736357]">Three steps take you from an empty canvas to a working automation.</p>
          <div className="mt-2.5 flex items-center gap-3">
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={list.length}
              aria-valuenow={completed}
              aria-label="Setup progress"
              className="flex w-full max-w-[260px] gap-1.5"
            >
              {list.map((step) => (
                <span key={step.id} className={`h-1.5 flex-1 rounded-full ${step.done ? "bg-[#2EA38D]" : "bg-[#EDE6DC]"}`} />
              ))}
            </div>
            <span className="text-xs font-semibold text-[#736357]">{completed} of {list.length} done</span>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Close setup guide"
          title="Close setup guide"
          className="cursor-pointer rounded-lg p-1.5 text-[#8A7C72] transition-colors hover:bg-[#F6F1EA] hover:text-[#241812]"
        >
          <XMarkIcon className="h-5 w-5" />
        </button>
      </header>

      <div className="grid lg:grid-cols-[1.05fr_1fr]">
        {/* The three steps */}
        <div className="flex flex-col px-5 py-5 sm:px-7">
        <ol>
          {list.map((step, i) => (
            <li key={step.id} className="relative flex gap-4 pb-4 last:pb-0">
              {i < list.length - 1 && (
                <span aria-hidden="true" className={`absolute left-[15px] top-9 bottom-1 w-px ${step.done ? "bg-[#2EA38D]" : "bg-[#E5DCD0]"}`} />
              )}
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[13px] font-bold ${
                  step.done
                    ? "bg-[#2EA38D] text-white"
                    : step.id === nextId
                      ? "bg-[#EB5E3D] text-white"
                      : "border border-[#E0D6CA] text-[#8A7C72]"
                }`}
              >
                {step.done ? <CheckIcon className="h-4 w-4 stroke-[3]" /> : i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <h3 className="text-[15px] font-bold">{step.title}</h3>
                  {step.done && <span className="text-xs font-semibold text-[#1F7A69]">Done</span>}
                </div>
                <p className="mt-1 text-[13px] leading-relaxed text-[#736357]">{step.text}</p>
                {!step.done && <div className="mt-2">{actions[step.id]}</div>}
              </div>
            </li>
          ))}
        </ol>

        <div className="mt-auto pt-5">
          <p className="mb-2 text-xs font-semibold text-[#8A7C72]">Apps you can connect</p>
          <ul className="flex flex-wrap gap-1.5">
            {APPS.map((app) => (
              <li key={app} className="rounded-md border border-[#E5DCD0] px-2 py-1 text-xs font-medium text-[#5F5047]">{app}</li>
            ))}
          </ul>
        </div>
        </div>

        {/* Ways to get a first workflow on the canvas */}
        <div className="border-t border-[#EFE8DF] bg-[#FCFAF7] px-5 py-5 sm:px-7 lg:border-l lg:border-t-0">
          <h3 className="mb-2.5 text-[15px] font-bold">Start from a template</h3>
          <ul className="flex flex-col gap-2">
            {templates.map((template) => (
              <li key={template.id}>
                <button
                  type="button"
                  onClick={() => onUseTemplate(template)}
                  className="group flex w-full cursor-pointer items-center gap-3 rounded-xl border border-[#E5DCD0] bg-white px-3.5 py-2 text-left transition-colors hover:border-[#EB5E3D]"
                >
                  <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#F6F1EA] text-lg">
                    {template.icon}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{template.title}</span>
                    <span className="line-clamp-2 text-xs leading-relaxed text-[#8A7C72] sm:line-clamp-1">{template.desc}</span>
                    <span className="block text-[11px] font-semibold text-[#A89C94]">
                      {template.nodes.length} steps · {template.level}
                    </span>
                  </span>
                  <ArrowRightIcon className="h-4 w-4 shrink-0 text-[#A89C94] transition-transform group-hover:translate-x-0.5 group-hover:text-[#EB5E3D]" />
                </button>
              </li>
            ))}
          </ul>

          <h3 className="mb-2.5 mt-4 flex items-center gap-1.5 text-[15px] font-bold">
            <SparklesIcon className="h-4 w-4 text-[#EB5E3D]" />
            Or describe it
          </h3>
          <ul className="flex flex-col gap-2">
            {EXAMPLE_PROMPTS.map((prompt) => (
              <li key={prompt}>
                <button
                  type="button"
                  onClick={() => onUsePrompt(prompt)}
                  className="w-full cursor-pointer rounded-lg border border-dashed border-[#D9CCBD] px-3 py-1.5 text-left text-xs leading-relaxed text-[#5F5047] transition-colors hover:border-[#EB5E3D] hover:bg-white"
                >
                  {prompt}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EFE8DF] px-5 py-2.5 sm:px-7">
        <button
          type="button"
          onClick={onRefresh}
          disabled={status.checking}
          className="inline-flex cursor-pointer items-center gap-1.5 text-[13px] font-semibold text-[#736357] hover:text-[#241812] disabled:opacity-60"
        >
          <ArrowPathIcon className={`h-4 w-4 ${status.checking ? "animate-spin" : ""}`} />
          {status.checking ? "Checking…" : "Check progress again"}
        </button>
        <button type="button" onClick={onDismiss} className="cursor-pointer text-[13px] font-semibold text-[#736357] underline-offset-4 hover:text-[#241812] hover:underline">
          Skip setup
        </button>
      </footer>
    </section>
  )
}

export function SetupBar({ status, hasNodes, onConnectGoogle, onExpand, onDismiss }) {
  const list = steps({ ...status, hasNodes })
  const completed = list.filter((step) => step.done).length
  const next = list.find((step) => !step.done)
  if (!next) return null

  return (
    <div
      role="status"
      className="flex items-center gap-3 rounded-xl border border-[#E5DCD0] bg-white py-2 pl-3.5 pr-2 text-[#241812] shadow-[0_10px_30px_-18px_rgba(36,24,18,0.4)]"
    >
      <span className="shrink-0 rounded-full bg-[#F6F1EA] px-2.5 py-1 text-xs font-bold text-[#736357]">
        {completed}/{list.length}
      </span>
      <p className="min-w-0 flex-1 truncate text-[13px]">
        <span className="text-[#736357]">Next: </span>
        <span className="font-semibold">{next.title}</span>
      </p>
      {next.id === "google" && (
        <button type="button" onClick={onConnectGoogle} className={`${primary} shrink-0 py-1.5`}>
          Connect
        </button>
      )}
      {onExpand && (
        <button type="button" onClick={onExpand} className={`${secondary} shrink-0 py-1.5`}>
          Guide
        </button>
      )}
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Close setup guide"
        className="shrink-0 cursor-pointer rounded-lg p-1.5 text-[#8A7C72] hover:bg-[#F6F1EA] hover:text-[#241812]"
      >
        <XMarkIcon className="h-4 w-4" />
      </button>
    </div>
  )
}
