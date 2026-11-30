"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { ArrowRightIcon, PlayCircleIcon, RectangleStackIcon } from "@heroicons/react/24/outline"
import { IconTile, Panel, Pill } from "../shell/ui"

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "https://autoflow-f6hga9djg0a5b4fj.uaenorth-01.azurewebsites.net"

// The run history endpoint returns at most this many
const HISTORY_LIMIT = 50

async function countList(path, key) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
  })
  if (!response.ok) throw new Error(`${path} failed`)
  const data = await response.json()
  const list = Array.isArray(data) ? data : data?.[key]
  if (!Array.isArray(list)) throw new Error(`${path} returned no list`)
  return list.length
}

export default function PlanSection() {
  // null while loading, "–" if it could not be read
  const [counts, setCounts] = useState({ workflows: null, runs: null })

  useEffect(() => {
    let current = true
    const load = (name, request) =>
      request
        .catch(() => "–")
        .then((value) => current && setCounts((previous) => ({ ...previous, [name]: value })))

    load("workflows", countList("/workflows", "workflows"))
    load("runs", countList("/executions", "executions").then((n) => (n >= HISTORY_LIMIT ? `${HISTORY_LIMIT}+` : n)))
    return () => { current = false }
  }, [])

  const stats = [
    ["Saved workflows", counts.workflows, "/workflows", "View workflows", RectangleStackIcon],
    ["Runs in your history", counts.runs, "/runs", "View runs", PlayCircleIcon],
  ]

  return (
    <div>
      <Panel title="Your plan" description="What your account is on.">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="font-display text-3xl font-bold tracking-tight text-[#241812]">Free</p>
            <p className="mt-1 text-sm text-[#736357]">No credit card needed. Paid plans are not available yet.</p>
          </div>
          <Pill tone="good">Current plan</Pill>
        </div>
      </Panel>

      <Panel title="Your activity" description="What you have built and run so far.">
        <dl className="grid gap-3 sm:grid-cols-2">
          {stats.map(([label, value, href, action, icon]) => (
            <div key={label} className="rounded-xl border border-[#EFE8DF] bg-[#FCFAF7] p-4">
              <div className="flex items-center gap-3">
                <IconTile icon={icon} className="bg-white text-[#EB5E3D] shadow-sm" />
                <dt className="text-[13px] font-medium text-[#736357]">{label}</dt>
              </div>
              <dd className="mt-3 font-display text-4xl font-bold tracking-tight text-[#241812]">{value ?? "…"}</dd>
              <dd className="mt-3 border-t border-[#EFE8DF] pt-3">
                <Link href={href} className="group inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#C2441F]">
                  {action}
                  <ArrowRightIcon aria-hidden="true" className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </Link>
              </dd>
            </div>
          ))}
        </dl>
      </Panel>
    </div>
  )
}
