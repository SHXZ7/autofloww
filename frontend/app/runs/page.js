"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import {
  ArrowPathIcon,
  CheckIcon,
  ChevronDownIcon,
  ExclamationTriangleIcon,
  PlayCircleIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline"
import AppShell, { PageBody, PageHeader } from "../../components/shell/AppShell"
import Hero, { HeroText, Meter } from "../../components/shell/Hero"
import { Empty, Loading, SearchBox, Segmented, Toolbar } from "../../components/shell/Toolbar"
import { secondary, surface } from "../../components/shell/ui"
import { dayLabel, serverDate, timeOfDay } from "../../lib/dates"
import { nodeType } from "../../lib/nodeTypes"

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "https://autoflow-f6hga9djg0a5b4fj.uaenorth-01.azurewebsites.net"

// The server returns at most this many runs
const HISTORY_LIMIT = 50
const FILTERS = ["All", "Succeeded", "Failed"]
// Outputs longer than this start collapsed
const LONG_OUTPUT = 220

const failed = (run) => String(run.status).toLowerCase() === "failed"
const runName = (run) => run.workflow_name || run.name || "Unnamed workflow"

function duration(ms) {
  if (ms === undefined || ms === null) return "—"
  if (ms < 1000) return `${ms} ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`
  return `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`
}

/** What each step of a run reported, in the order the steps were saved. */
function stepResults(run) {
  const results = run.result && typeof run.result === "object" ? run.result : {}
  const known = (run.nodes || []).map((node) => ({
    id: node.id,
    type: node.type,
    label: node.data?.label || nodeType(node.type).label,
    output: results[node.id],
  }))
  // Anything reported that is not tied to a step, such as a failure of the whole run
  const other = Object.entries(results)
    .filter(([id]) => !known.some((step) => step.id === id))
    .map(([id, output]) => ({ id, label: id === "error" ? "Workflow error" : id, output, general: true }))
  return [...other, ...known].map((step) => {
    const text = step.output === undefined || step.output === null
      ? ""
      : typeof step.output === "string" ? step.output : JSON.stringify(step.output, null, 2)
    const state = step.general && step.id === "error" ? "error"
      : /^error/i.test(text) ? "error"
        : /^skipped/i.test(text) || !text ? "none"
          : "ok"
    return { ...step, text, state }
  })
}

export default function RunsPage() {
  return (
    <AppShell>
      <Runs />
    </AppShell>
  )
}

