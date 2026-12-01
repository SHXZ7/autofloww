"use client"

/**
 * The owner's private page: usage counts, behind the server's STATS_PASSWORD.
 * Not linked from the app. The password is kept in memory only, so a reload asks again.
 */

import { useState } from "react"
import { ArrowPathIcon, LockClosedIcon } from "@heroicons/react/24/outline"
import Logo from "../../components/Logo"
import { Spinner, primary, secondary, surface } from "../../components/shell/ui"
import { nodeType } from "../../lib/nodeTypes"

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "https://autoflow-f6hga9djg0a5b4fj.uaenorth-01.azurewebsites.net"

const number = (value) => Number(value || 0).toLocaleString()
const shortDay = (date) => new Date(`${date}T00:00:00Z`).toLocaleDateString([], { day: "numeric", month: "short", timeZone: "UTC" })

function duration(ms) {
  if (ms === null || ms === undefined) return "–"
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`
}

function Tile({ label, value, detail }) {
  return (
    <div className={`${surface} p-4 sm:p-5`}>
      <p className="text-[13px] font-medium text-[#736357]">{label}</p>
      <p className="mt-1 text-3xl font-bold tracking-tight text-[#241812]">{value}</p>
      <p className="mt-1 text-xs text-[#8A7C72]">{detail}</p>
    </div>
  )
}

/** One bar per day. `series` lists what is stacked in each bar, bottom first. */
function DailyChart({ title, days, series }) {
  const [hovered, setHovered] = useState(null)
  const totals = days.map((day) => series.reduce((sum, part) => sum + day[part.key], 0))
  const highest = Math.max(1, ...totals)
  const shown = hovered === null ? null : days[hovered]
  return (
    <section className={`${surface} p-4 sm:p-5`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-bold text-[#241812]">{title}</h2>
        <p className="text-xs text-[#736357]" aria-live="polite">
          {shown
            ? `${shortDay(shown.date)}: ${series.map((part) => `${shown[part.key]} ${part.label.toLowerCase()}`).join(", ")}`
            : `${number(totals.reduce((a, b) => a + b, 0))} in the last ${days.length} days · busiest day ${number(Math.max(0, ...totals))}`}
        </p>
      </div>
      <div className="mt-4 flex h-36 items-end gap-[2px] border-b border-[#E5DCD0]" onMouseLeave={() => setHovered(null)}>
        {days.map((day, i) => (
          <button
            key={day.date}
            type="button"
            onMouseEnter={() => setHovered(i)}
            onFocus={() => setHovered(i)}
            onClick={() => setHovered(i)}
            aria-label={`${shortDay(day.date)}: ${series.map((part) => `${day[part.key]} ${part.label.toLowerCase()}`).join(", ")}`}
            className={`flex h-full min-w-0 flex-1 cursor-default flex-col-reverse gap-[1px] rounded-t ${hovered === i ? "bg-[#F6F1EA]" : ""}`}
          >
            {series.map((part) =>
              day[part.key] ? (
                <span
                  key={part.key}
                  className="w-full rounded-t-[3px]"
                  style={{ height: `${Math.max(2, (day[part.key] / highest) * 100)}%`, background: part.colour }}
                />
              ) : null
            )}
          </button>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between text-[11px] text-[#8A7C72]">
        <span>{shortDay(days[0].date)}</span>
        {series.length > 1 && (
          <span className="flex gap-3">
            {series.map((part) => (
              <span key={part.key} className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-sm" style={{ background: part.colour }} />
                {part.label}
              </span>
            ))}
          </span>
        )}
        <span>Today</span>
      </div>
    </section>
  )
}

function Ranking({ title, rows, empty }) {
  const highest = Math.max(1, ...rows.map((row) => row.count))
  return (
    <section className={`${surface} p-4 sm:p-5`}>
      <h2 className="text-base font-bold text-[#241812]">{title}</h2>
      {!rows.length && <p className="mt-3 text-[13px] text-[#736357]">{empty}</p>}
      <ul className="mt-3 space-y-3">
        {rows.map((row) => {
          const kind = nodeType(row.type)
          const Icon = kind.icon
          // Several AI models share one label, so name them apart
          const label = kind.label === "AI model" ? `AI model (${row.type})` : kind.label
          return (
            <li key={row.type} className="flex items-center gap-3">
              <Icon className="h-4 w-4 shrink-0" style={{ color: kind.colour }} />
              <div className="min-w-0 flex-1">
                <div className="flex justify-between gap-2 text-[13px]">
                  <span className="truncate font-medium text-[#241812]">{label}</span>
                  <span className="tabular-nums text-[#736357]">{number(row.count)}</span>
                </div>
                <div className="mt-1 h-1.5 rounded-full bg-[#F6F1EA]">
                  <div className="h-full rounded-full" style={{ width: `${(row.count / highest) * 100}%`, background: kind.colour }} />
                </div>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export default function StatsPage() {
  const [password, setPassword] = useState("")
  const [stats, setStats] = useState(null)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)

  const load = async (event) => {
    event?.preventDefault()
    if (!password || loading) return
    setLoading(true)
    setError("")
    try {
      const response = await fetch(`${API_BASE_URL}/admin/stats`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      })
      const body = await response.json().catch(() => null)
      if (response.status === 404) throw new Error("The server does not have the stats feature yet. Deploy the latest backend.")
      if (!response.ok) throw new Error(typeof body?.detail === "string" ? body.detail : "Could not load the stats.")
      setStats(body)
    } catch (err) {
      setError(err instanceof TypeError ? "Could not reach the server." : err.message)
    } finally {
      setLoading(false)
    }
  }

  const lock = () => {
    setStats(null)
    setPassword("")
    setError("")
  }

  if (!stats) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-[#F6F1EA] px-4">
        <Logo />
        <form onSubmit={load} className={`${surface} mt-6 w-full max-w-sm p-6`}>
          <h1 className="flex items-center gap-2 text-lg font-bold text-[#241812]">
            <LockClosedIcon className="h-5 w-5 text-[#EB5E3D]" />
            Private stats
          </h1>
          <p className="mt-1 text-[13px] text-[#736357]">Enter the stats password to see how AutoFlow is being used.</p>
          <label className="mt-4 block text-[13px] font-semibold text-[#241812]">
            Password
            <input
              type="password"
              autoComplete="current-password"
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#E0D6CA] bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-[#EB5E3D]"
            />
          </label>
          {error && <p role="alert" className="mt-3 rounded-lg bg-[#FDECEA] px-3 py-2 text-[13px] text-[#B42318]">{error}</p>}
          <button type="submit" disabled={!password || loading} className={`${primary} mt-4 w-full`}>
            {loading && <Spinner />}
            {loading ? "Checking…" : "Show stats"}
          </button>
        </form>
      </main>
    )
  }

  const { users, workflows, runs, daily } = stats
  const successRate = runs.total ? `${Math.round((runs.succeeded / runs.total) * 100)}%` : "–"

  return (
    <main className="min-h-screen bg-[#F6F1EA] px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-5xl">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Logo />
            <p className="mt-2 text-[13px] text-[#736357]">
              Updated {new Date(stats.generated_at).toLocaleString()} · days are counted in UTC
            </p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={load} disabled={loading} className={secondary}>
              <ArrowPathIcon className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
            <button type="button" onClick={lock} className={secondary}>
              <LockClosedIcon className="h-4 w-4" />
              Lock
            </button>
          </div>
        </header>

        {error && <p role="alert" className="mt-4 rounded-lg bg-[#FDECEA] px-3 py-2 text-[13px] text-[#B42318]">{error}</p>}
        {stats.temporary_database && (
          <p className="mt-4 rounded-lg bg-[#FBF0DA] px-3 py-2 text-[13px] text-[#8A5A0B]">
            This server is using a temporary in-memory database, so these numbers reset when it restarts.
          </p>
        )}

        <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile label="Users" value={number(users.total)} detail={`${number(users.new_7_days)} new in 7 days · ${number(users.new_30_days)} in 30`} />
          <Tile label="Active users" value={number(users.active_7_days)} detail={`Ran something in 7 days · ${number(users.active_30_days)} in 30`} />
          <Tile label="Saved workflows" value={number(workflows.saved)} detail={`${number(workflows.deleted)} deleted`} />
          <Tile label="Google connected" value={number(users.google_connected)} detail="Users with a Google account linked" />
          <Tile label="Runs" value={number(runs.total)} detail={`${number(runs.last_7_days)} in the last 7 days`} />
          <Tile label="Success rate" value={successRate} detail={`${number(runs.succeeded)} succeeded · ${number(runs.failed)} failed`} />
          <Tile label="Average run time" value={duration(runs.average_ms)} detail="Across all recorded runs" />
        </div>

        <div className="mt-3 grid gap-3">
          <DailyChart
            title="Runs per day"
            days={daily}
            series={[
              { key: "succeeded", label: "Succeeded", colour: "#2EA38D" },
              { key: "failed", label: "Failed", colour: "#C2321F" },
            ]}
          />
          <DailyChart title="Sign-ups per day" days={daily} series={[{ key: "signups", label: "Sign-ups", colour: "#EB5E3D" }]} />
        </div>

        <div className="mt-3 grid items-start gap-3 md:grid-cols-2">
          <Ranking title="Most used steps" rows={stats.steps} empty="No saved workflows yet." />
          <Ranking title="Steps that fail most" rows={stats.step_errors} empty="No step errors recorded." />
        </div>
      </div>
    </main>
  )
}
