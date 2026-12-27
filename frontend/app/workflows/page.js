"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ArrowRightIcon,
  ExclamationTriangleIcon,
  PlusIcon,
  RectangleStackIcon,
  TrashIcon,
} from "@heroicons/react/24/outline"
import AppShell, { PageBody, PageHeader, useNotify } from "../../components/shell/AppShell"
import Hero, { HeroText, Meter } from "../../components/shell/Hero"
import FlowPreview from "../../components/shell/FlowPreview"
import ConfirmDialog from "../../components/shell/ConfirmDialog"
import { Empty, Loading, SearchBox, Segmented, Toolbar } from "../../components/shell/Toolbar"
import { Pill, primary, secondary, surface } from "../../components/shell/ui"
import { serverDate, shortDate } from "../../lib/dates"
import { stepWarnings } from "../../lib/nodeTypes"
import { hasUnfinishedInput, signature } from "../../components/editor/workflowState"
import { useFlowStore } from "../../stores/flowStore"

const FILTERS = ["All", "Active", "Idle"]

const isActive = (workflow) => workflow.status === "active" || Boolean(workflow.is_active)
const changedAt = (workflow) => serverDate(workflow.updated_at || workflow.created_at)

export default function WorkflowsPage() {
  return (
    <AppShell>
      <Workflows />
    </AppShell>
  )
}