function Runs() {
  const [runs, setRuns] = useState([])
  const [load, setLoad] = useState("loading") // "loading" | "ready" | "error"
  const [refreshing, setRefreshing] = useState(false)
  const [filter, setFilter] = useState("All")
  const [query, setQuery] = useState("")
  const [open, setOpen] = useState(null)

  const fetchRuns = useCallback(
    () =>
      fetch(`${API_BASE_URL}/executions`, { headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } })
        .then((response) => (response.ok ? response.json() : Promise.reject(new Error("failed"))))
        .then((data) => {
          const list = Array.isArray(data) ? data : data?.executions
          if (!Array.isArray(list)) throw new Error("no list")
          setRuns(list)
          setLoad("ready")
        })
        .catch(() => setLoad("error")),
    [],
  )
  useEffect(() => { fetchRuns() }, [fetchRuns])

  const refresh = async () => {
    setRefreshing(true)
    if (load === "error") setLoad("loading")
    await fetchRuns()
    setRefreshing(false)
  }

  const ready = load === "ready"
  const bad = runs.filter(failed).length
  const good = runs.length - bad
  const rate = runs.length ? good / runs.length : 0
  const pending = load === "loading" ? "…" : "–"
  const total = runs.length >= HISTORY_LIMIT ? `${HISTORY_LIMIT}+` : runs.length

  const search = query.trim().toLowerCase()
  const shown = runs.filter(
    (run) =>
      (filter === "All" || failed(run) === (filter === "Failed")) && runName(run).toLowerCase().includes(search),
  )

  // Newest first already, so each day's runs sit together
  const days = []
  for (const run of shown) {
    const date = serverDate(run.created_at)
    const label = dayLabel(date)
    if (days.at(-1)?.label !== label) days.push({ label, runs: [] })
    days.at(-1).runs.push({ run, date })
  }

  return (
    <PageBody>
      <PageHeader title="Run history" description="See how each run went, step by step.">
        <button type="button" onClick={refresh} disabled={refreshing} className={`${secondary} !py-2.5`}>
          <ArrowPathIcon aria-hidden="true" className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </PageHeader>

      <Hero
        label="Run overview"
        figures={[
          { label: "Runs", value: ready ? total : pending, bar: <Meter share={ready && runs.length ? 1 : 0} colour="#EB5E3D" />, onClick: () => setFilter("All") },
          { label: "Succeeded", value: ready ? good : pending, bar: <Meter share={ready ? rate : 0} />, onClick: () => setFilter("Succeeded") },
          { label: "Failed", value: ready ? bad : pending, bar: <Meter share={ready && runs.length ? bad / runs.length : 0} colour="#F2765A" />, onClick: () => setFilter("Failed") },
        ]}
      >
        <HeroText
          title={ready && runs.length ? `${Math.round(rate * 100)}% succeeded` : "Your runs"}
          text={ready && runs.length
            ? `Across your latest ${runs.length} ${runs.length === 1 ? "run" : "runs"}.`
            : "Every time a workflow runs, the result is recorded here."}
        />
      </Hero>

      {load === "loading" && <div className="mt-5"><Loading>Loading your runs…</Loading></div>}

      {load === "error" && (
        <div className="mt-5">
          <Empty alert icon={ExclamationTriangleIcon} title="Your runs could not be loaded" text="Check your connection and try again.">
            <button type="button" onClick={refresh} className={secondary}>Try again</button>
          </Empty>
        </div>
      )}

      {ready && runs.length === 0 && (
        <div className="mt-5">
          <Empty icon={PlayCircleIcon} title="No runs yet" text="Open a workflow and press Run. Its result will appear here.">
            <Link href="/" className={secondary}>Open the editor</Link>
            <Link href="/templates" className={secondary}>Browse templates</Link>
          </Empty>
        </div>
      )}

      {ready && runs.length > 0 && (
        <>
          <Toolbar>
            <Segmented label="Filter by result" options={FILTERS} value={filter} onChange={setFilter} />
            <SearchBox label="Search by workflow" value={query} onChange={setQuery} />
          </Toolbar>

          {shown.length === 0 ? (
            <Empty icon={PlayCircleIcon} title="No run matches that" text="Try another word, or show everything again.">
              <button type="button" onClick={() => { setQuery(""); setFilter("All") }} className={secondary}>Show all</button>
            </Empty>
          ) : (
            <div className="space-y-6">
              {days.map((day) => (
                <section key={day.label} aria-label={day.label}>
                  <h2 className="mb-2.5 text-[13px] font-bold !text-[#736357]">{day.label}</h2>
                  <ul className={`divide-y divide-[#EFE8DF] overflow-hidden ${surface}`}>
                    {day.runs.map(({ run, date }, i) => {
                      const key = run._id || `${day.label}-${i}`
                      return (
                        <RunRow
                          key={key}
                          run={run}
                          date={date}
                          open={open === key}
                          onToggle={() => setOpen(open === key ? null : key)}
                        />
                      )
                    })}
                  </ul>
                </section>
              ))}
              {runs.length >= HISTORY_LIMIT && (
                <p className="text-center text-xs text-[#8A7C72]">Showing your latest {HISTORY_LIMIT} runs.</p>
              )}
            </div>
          )}
        </>
      )}
    </PageBody>
  )
}

