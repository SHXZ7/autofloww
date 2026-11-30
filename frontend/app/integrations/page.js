"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import {
  CircleStackIcon,
  ClockIcon,
  DocumentChartBarIcon,
  DocumentMagnifyingGlassIcon,
  EnvelopeIcon,
  GlobeAltIcon,
  LinkIcon,
  LockClosedIcon,
  PuzzlePieceIcon,
  TableCellsIcon,
} from "@heroicons/react/24/outline"
import AppShell, { PageBody, PageHeader, useNotify } from "../../components/shell/AppShell"
import Hero, { HeroText, Meter } from "../../components/shell/Hero"
import { Empty, SearchBox, Segmented, Toolbar } from "../../components/shell/Toolbar"
import { secondary } from "../../components/shell/ui"
import ServiceCard, { serviceState } from "../../components/settings/ServiceCard"
import ServiceDialog from "../../components/settings/ServiceDialog"
import { SERVICES } from "../../components/settings/services"
import { useApiKeys } from "../../components/settings/useApiKeys"
import { useConnectGoogle } from "../../components/settings/useConnectGoogle"

const FILTERS = ["All", "Google", "AI models", "Messaging", "Data", "Social", "Built in"]
const GROUP = { ai: "AI models", messaging: "Messaging", data: "Data", social: "Social" }

// These three share the one Google sign-in
const GOOGLE = [
  { id: "gmail", name: "Gmail", colour: "#D14B32", icon: EnvelopeIcon, about: "Send email, and start workflows when mail arrives." },
  { id: "sheets", name: "Google Sheets", colour: "#188038", icon: TableCellsIcon, about: "Read rows from your spreadsheets and write results back." },
  { id: "drive", name: "Google Drive", colour: "#B7791F", icon: CircleStackIcon, about: "Save the files your workflows create." },
]

// Steps that need no key at all
const BUILT_IN = [
  { id: "webhook", name: "Webhooks", colour: "#1F8A70", icon: LinkIcon, about: "Start a workflow when another service calls its address." },
  { id: "schedule", name: "Schedule", colour: "#7C5CD6", icon: ClockIcon, about: "Run a workflow every day, every week or on your own timetable." },
  { id: "api", name: "API requests", colour: "#3B7A8C", icon: GlobeAltIcon, about: "Call any web address from inside a workflow." },
  { id: "documents", name: "Document parser", colour: "#8A5A0B", icon: DocumentMagnifyingGlassIcon, about: "Pull the text out of PDF, Word, Excel and text files." },
  { id: "reports", name: "Reports", colour: "#9B5A53", icon: DocumentChartBarIcon, about: "Turn a workflow's results into a report file." },
]

export default function IntegrationsPage() {
  return (
    <AppShell>
      <Integrations />
    </AppShell>
  )
}

function Integrations() {
  const router = useRouter()
  const notify = useNotify()
  const keys = useApiKeys()
  const { connect, connecting } = useConnectGoogle(notify)
  const [filter, setFilter] = useState("All")
  const [query, setQuery] = useState("")
  const [editing, setEditing] = useState(null)

  const ready = keys.status === "ready"
  const pending = keys.status === "loading" ? "…" : "–"
  const unknown = { tone: "muted", status: keys.status === "loading" ? "Checking…" : "Status unavailable" }

  const googleState = !ready
    ? { ...unknown, action: "Connect" }
    : keys.google
      ? { tone: "good", status: "Connected", action: "Reconnect" }
      : { tone: "muted", status: "Not connected", action: "Connect" }

  const items = [
    ...GOOGLE.map((service) => ({
      service,
      group: "Google",
      ...googleState,
      busy: connecting,
      onClick: connect,
    })),
    ...SERVICES.filter((service) => !service.unused).map((service) => {
      const state = ready ? serviceState(keys.progress(service)) : { ...unknown, action: "Connect" }
      return {
        service,
        group: GROUP[service.category],
        ...state,
        // Wait until we know what is saved before offering to change it
        busy: !ready,
        onClick: () => setEditing(service),
      }
    }),
    ...BUILT_IN.map((service) => ({
      service,
      group: "Built in",
      tone: "good",
      status: "Ready",
      action: "Open editor",
      onClick: () => router.push("/"),
    })),
  ]

  const search = query.trim().toLowerCase()
  const shown = items.filter(
    ({ service, group }) =>
      (filter === "All" || group === filter) && `${service.name} ${service.about}`.toLowerCase().includes(search),
  )

  const save = async (values) => {
    const result = await keys.save(values)
    if (result.success) {
      notify(`${editing.name} saved`)
      setEditing(null)
    }
    return result
  }

  return (
    <PageBody>
      <PageHeader title="Integrations" description="Connect the apps your workflows use." />

      <Hero
        label="Connection overview"
        figures={[
          { label: "Google", value: ready ? (keys.google ? "Linked" : "Not yet") : pending, bar: <Meter share={ready && keys.google ? 1 : 0} />, onClick: () => setFilter("Google") },
          { label: "Services", value: ready ? `${keys.connected} of ${keys.available}` : pending, bar: <Meter share={ready ? keys.connected / keys.available : 0} />, onClick: () => setFilter("All") },
          { label: "Built in", value: BUILT_IN.length, bar: <Meter share={1} colour="#EB5E3D" />, onClick: () => setFilter("Built in") },
        ]}
      >
        <HeroText title="Your connections" text="Connect a service once, then use it in any workflow.">
          <span className="flex items-center gap-2 rounded-lg bg-white/[0.08] px-2.5 py-1.5 text-xs font-medium text-[#E5D9CC]">
            <LockClosedIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
            Keys are encrypted before they are stored
          </span>
        </HeroText>
      </Hero>

      <Toolbar>
        <Segmented label="Filter by type" options={FILTERS} value={filter} onChange={setFilter} />
        <SearchBox label="Search integrations" value={query} onChange={setQuery} />
      </Toolbar>

      {keys.status === "error" && (
        <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F0C4BC] bg-[#FDF1EF] px-4 py-3 text-[13px] font-medium text-[#9F2A16]">
          Your connection status could not be loaded.
          <button type="button" onClick={keys.retry} className={secondary}>Try again</button>
        </div>
      )}

      {shown.length > 0 ? (
        <ul className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map(({ service, group, ...card }) => (
            <ServiceCard key={service.id} service={service} tag={group} {...card} />
          ))}
        </ul>
      ) : (
        <Empty icon={PuzzlePieceIcon} title="No integration matches that" text="Try another word, or show everything again.">
          <button type="button" onClick={() => { setQuery(""); setFilter("All") }} className={secondary}>Show all</button>
        </Empty>
      )}

      {editing && (
        <ServiceDialog
          key={editing.id}
          service={editing}
          isSaved={keys.isSaved}
          onSave={save}
          onClose={() => setEditing(null)}
        />
      )}
    </PageBody>
  )
}