function Workflows() {
  const router = useRouter()
  const notify = useNotify()
  const { editor, nodes, edges, currentWorkflowId } = useFlowStore()
  const savedWorkflows = useFlowStore((state) => state.savedWorkflows)
  const loadWorkflows = useFlowStore((state) => state.loadWorkflows)
  const loadWorkflow = useFlowStore((state) => state.loadWorkflow)
  const deleteWorkflow = useFlowStore((state) => state.deleteWorkflow)
  const newWorkflow = useFlowStore((state) => state.newWorkflow)
  const [load, setLoad] = useState("loading") // "loading" | "ready" | "error"
  const [filter, setFilter] = useState("All")
  const [query, setQuery] = useState("")
  const [replaceDraft, setReplaceDraft] = useState(null)
  const [removing, setRemoving] = useState(null)

  const refresh = useCallback(
    () => loadWorkflows().then((result) => setLoad(result?.success ? "ready" : "error")),
    [loadWorkflows],
  )
  useEffect(() => { refresh() }, [refresh])

  const open = async (id, confirmed = false) => {
    if (!confirmed && hasDraft && currentWorkflowId !== id) {
      setReplaceDraft(() => () => open(id, true))
      return
    }
    const result = await loadWorkflow(id)
    if (result.success) router.push("/")
    else notify(result.error || "Could not open the workflow", "error")
  }

  const create = () => {
    if (hasDraft) setReplaceDraft(() => startNew)
    else startNew()
  }

  const startNew = () => {
    newWorkflow()
    router.push("/")
  }

  const remove = async () => {
    const result = await deleteWorkflow(removing._id)
    setRemoving(null)
    if (result.success) notify("Workflow deleted")
    else notify(result.error || "Could not delete the workflow", "error")
  }

  const workflows = [...(savedWorkflows || [])].sort((a, b) => (changedAt(b) || 0) - (changedAt(a) || 0))
  const ready = load === "ready"
  const current = workflows.find(w => w._id === currentWorkflowId)
  const hasDraft = hasUnfinishedInput(editor) ||
    (current ? signature(nodes, edges) !== signature(current.nodes, current.edges) : nodes.length > 0)
  const active = workflows.filter(isActive).length
  const steps = workflows.reduce((total, workflow) => total + (workflow.nodes?.length || 0), 0)
  const latest = ready ? workflows[0] : null
  const search = query.trim().toLowerCase()
  const shown = workflows.filter(
    (workflow) =>
      (filter === "All" || isActive(workflow) === (filter === "Active")) &&
      (workflow.name || "").toLowerCase().includes(search),
  )
  const pending = load === "loading" ? "…" : "–"

  return (
    <PageBody>
      <PageHeader title="Workflows" description="Everything you have saved, newest first.">
        <button type="button" onClick={create} className={`${primary} !py-2.5`}>
          <PlusIcon aria-hidden="true" className="h-4 w-4 stroke-[2.5]" />
          New workflow
        </button>
      </PageHeader>

      {hasDraft && (
        <Link href="/" className={`${secondary} mb-4 flex max-w-full items-center gap-2`}>
          <span className="truncate">Resume draft · {current?.name || editor.draftName || "Untitled workflow"}</span>
          <ArrowRightIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
        </Link>
      )}

      <Hero
        label="Workflow overview"
        figures={[
          { label: "Saved", value: ready ? workflows.length : pending, bar: <Meter share={ready && workflows.length ? 1 : 0} colour="#EB5E3D" />, onClick: () => setFilter("All") },
          { label: "Active", value: ready ? active : pending, bar: <Meter share={ready && workflows.length ? active / workflows.length : 0} />, onClick: () => setFilter("Active") },
          { label: "Steps", value: ready ? steps : pending, bar: <Meter share={ready && steps ? 1 : 0} colour="#E8B45C" /> },
        ]}
      >
        {latest ? (
          <HeroText title={latest.name || "Unnamed workflow"} text={`Last changed ${shortDate(changedAt(latest))}. Pick up where you left off.`}>
            <button type="button" onClick={() => open(latest._id)} className={primary}>
              Continue editing
              <ArrowRightIcon aria-hidden="true" className="h-4 w-4" />
            </button>
          </HeroText>
        ) : (
          <HeroText title="Your automations" text="Active workflows are waiting on a schedule, a webhook or new email." />
        )}
      </Hero>

      {load === "loading" && <div className="mt-5"><Loading>Loading your workflows…</Loading></div>}

      {load === "error" && (
        <div className="mt-5">
          <Empty alert icon={ExclamationTriangleIcon} title="Your workflows could not be loaded" text="Check your connection and try again.">
            <button type="button" onClick={() => { setLoad("loading"); refresh() }} className={secondary}>Try again</button>
          </Empty>
        </div>
      )}

      {ready && workflows.length === 0 && (
        <div className="mt-5">
          <Empty icon={RectangleStackIcon} title="No workflows yet" text="Start with an empty canvas, or begin from a template and change it.">
            <button type="button" onClick={create} className={primary}>
              <PlusIcon aria-hidden="true" className="h-4 w-4 stroke-[2.5]" />
              New workflow
            </button>
            <Link href="/templates" className={secondary}>Browse templates</Link>
          </Empty>
        </div>
      )}

      {ready && workflows.length > 0 && (
        <>
          <Toolbar>
            <Segmented label="Filter by status" options={FILTERS} value={filter} onChange={setFilter} />
            <SearchBox label="Search workflows" value={query} onChange={setQuery} />
          </Toolbar>

          {shown.length === 0 ? (
            <Empty icon={RectangleStackIcon} title="No workflow matches that" text="Try another word, or show everything again.">
              <button type="button" onClick={() => { setQuery(""); setFilter("All") }} className={secondary}>Show all</button>
            </Empty>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {shown.map((workflow) => (
                <WorkflowCard
                  key={workflow._id}
                  workflow={workflow}
                  onOpen={() => open(workflow._id)}
                  onDelete={() => setRemoving(workflow)}
                />
              ))}
              <li>
                <button
                  type="button"
                  onClick={create}
                  className="flex h-full min-h-[180px] w-full cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-[#D9CCBD] text-sm font-semibold text-[#736357] transition-colors hover:border-[#EB5E3D] hover:bg-white hover:text-[#241812]"
                >
                  <span aria-hidden="true" className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-[#EB5E3D] shadow-sm">
                    <PlusIcon className="h-5 w-5 stroke-[2.5]" />
                  </span>
                  New workflow
                </button>
              </li>
            </ul>
          )}
        </>
      )}

      {replaceDraft && (
        <ConfirmDialog
          title="Discard unsaved changes?"
          text="Switching workflows will replace the draft in this tab."
          action="Discard changes"
          onConfirm={() => { setReplaceDraft(null); return replaceDraft() }}
          onClose={() => setReplaceDraft(null)}
        />
      )}
      {removing && (
        <ConfirmDialog
          title={`Delete "${removing.name || "Unnamed workflow"}"?`}
          text="The workflow and its schedules are removed. This cannot be undone."
          action="Delete workflow"
          onConfirm={remove}
          onClose={() => setRemoving(null)}
        />
      )}
    </PageBody>
  )
}

function WorkflowCard({ workflow, onOpen, onDelete }) {
  const count = workflow.nodes?.length || 0
  const name = workflow.name || "Unnamed workflow"
  const warnings = stepWarnings(workflow.nodes)

  return (
    <li className={`group relative flex flex-col overflow-hidden transition-all hover:-translate-y-0.5 hover:border-[#CDBBA6] ${surface}`}>
      <FlowPreview nodes={workflow.nodes} />
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-3">
          <h2 className="min-w-0 text-[15px] font-bold leading-snug text-[#241812]">
            {/* Stretched over the whole card, so clicking anywhere opens it */}
            <button type="button" onClick={onOpen} className="cursor-pointer break-words text-left after:absolute after:inset-0">
              {name}
            </button>
          </h2>
          <Pill tone={isActive(workflow) ? "good" : "muted"}>{isActive(workflow) ? "Active" : "Idle"}</Pill>
        </div>
        <p className="mt-1.5 text-xs font-medium text-[#8A7C72]">
          {count} {count === 1 ? "step" : "steps"} · Changed {shortDate(changedAt(workflow))}
        </p>
        {warnings.map((warning) => (
          <p key={warning} className="mt-2.5 flex items-center gap-1.5 text-xs font-semibold text-[#8A5A0B]">
            <ExclamationTriangleIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
            {warning}
          </p>
        ))}
        <div className="mt-auto flex items-center justify-between pt-4">
          <span aria-hidden="true" className="flex items-center gap-1.5 text-[13px] font-semibold text-[#C2441F]">
            Open
            <ArrowRightIcon className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
          </span>
          <button
            type="button"
            onClick={onDelete}
            aria-label={`Delete ${name}`}
            title="Delete"
            className="relative z-10 cursor-pointer rounded-lg border border-transparent p-2 text-[#8A7C72] transition-colors hover:border-[#F0C4BC] hover:bg-[#FDF1EF] hover:text-[#C2441F]"
          >
            <TrashIcon className="h-4 w-4" />
          </button>
        </div>
      </div>
    </li>
  )
}