function RunRow({ run, date, open, onToggle }) {
  const bad = failed(run)
  const nodes = run.nodes || []
  const panel = `run-${run._id}`

  return (
    <li>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={panel}
        className={`flex w-full cursor-pointer items-center gap-3 px-3.5 py-3.5 text-left transition-colors hover:bg-[#FCFAF7] sm:gap-4 sm:px-5 ${open ? "bg-[#FCFAF7]" : ""}`}
      >
        <span aria-hidden="true" className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${bad ? "bg-[#FDF1EF] text-[#C2441F]" : "bg-[#E4F4EF] text-[#1F7A69]"}`}>
          {bad ? <XMarkIcon className="h-4 w-4 stroke-[3]" /> : <CheckIcon className="h-4 w-4 stroke-[3]" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-bold text-[#241812]">{runName(run)}</span>
          <span className="block text-xs text-[#736357]">
            <span className={`font-semibold ${bad ? "text-[#C2441F]" : "text-[#1F7A69]"}`}>{bad ? "Failed" : "Succeeded"}</span>
            {" · "}{timeOfDay(date)}{" · "}{duration(run.duration_ms)}
          </span>
        </span>
        <span aria-hidden="true" className="hidden items-center gap-1 md:flex">
          {nodes.slice(0, 6).map((node, i) => {
            const { icon: Icon, colour } = nodeType(node.type)
            return (
              <span key={node.id || i} className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#E5DCD0] bg-white" style={{ color: colour }}>
                <Icon className="h-3.5 w-3.5" />
              </span>
            )
          })}
          {nodes.length > 6 && <span className="ml-1 text-xs font-semibold text-[#8A7C72]">+{nodes.length - 6}</span>}
        </span>
        <ChevronDownIcon aria-hidden="true" className={`h-4 w-4 shrink-0 text-[#8A7C72] transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div id={panel} className="border-t border-[#EFE8DF] bg-[#FCFAF7] px-3.5 py-4 sm:px-5">
          <StepList steps={stepResults(run)} />
        </div>
      )}
    </li>
  )
}

const STATES = {
  ok: ["Done", "text-[#1F7A69]"],
  error: ["Error", "text-[#C2441F]"],
  none: ["No result", "text-[#8A7C72]"],
}

function StepList({ steps }) {
  if (steps.length === 0) return <p className="text-[13px] text-[#736357]">No output was recorded for this run.</p>
  return (
    <ol className="space-y-2.5">
      {steps.map((step) => (
        <Step key={step.id} step={step} />
      ))}
    </ol>
  )
}

function Step({ step }) {
  const [expanded, setExpanded] = useState(false)
  const { icon: Icon, colour } = step.general ? { icon: ExclamationTriangleIcon, colour: "#C2441F" } : nodeType(step.type)
  const long = step.text.length > LONG_OUTPUT || step.text.split("\n").length > 4
  const [label, tone] = /^skipped/i.test(step.text) ? ["Skipped", STATES.none[1]] : STATES[step.state]

  return (
    <li className={`rounded-xl border bg-white p-3 ${step.state === "error" ? "border-[#F0C4BC]" : "border-[#E5DCD0]"}`}>
      <div className="flex items-center gap-2.5">
        <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#F6F1EA]" style={{ color: colour }}>
          <Icon className="h-4 w-4" />
        </span>
        <h3 className="min-w-0 flex-1 truncate text-[13px] font-semibold text-[#241812]">{step.label}</h3>
        <span className={`shrink-0 text-xs font-semibold ${tone}`}>{label}</span>
      </div>
      {step.text && (
        <>
          {/* Padding sits outside the clamped text, or a sliver of the next line shows in it */}
          <div className="mt-2 rounded-lg bg-[#F6F1EA] px-3 py-2">
            <pre className={`whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-[#3D2E26] ${long && !expanded ? "line-clamp-4" : ""}`}>
              {step.text}
            </pre>
            {step.text === "Error: Stability AI API request failed (429)" && (
              <p className="mt-2 text-xs text-[#80502b]">
                Check Stability AI credits and rate limits. You can also choose Gemini in the Image step.
              </p>
            )}
          </div>
          {long && (
            <button type="button" onClick={() => setExpanded(!expanded)} aria-expanded={expanded} className="mt-1.5 cursor-pointer text-xs font-semibold text-[#C2441F] hover:underline">
              {expanded ? "Show less" : "Show all"}
            </button>
          )}
        </>
      )}
    </li>
  )
}
