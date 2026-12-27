"use client"

/**
 * The editor's top bar: the workflow's name and save state on the left, the actions on the
 * right. Saving updates the open workflow in place; only a new or copied workflow is created.
 */

import { useCallback, useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { PanelLeftClose, PanelLeftOpen } from "lucide-react"
import {
  CheckIcon,
  DocumentDuplicateIcon,
  EllipsisHorizontalIcon,
  FolderOpenIcon,
  PencilIcon,
  PlayIcon,
  PlusIcon,
  StopCircleIcon,
  StopIcon,
  TrashIcon,
} from "@heroicons/react/24/outline"
import { useEditorField, useFlowStore } from "../stores/flowStore"
import { useNotify } from "./shell/AppShell"
import ConfirmDialog from "./shell/ConfirmDialog"
import { Spinner } from "./shell/ui"
import { GoogleSetupDialog, OpenDialog, SaveDialog } from "./editor/EditorDialogs"
import { hasUnfinishedInput, runSummary, savedAgo, signature } from "./editor/workflowState"
import { nodeType } from "../lib/nodeTypes"

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "https://autoflow-f6hga9djg0a5b4fj.uaenorth-01.azurewebsites.net"

// Steps that act on the user's own Google account
const GOOGLE_STEPS = new Set(["gmail_trigger", "email", "google_sheets", "file_upload"])

const iconButton =
  "flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-transparent text-[#5F5047] transition-colors hover:border-[#E5DCD0] hover:bg-[#F6F1EA] hover:text-[#241812] disabled:cursor-not-allowed disabled:opacity-40"
const barButton =
  "inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3.5 text-[13px] font-semibold transition-colors disabled:cursor-not-allowed"
const quiet = `${barButton} border-[#E0D6CA] bg-white text-[#241812] enabled:hover:border-[#241812] disabled:opacity-50`
const run = `${barButton} border-[#EB5E3D] bg-[#EB5E3D] text-white enabled:hover:border-[#D94F2F] enabled:hover:bg-[#D94F2F] disabled:opacity-60`
const stop = `${barButton} border-[#F0C4BC] bg-[#FDF1EF] text-[#B33A18] enabled:hover:border-[#C2441F] disabled:opacity-60`

export default function WorkflowControls({ agent = false, runBlocked = false, onRunningChange, nodeSidebarCollapsed = false, onToggleNodeSidebar = () => {} }) {
  const router = useRouter()
  const notify = useNotify()
  const nodes = useFlowStore((state) => state.nodes)
  const edges = useFlowStore((state) => state.edges)
  const savedWorkflows = useFlowStore((state) => state.savedWorkflows)
  const currentWorkflowId = useFlowStore((state) => state.currentWorkflowId)
  const workflowStatus = useFlowStore((state) => state.workflowStatus)
  const activeWorkflowKey = useFlowStore((state) => state.activeWorkflowKey)
  const { setLastRun, applyWorkflowActivity, setActiveWorkflowKey, updateNodeData, saveWorkflow, updateWorkflow, loadWorkflows, loadWorkflow, deleteWorkflow, newWorkflow, setWorkflowStatus, checkWorkflowStatus, cancelWorkflowRun } =
    useFlowStore.getState()

  const [dialog, setDialog] = useState(null) // which pop-up is open, with what it needs
  const [saving, setSaving] = useState(false)
  const [running, setRunning] = useEditorField("running")
  useEffect(() => { onRunningChange?.(running) }, [running, onRunningChange])
  const [draftName, setDraftName] = useEditorField("draftName") // a name typed before the first save
  const [editingName, setEditingName] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const menu = useRef(null)

  useEffect(() => { loadWorkflows() }, [loadWorkflows])
  useEffect(() => {
    const key = activeWorkflowKey || currentWorkflowId
    if (!key) return
    const controller = new AbortController()
    const refresh = () => checkWorkflowStatus(key, controller.signal)
    refresh()
    const timer = workflowStatus === "active" ? setInterval(refresh, 5_000) : null
    return () => {
      controller.abort()
      if (timer) clearInterval(timer)
    }
  }, [activeWorkflowKey, currentWorkflowId, workflowStatus, checkWorkflowStatus])

  // Keeps "Saved 5 min ago" current
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])

  const stored = savedWorkflows.find((workflow) => workflow._id === currentWorkflowId)
  const name = stored?.name || draftName || "Untitled workflow"
  const live = workflowStatus === "active"
  const busy = running || workflowStatus === "running"
  // An opened workflow is unsaved once the canvas differs from what is stored; a new one, once it has steps
  const dirty = currentWorkflowId
    ? Boolean(stored) && signature(nodes, edges) !== signature(stored.nodes, stored.edges)
    : nodes.length > 0
  const unfinished = useFlowStore(state => hasUnfinishedInput(state.editor))
  const scheduleNodes = nodes.filter((node) => node.type === "schedule")

  // Warn before the tab is closed with unsaved work
  useEffect(() => {
    if (!dirty) return
    const warn = (event) => { event.preventDefault(); event.returnValue = "" }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty])

  useEffect(() => {
    if (!menuOpen) return
    const close = (event) => {
      if (event.type === "keydown" ? event.key === "Escape" : !menu.current?.contains(event.target)) setMenuOpen(false)
    }
    document.addEventListener("pointerdown", close)
    document.addEventListener("keydown", close)
    return () => {
      document.removeEventListener("pointerdown", close)
      document.removeEventListener("keydown", close)
    }
  }, [menuOpen])

  // ── Saving ───────────────────────────────────────────────────────────────
  const createWorkflow = async (newName) => {
    const result = await saveWorkflow(newName)
    if (result.success) {
      setDraftName("")
      setDialog(null)
      notify("Workflow saved")
    }
    return result
  }

  const save = useCallback(async () => {
    // Ctrl+S also lands here, so an unchanged or empty workflow is left alone
    if (saving || nodes.length === 0 || (currentWorkflowId && !dirty)) return
    if (!currentWorkflowId) {
      if (draftName.trim()) {
        setSaving(true)
        const result = await createWorkflow(draftName.trim())
        setSaving(false)
        if (!result.success) notify(result.error, "error")
      } else {
        setDialog({ kind: "save" })
      }
      return
    }
    setSaving(true)
    const result = await updateWorkflow()
    setSaving(false)
    if (result.success) notify("Changes saved")
    else notify(result.error, "error")
  }, [saving, nodes.length, currentWorkflowId, dirty, draftName]) // eslint-disable-line react-hooks/exhaustive-deps

  // Ctrl+S / Cmd+S saves instead of downloading the page
  useEffect(() => {
    const onKey = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault()
        save()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [save])

  const rename = async (value) => {
    setEditingName(false)
    const next = value.trim().slice(0, 120)
    if (!next || next === name) return
    if (!currentWorkflowId) {
      setDraftName(next)
      return
    }
    // Send what is stored, so renaming does not also save half-finished canvas changes
    const result = await updateWorkflow({ name: next, nodes: stored?.nodes || [], edges: stored?.edges || [] })
    if (result.success) notify("Workflow renamed")
    else notify(result.error, "error")
  }

  // ── Switching workflows ──────────────────────────────────────────────────
  const unlessUnsaved = (action, what) => {
    if (dirty || unfinished) setDialog({ kind: "discard", then: action, what })
    else action()
  }

  const startNew = () => {
    newWorkflow()
    setDraftName("")
    setDialog(null)
  }

  const openWorkflow = async (workflow) => {
    if (workflow._id === currentWorkflowId) {
      setDialog(null)
      return true
    }
    const proceed = async () => {
      const result = await loadWorkflow(workflow._id)
      if (!result.success) {
        notify(result.error || "Could not open the workflow", "error")
        return false
      }
      setDraftName("")
      setDialog(null)
      return true
    }
    if (dirty || unfinished) {
      setDialog({ kind: "discard", then: proceed, what: `open "${workflow.name || "Unnamed workflow"}"` })
      return true
    }
    return proceed()
  }

  const removeWorkflow = async () => {
    const result = await deleteWorkflow(currentWorkflowId)
    setDialog(null)
    if (result.success) notify("Workflow deleted")
    else notify(result.error, "error")
  }

  // ── Running ──────────────────────────────────────────────────────────────
  const startRun = async () => {
    if (runBlocked || busy) return
    if (nodes.length === 0) {
      notify("Add a step before running", "info", { detail: "Drag one in from the left, or describe a workflow below." })
      return
    }
    const token = localStorage.getItem("token")
    if (!token) {
      notify("Please sign in again", "error")
      return
    }

    const canvasActivityId = useFlowStore.getState().canvasActivityId
    const googleSteps = nodes
      .filter((node) => GOOGLE_STEPS.has(node.type))
      .map((node) => ({ id: node.id, type: node.type, label: node.data?.label || nodeType(node.type).label }))
    if (googleSteps.length) {
      let connected = false
      try {
        const response = await fetch(`${API_BASE_URL}/api/user/api-keys`, { headers: { Authorization: `Bearer ${token}` } })
        const keys = (await response.json())?.apiKeys || {}
        connected = Boolean(keys.google_token_json?.isActive || keys.gmail_token_json?.isActive || keys.google?.isActive)
      } catch { /* treated as not connected */ }
      if (!connected) {
        setDialog({ kind: "google", steps: googleSteps })
        return
      }
    }

    if (canvasActivityId !== useFlowStore.getState().canvasActivityId) return
    setRunning(true)
    if (!nodes.some((node) => node.type === "gmail_trigger")) setLastRun(null)
    // Whether the saved workflow had no unsaved edits, so a new webhook address can be saved quietly
    const wasSaved = Boolean(currentWorkflowId) && !dirty
    const started = performance.now()
    try {
      const response = await fetch(`${API_BASE_URL}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ nodes, edges, name, workflow_id: currentWorkflowId || null, canvas_activity_id: canvasActivityId }),
      })
      const result = await response.json()
      if (canvasActivityId !== useFlowStore.getState().canvasActivityId) return
      if (response.status === 409) {
        setActiveWorkflowKey(currentWorkflowId || "current_canvas")
        setWorkflowStatus("active")
        notify("This workflow is already live", "info", { detail: "Stop it first, then run it again." })
      } else if (!response.ok) {
        notify("The run could not start", "error", { detail: String(result.detail || result.error || response.statusText).slice(0, 180) })
      } else {
        const triggered = nodes.some((node) => ["gmail_trigger", "schedule", "webhook"].includes(node.type))
        const nowLive = triggered || result.is_active || result.status === "active"
        setActiveWorkflowKey(nowLive ? currentWorkflowId || "current_canvas" : null)
        setWorkflowStatus(nowLive ? "active" : "idle")
        // Each step shows what it reported, on the canvas and in its settings
        applyWorkflowActivity(result)
        if (!("last_run" in result) && result.message && typeof result.message === "object") setLastRun(result.message)
        // Webhook steps get their secret address from the server
        const addresses = Object.entries(result.webhooks || {})
        for (const [stepId, key] of addresses) {
          const address = new URL(`${API_BASE_URL}/webhook/trigger/${key}`, window.location.origin)
          updateNodeData(stepId, { webhook_url: address.href })
        }
        if (addresses.length && wasSaved) await updateWorkflow()
        const summary = runSummary({ ...result, is_active: nowLive }, (performance.now() - started) / 1000)
        notify(summary.text, summary.type, { detail: summary.detail, action: { label: "See it in Run history", href: "/runs" } })
      }
    } catch (error) {
      notify("The run could not start", "error", { detail: error.message })
    }
    if (canvasActivityId === useFlowStore.getState().canvasActivityId) setRunning(false)
  }

  const stopRun = async () => {
    const result = await cancelWorkflowRun(currentWorkflowId)
    setDialog(null)
    if (result.success) notify("Workflow stopped", "success", { detail: "Its schedules and email listeners are off." })
    else notify(result.error || "Could not stop the workflow", "error")
  }

  const stopSchedules = async () => {
    setMenuOpen(false)
    const token = localStorage.getItem("token")
    let failed = 0
    for (const node of scheduleNodes) {
      try {
        const response = await fetch(
          `${API_BASE_URL}/schedule/stop/scheduled_${node.id}?workflow_id=${currentWorkflowId || "current_canvas"}`,
          { method: "POST", headers: { Authorization: `Bearer ${token}` } },
        )
        const data = await response.json()
        if (!response.ok || data.error) failed += 1
      } catch {
        failed += 1
      }
    }
    await checkWorkflowStatus(currentWorkflowId)
    if (failed === 0) notify("Schedules stopped")
    else notify(`${failed} of ${scheduleNodes.length} schedules could not be stopped`, "error", { detail: "They may not have been running." })
  }

  const menuItems = [
    { label: "Save as a copy", icon: DocumentDuplicateIcon, onClick: () => setDialog({ kind: "copy" }), show: nodes.length > 0 },
    { label: "Stop schedules", icon: StopCircleIcon, onClick: stopSchedules, show: scheduleNodes.length > 0 && !live },
    { label: "Delete workflow", icon: TrashIcon, onClick: () => setDialog({ kind: "delete" }), show: Boolean(currentWorkflowId), danger: true },
  ].filter((item) => item.show)

  const saveState = saving
    ? "Saving…"
    : !currentWorkflowId
      ? nodes.length ? "Not saved yet" : "New workflow"
      : dirty ? "Unsaved changes" : stored ? `Saved ${savedAgo(stored.updated_at, now)}` : "Saved"

  // ── Render ───────────────────────────────────────────────────────────────
  return (
    <div className="flex w-full items-center gap-2 sm:gap-3">
      {/* The step list is a pop-over on phones, opened from the canvas */}
      {!agent && <div className="hidden shrink-0 items-center gap-3 min-[901px]:flex">
        <button
          type="button"
          onClick={onToggleNodeSidebar}
          aria-label={nodeSidebarCollapsed ? "Show the step list" : "Hide the step list"}
          aria-pressed={!nodeSidebarCollapsed}
          title={`${nodeSidebarCollapsed ? "Show" : "Hide"} the step list (Ctrl+B)`}
          className={iconButton}
        >
          {nodeSidebarCollapsed ? <PanelLeftOpen aria-hidden size={19} /> : <PanelLeftClose aria-hidden size={19} />}
        </button>
        <span aria-hidden="true" className="h-6 w-px bg-[#E5DCD0]" />
      </div>}

      {/* Name and save state */}
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          {editingName ? (
            <input
              autoFocus
              defaultValue={stored?.name || draftName}
              placeholder="Name this workflow"
              maxLength={120}
              aria-label="Workflow name"
              onFocus={(event) => event.target.select()}
              onBlur={(event) => rename(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur()
                if (event.key === "Escape") setEditingName(false)
              }}
              className="auth-field h-8 w-full max-w-[320px] rounded-lg border border-[#EB5E3D] bg-white px-2 text-[15px] font-bold text-[#241812] outline-none ring-4 ring-[#EB5E3D]/15"
            />
          ) : (
            <button
              type="button"
              onClick={() => setEditingName(true)}
              title="Rename"
              className="group flex min-w-0 cursor-text items-center gap-1.5 rounded-lg px-2 py-1 -mx-2 text-left hover:bg-[#F6F1EA]"
            >
              <span className={`truncate text-[15px] font-bold ${stored || draftName ? "text-[#241812]" : "text-[#8A7C72]"}`}>{name}</span>
              <PencilIcon aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[#A89C94] opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
              <span className="sr-only">(rename)</span>
            </button>
          )}
          {(live || busy) && (
            <span
              role="status"
              className={`hidden shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold sm:inline-flex ${
                live ? "bg-[#E4F4EF] text-[#1F7A69]" : "bg-[#FCEAE6] text-[#B33A18]"
              }`}
            >
              <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${live ? "animate-pulse bg-[#2EA38D]" : "animate-pulse bg-[#EB5E3D]"}`} />
              {live ? "Live" : "Running"}
            </span>
          )}
        </div>
        <p className="flex items-center gap-1.5 truncate text-[11px] font-medium text-[#8A7C72]">
          {dirty && !saving && <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#DDA449]" />}
          {live && <span className="text-[#1F7A69] sm:hidden">Live · </span>}
          {saveState}
        </p>
      </div>

      {/* Actions */}
      <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
        <button type="button" onClick={() => setDialog({ kind: "open" })} aria-label="Open a workflow" title="Open a workflow" className={`${quiet} max-lg:w-9 max-lg:px-0`}>
          <FolderOpenIcon aria-hidden="true" className="h-4 w-4" />
          <span className="hidden lg:inline">Open</span>
        </button>
        <button type="button" onClick={() => unlessUnsaved(startNew, "start a new workflow")} aria-label="New workflow" title="New workflow" className={`${iconButton} max-sm:hidden`}>
          <PlusIcon className="h-[18px] w-[18px]" />
        </button>

        <div ref={menu} className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen(!menuOpen)}
            aria-label="More actions"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            title="More actions"
            disabled={menuItems.length === 0 && !menuOpen}
            className={iconButton}
          >
            <EllipsisHorizontalIcon className="h-5 w-5" />
          </button>
          {menuOpen && (
            <div role="menu" className="settings-enter absolute right-0 top-11 z-50 w-56 overflow-hidden rounded-xl border border-[#E5DCD0] bg-white p-1 shadow-[0_18px_40px_-18px_rgba(36,24,18,0.45)]">
              <button role="menuitem" type="button" onClick={() => { setMenuOpen(false); unlessUnsaved(startNew, "start a new workflow") }} className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium text-[#241812] hover:bg-[#F6F1EA] sm:hidden">
                <PlusIcon aria-hidden="true" className="h-4 w-4 text-[#8A7C72]" />
                New workflow
              </button>
              {menuItems.map(({ label, icon: Icon, onClick, danger }) => (
                <button
                  key={label}
                  role="menuitem"
                  type="button"
                  onClick={() => { setMenuOpen(false); onClick() }}
                  className={`flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium hover:bg-[#F6F1EA] ${danger ? "text-[#B33A18]" : "text-[#241812]"}`}
                >
                  <Icon aria-hidden="true" className={`h-4 w-4 ${danger ? "" : "text-[#8A7C72]"}`} />
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>

        <span aria-hidden="true" className="mx-0.5 hidden h-6 w-px bg-[#E5DCD0] sm:block" />

        <button
          type="button"
          onClick={save}
          disabled={saving || (!dirty && Boolean(currentWorkflowId)) || nodes.length === 0}
          aria-label={dirty || !currentWorkflowId ? "Save" : "Saved"}
          title="Save (Ctrl+S)"
          className={`${quiet} max-sm:w-9 max-sm:px-0`}
        >
          {saving ? <Spinner /> : <CheckIcon aria-hidden="true" className="h-4 w-4 stroke-[2.2]" />}
          <span className="hidden sm:inline">{saving ? "Saving…" : currentWorkflowId && !dirty ? "Saved" : "Save"}</span>
        </button>

        {live ? (
          <button type="button" onClick={() => setDialog({ kind: "stop" })} aria-label="Stop" className={`${stop} max-sm:w-9 max-sm:px-0`}>
            <StopIcon aria-hidden="true" className="h-4 w-4" />
            <span className="hidden sm:inline">Stop</span>
          </button>
        ) : (
          <button type="button" onClick={startRun} disabled={busy || runBlocked} aria-label={busy ? "Running" : "Run"} className={`${run} max-sm:w-9 max-sm:px-0`}>
            {busy ? <Spinner /> : <PlayIcon aria-hidden="true" className="h-4 w-4" />}
            <span className="hidden sm:inline">{busy ? "Running…" : "Run"}</span>
          </button>
        )}
      </div>

      {/* Pop-ups */}
      {(dialog?.kind === "save" || dialog?.kind === "copy") && (
        <SaveDialog
          copy={dialog.kind === "copy"}
          initialName={dialog.kind === "copy" ? `${name} (copy)` : draftName}
          onSave={createWorkflow}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "open" && (
        <OpenDialog
          workflows={savedWorkflows}
          currentId={currentWorkflowId}
          onOpen={openWorkflow}
          onNew={() => unlessUnsaved(startNew, "start a new workflow")}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "google" && (
        <GoogleSetupDialog
          steps={dialog.steps}
          unsaved={dirty}
          onConnect={() => router.push("/settings?tab=api")}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "discard" && (
        <ConfirmDialog
          title="Discard unsaved changes?"
          text={`Your latest changes to "${name}" are not saved. They are lost if you ${dialog.what}.`}
          action="Discard changes"
          onConfirm={async () => { setDialog(null); await dialog.then() }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "stop" && (
        <ConfirmDialog
          title="Stop this workflow?"
          text="Its schedules and email listeners turn off. You can run it again at any time."
          action="Stop workflow"
          icon={<StopIcon className="h-5 w-5" />}
          onConfirm={stopRun}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "delete" && (
        <ConfirmDialog
          title={`Delete "${name}"?`}
          text="The workflow and its schedules are removed and the canvas is cleared. This cannot be undone."
          action="Delete workflow"
          onConfirm={removeWorkflow}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  )
}
