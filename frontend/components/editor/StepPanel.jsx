"use client"

/**
 * The settings of the selected step, beside the canvas (a sheet from the bottom on phones).
 * Changes apply straight away, and the top bar then shows the workflow as unsaved.
 */

import { useEffect, useState } from "react"
import {
  CheckCircleIcon,
  DocumentDuplicateIcon,
  ExclamationTriangleIcon,
  MinusCircleIcon,
  TrashIcon,
  XCircleIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline"
import { useFlowStore } from "../../stores/flowStore"
import { nodeType, stepWarning } from "../../lib/nodeTypes"
import StepForm from "./stepForms"
import { Note } from "./fields"
import { resultState } from "./runResult"

const RESULT_STYLE = {
  done: ["text-[#1F7A69]", CheckCircleIcon],
  error: ["text-[#C2441F]", XCircleIcon],
  skipped: ["text-[#8A7C72]", MinusCircleIcon],
}

export default function StepPanel({ isMobile }) {
  const editingStepId = useFlowStore((state) => state.editingStepId)
  const step = useFlowStore((state) => state.nodes.find((node) => node.id === state.editingStepId))
  const output = useFlowStore((state) => state.lastRun?.results?.[state.editingStepId])
  const { setEditingStep, updateNodeData, removeNode, duplicateNode, setNodes } = useFlowStore.getState()

  // Escape closes it, unless focus is in a field
  useEffect(() => {
    if (!editingStepId) return
    const onKey = (event) => {
      if (event.key !== "Escape") return
      if (event.target.closest?.("input, textarea, select")) event.target.blur()
      else setEditingStep(null)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [editingStepId, setEditingStep])

  if (!step) return null

  const { label: kindLabel, icon: Icon, colour } = nodeType(step.type)
  const warning = stepWarning(step.type)
  const result = resultState(output)
  const set = (changes) => updateNodeData(step.id, changes)

  const duplicate = () => {
    const copyId = duplicateNode(step.id)
    if (copyId) setEditingStep(copyId)
  }

  const remove = () => {
    removeNode(step.id)
    // Leave nothing selected, so Delete on the keyboard does not take another step
    setNodes(useFlowStore.getState().nodes.map((node) => ({ ...node, selected: false })))
  }

  return (
    <aside
      aria-label={`${step.data?.label || kindLabel} settings`}
      className={
        isMobile
          ? "settings-sheet absolute inset-2 z-[45] flex flex-col overflow-hidden rounded-2xl border border-[#E5DCD0] bg-white shadow-[0_-20px_50px_-24px_rgba(36,24,18,0.5)]"
          : "settings-side flex w-[380px] shrink-0 flex-col border-l border-[#E5DCD0] bg-white"
      }
    >
      <header className="flex shrink-0 items-start gap-3 border-b border-[#EFE8DF] p-3 min-[901px]:p-4">
        <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-sm" style={{ backgroundColor: colour }}>
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold text-[#8A7C72]">{kindLabel}</p>
          <input
            value={step.data?.label ?? ""}
            onChange={(event) => set({ label: event.target.value })}
            placeholder={kindLabel}
            aria-label="Step name"
            maxLength={80}
            className="auth-field -ml-1.5 w-full rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-base font-bold text-[#241812] outline-none hover:border-[#E5DCD0] focus:border-[#EB5E3D] focus:bg-white focus:ring-4 focus:ring-[#EB5E3D]/15"
          />
        </div>
        <button type="button" onClick={() => setEditingStep(null)} aria-label="Close step settings" className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-lg text-[#8A7C72] hover:bg-[#F6F1EA] hover:text-[#241812] min-[901px]:size-8">
          <XMarkIcon className="h-5 w-5" />
        </button>
      </header>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        {warning && (
          <Note tone="warn">
            <span className="flex items-start gap-2">
              <ExclamationTriangleIcon aria-hidden="true" className="mt-px h-4 w-4 shrink-0" />
              {warning}. You can keep it in the workflow, but it will not do anything when the workflow runs.
            </span>
          </Note>
        )}

        <StepForm key={step.id} step={step} set={set} />

        {result && <LastRun key={`${step.id}-${output}`} result={result} />}
      </div>

      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-1 border-t border-[#EFE8DF] bg-[#FCFAF7] px-2 py-1 min-[901px]:gap-2 min-[901px]:px-4 min-[901px]:py-3">
        <div className="flex gap-1">
          <button type="button" onClick={duplicate} className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-semibold text-[#5F5047] hover:bg-white hover:text-[#241812] min-[901px]:min-h-0">
            <DocumentDuplicateIcon aria-hidden="true" className="h-4 w-4" />
            Duplicate
          </button>
          <button type="button" onClick={remove} className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-semibold text-[#B33A18] hover:bg-[#FDF1EF] min-[901px]:min-h-0">
            <TrashIcon aria-hidden="true" className="h-4 w-4" />
            Delete
          </button>
        </div>
        <button
          type="button"
          onClick={() => setEditingStep(null)}
          className="min-h-11 cursor-pointer rounded-lg border border-[#241812] bg-[#241812] px-4 py-1.5 text-[13px] font-semibold text-white hover:bg-[#3A2A21] min-[901px]:min-h-0"
        >
          Done
        </button>
      </footer>
    </aside>
  )
}

function LastRun({ result }) {
  const [expanded, setExpanded] = useState(false)
  const [tone, ResultIcon] = RESULT_STYLE[result.state]
  const long = result.text.length > 280 || result.text.split("\n").length > 6
  return (
    <section aria-label="Last run" className="border-t border-[#EFE8DF] pt-4">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-[13px] font-semibold text-[#241812]">Last run</h3>
        <span className={`flex items-center gap-1 text-xs font-semibold ${tone}`}>
          <ResultIcon aria-hidden="true" className="h-4 w-4" />
          {result.label}
        </span>
      </div>
      <div className={`rounded-lg px-3 py-2 ${result.state === "error" ? "bg-[#FDF1EF]" : "bg-[#F6F1EA]"}`}>
        <pre className={`whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-[#3D2E26] ${long && !expanded ? "line-clamp-6" : ""}`}>{result.text}</pre>
      </div>
      {long && (
        <button type="button" onClick={() => setExpanded(!expanded)} aria-expanded={expanded} className="mt-1.5 cursor-pointer text-xs font-semibold text-[#C2441F] hover:underline">
          {expanded ? "Show less" : "Show all"}
        </button>
      )}
    </section>
  )
}
