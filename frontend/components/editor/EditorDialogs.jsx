"use client"

/** The pop-ups opened from the editor's top bar. */

import { useState } from "react"
import Link from "next/link"
import { CheckIcon, FolderOpenIcon, MagnifyingGlassIcon, PlusIcon } from "@heroicons/react/24/outline"
import Modal from "../shell/Modal"
import { Pill, Spinner, primary, secondary } from "../shell/ui"
import { Field } from "../auth/fields"
import { nodeType } from "../../lib/nodeTypes"
import { serverDate, shortDate } from "../../lib/dates"

/** Name a workflow that has not been saved before. */
export function SaveDialog({ initialName = "", copy, onSave, onClose }) {
  const [name, setName] = useState(initialName)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const submit = async (event) => {
    event.preventDefault()
    if (!name.trim() || busy) return
    setBusy(true)
    setError("")
    const result = await onSave(name.trim())
    if (!result.success) {
      setBusy(false)
      setError(result.error || "Could not save the workflow")
    }
  }

  return (
    <Modal
      title={copy ? "Save a copy" : "Save workflow"}
      description={copy ? "The copy is saved as a new workflow and opened here." : "Give it a name you will recognise later."}
      icon={<CheckIcon className="h-5 w-5 stroke-[2.5]" />}
      locked={busy}
      onClose={onClose}
    >
      <form id="save-workflow" onSubmit={submit} noValidate className="space-y-4">
        <Field
          label="Workflow name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={120}
          placeholder="For example: Daily sales summary"
          invalid={Boolean(error)}
          hint={error && <p role="alert" className="mt-1.5 text-xs text-[#C2441F]">{error}</p>}
        />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className={secondary}>Cancel</button>
          <button type="submit" disabled={!name.trim() || busy} className={primary}>
            {busy && <Spinner />}
            {busy ? "Saving…" : copy ? "Save copy" : "Save"}
          </button>
        </div>
      </form>
    </Modal>
  )
}

/** Pick a saved workflow to open on the canvas. */
export function OpenDialog({ workflows, currentId, onOpen, onNew, onClose }) {
  const [query, setQuery] = useState("")
  const [opening, setOpening] = useState(null)
  const search = query.trim().toLowerCase()
  const changed = (workflow) => serverDate(workflow.updated_at || workflow.created_at)
  const shown = [...workflows]
    .sort((a, b) => (changed(b) || 0) - (changed(a) || 0))
    .filter((workflow) => (workflow.name || "").toLowerCase().includes(search))

  const open = async (workflow) => {
    setOpening(workflow._id)
    const done = await onOpen(workflow)
    if (!done) setOpening(null)
  }

  return (
    <Modal
      title="Open a workflow"
      icon={<FolderOpenIcon className="h-5 w-5" />}
      onClose={onClose}
      width="max-w-[520px]"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <Link href="/workflows" className="text-[13px] font-semibold text-[#C2441F] underline-offset-4 hover:underline">
            Manage all workflows
          </Link>
          <button type="button" onClick={onNew} className={secondary}>
            <PlusIcon aria-hidden="true" className="h-4 w-4 stroke-[2.5]" />
            New workflow
          </button>
        </div>
      }
    >
      {workflows.length > 0 && (
        <label className="relative mb-3 block">
          <span className="sr-only">Search workflows</span>
          <MagnifyingGlassIcon aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A7C72]" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search workflows"
            className="auth-field w-full rounded-xl border border-[#E0D6CA] bg-[#FCFAF7] py-2.5 pl-9 pr-3 text-base text-[#241812] outline-none placeholder:text-[#A89C94] focus:border-[#EB5E3D] focus:bg-white focus:ring-4 focus:ring-[#EB5E3D]/15 sm:text-sm"
          />
        </label>
      )}

      {workflows.length === 0 && (
        <p className="rounded-xl border border-dashed border-[#D9CCBD] px-4 py-10 text-center text-[13px] text-[#736357]">
          You have not saved any workflows yet.
        </p>
      )}
      {workflows.length > 0 && shown.length === 0 && (
        <p className="px-4 py-8 text-center text-[13px] text-[#736357]">No workflow matches that.</p>
      )}

      <ul className="space-y-1.5">
        {shown.map((workflow) => {
          const current = workflow._id === currentId
          const nodes = workflow.nodes || []
          const live = workflow.status === "active" || workflow.is_active
          return (
            <li key={workflow._id}>
              <button
                type="button"
                onClick={() => open(workflow)}
                disabled={Boolean(opening)}
                aria-current={current || undefined}
                className={`flex w-full cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors disabled:cursor-wait ${
                  current ? "border-[#EB5E3D] bg-[#FDF6F3]" : "border-[#EFE8DF] hover:border-[#CDBBA6] hover:bg-[#FCFAF7]"
                }`}
              >
                <span aria-hidden="true" className="hidden shrink-0 -space-x-1.5 min-[420px]:flex">
                  {nodes.slice(0, 3).map((node, i) => {
                    const { icon: Icon, colour } = nodeType(node.type)
                    return (
                      <span key={node.id || i} className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#E5DCD0] bg-white" style={{ color: colour }}>
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                    )
                  })}
                  {nodes.length === 0 && <span className="h-7 w-7 rounded-lg border border-dashed border-[#D9CCBD]" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-[#241812]">{workflow.name || "Unnamed workflow"}</span>
                  <span className="block text-xs text-[#8A7C72]">
                    {nodes.length} {nodes.length === 1 ? "step" : "steps"} · {shortDate(changed(workflow))}
                    {current && " · Open now"}
                  </span>
                </span>
                {opening === workflow._id ? <Spinner className="h-4 w-4 text-[#EB5E3D]" /> : live && <Pill tone="good">Live</Pill>}
              </button>
            </li>
          )
        })}
      </ul>
    </Modal>
  )
}

/** Shown when Run is pressed on a workflow with Google steps but no Google connection. */
export function GoogleSetupDialog({ steps, unsaved, onConnect, onClose }) {
  return (
    <Modal
      title="Connect Google to run this"
      description="These steps work on your own Google account, so it needs to be connected once."
      icon={<GoogleMark />}
      tone="plain"
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className={secondary}>Not now</button>
          <button type="button" data-autofocus onClick={onConnect} className={primary}>Go to Google settings</button>
        </>
      }
    >
      <p className="mb-2 text-xs font-semibold text-[#5F5047]">Steps that need Google</p>
      <ul className="flex flex-wrap gap-1.5">
        {steps.map((step) => {
          const { icon: Icon, colour } = nodeType(step.type)
          return (
            <li key={step.id} className="flex items-center gap-1.5 rounded-lg border border-[#E5DCD0] bg-[#FCFAF7] px-2 py-1 text-xs font-semibold text-[#241812]">
              <Icon aria-hidden="true" className="h-3.5 w-3.5" style={{ color: colour }} />
              {step.label}
            </li>
          )
        })}
      </ul>
      {unsaved && (
        <p className="mt-4 rounded-xl border border-[#EEDDB8] bg-[#FDF7EA] px-3.5 py-2.5 text-[13px] leading-relaxed text-[#6F4A0B]">
          Save your workflow first. Connecting takes you to Google&apos;s page, and unsaved changes would be lost.
        </p>
      )}
    </Modal>
  )
}

function GoogleMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" className="h-6 w-6">
      <path fill="#4285F4" d="M45.1 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h11.8c-.5 2.8-2.1 5.1-4.4 6.7v5.5h7.1c4.2-3.8 6.6-9.5 6.6-16.2z" />
      <path fill="#34A853" d="M24 46c5.9 0 10.9-2 14.5-5.3l-7.1-5.5c-2 1.3-4.5 2.1-7.4 2.1-5.7 0-10.5-3.8-12.3-9H4.4v5.7C8 41.1 15.4 46 24 46z" />
      <path fill="#FBBC05" d="M11.7 28.3c-.4-1.3-.7-2.8-.7-4.3s.3-3 .7-4.3V14H4.4C2.9 17 2 20.4 2 24s.9 7 2.4 10z" />
      <path fill="#EA4335" d="M24 10.7c3.2 0 6.1 1.1 8.4 3.3l6.3-6.3C34.9 4.1 29.9 2 24 2 15.4 2 8 6.9 4.4 14l7.3 5.7c1.8-5.2 6.6-9 12.3-9z" />
    </svg>
  )
}
