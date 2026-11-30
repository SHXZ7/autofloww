"use client"

/**
 * A step on the canvas. Its settings open in the side panel (components/editor/StepPanel).
 * After a run it shows how the step went.
 */

import { Handle, Position } from "reactflow"
import {
  CheckCircleIcon,
  Cog6ToothIcon,
  ExclamationTriangleIcon,
  MinusCircleIcon,
  XCircleIcon,
} from "@heroicons/react/24/outline"
import { useFlowStore } from "../stores/flowStore"
import { nodeType as describeType, stepSummary, stepWarning } from "../lib/nodeTypes"
import { resultState } from "./editor/runResult"

const RESULT = {
  done: ["border-[#BFE3D9] bg-[#E4F4EF] text-[#1F6A5A]", CheckCircleIcon],
  error: ["border-[#F0C4BC] bg-[#FDF1EF] text-[#9F2A16]", XCircleIcon],
  skipped: ["border-[#EFE8DF] bg-[#FCFAF7] text-[#736357]", MinusCircleIcon],
}

/** Steps saved by older versions can lack a type; their settings give it away. */
function guessType(data = {}) {
  if (data.model !== undefined) return "gpt"
  if (data.cron !== undefined) return "schedule"
  if (data.spreadsheet_id !== undefined) return "google_sheets"
  if (data.subject !== undefined || data.body !== undefined) return "email"
  if (data.webhook_url !== undefined && data.method !== undefined) return "webhook"
  if (data.webhook_url !== undefined && data.username !== undefined) return "discord"
  if (data.query !== undefined && data.label_filter !== undefined) return "gmail_trigger"
  if (data.prompt !== undefined && data.provider !== undefined) return "image_generation"
  if (data.supported_types !== undefined || data.file_path !== undefined) return "document_parser"
  if (data.title !== undefined && data.format !== undefined) return "report_generator"
  if (data.platform !== undefined) return "social_media"
  if (data.database_id !== undefined) return "notion"
  if (data.base_id !== undefined) return "airtable"
  if (data.url !== undefined) return "api_action"
  if (data.service !== undefined || data.path !== undefined) return "file_upload"
  if (data.message !== undefined && data.to !== undefined) return "whatsapp"
  return "default"
}

export default function CustomNode({ data = {}, id, type = "", selected = false }) {
  const editing = useFlowStore((state) => state.editingStepId === id)
  const output = useFlowStore((state) => state.lastRun?.results?.[id])
  const setEditingStep = useFlowStore((state) => state.setEditingStep)

  const kind = type && type !== "default" ? type : guessType(data)
  const { label: kindLabel, icon: Icon, colour } = describeType(kind)
  const summary = stepSummary(kind, data)
  const warning = stepWarning(kind)
  const title = data.label || data.name || kindLabel
  const result = resultState(output)
  const firstLine = result?.text.split("\n").find((line) => line.trim()) || ""
  const [resultTone, ResultIcon] = result ? RESULT[result.state] : []

  return (
    <div
      onDoubleClick={() => setEditingStep(id)}
      className={`group relative w-[248px] rounded-2xl border bg-white text-[#241812] transition-shadow ${
        selected || editing
          ? "border-[#EB5E3D] shadow-[0_0_0_4px_rgba(235,94,61,0.15),0_14px_30px_-18px_rgba(36,24,18,0.45)]"
          : "border-[#E5DCD0] shadow-[0_10px_26px_-18px_rgba(36,24,18,0.45)] hover:border-[#CDBBA6]"
      }`}
    >
      <Handle type="target" position={Position.Top} />

      {result && (
        <span
          aria-label={`Last run: ${result.label}`}
          className={`absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white shadow-sm ${
            result.state === "done" ? "bg-[#2EA38D]" : result.state === "error" ? "bg-[#C2441F]" : "bg-[#A89C94]"
          }`}
        >
          <ResultIcon aria-hidden="true" className="h-4 w-4 text-white" />
        </span>
      )}

      <div className="flex items-center gap-3 p-3">
        <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-sm" style={{ backgroundColor: colour }}>
          <Icon className="h-[18px] w-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold leading-tight text-[#8A7C72]">{kindLabel}</p>
          <h3 className="truncate text-[13.5px] font-bold leading-snug" title={title}>{title}</h3>
        </div>
        <button
          type="button"
          onClick={() => setEditingStep(id)}
          aria-label={`Edit ${title}`}
          title="Edit step"
          className={`nodrag shrink-0 cursor-pointer rounded-lg p-1.5 transition-colors hover:bg-[#F6F1EA] hover:text-[#241812] ${editing ? "bg-[#F6F1EA] text-[#EB5E3D]" : "text-[#A89C94]"}`}
        >
          <Cog6ToothIcon className="h-[18px] w-[18px]" />
        </button>
      </div>

      {result ? (
        <p className={`flex items-center gap-1.5 border-t px-3 py-2 text-xs ${resultTone} ${warning ? "" : "rounded-b-2xl"}`} title={result.text}>
          <span className="shrink-0 font-semibold">{result.label}</span>
          {firstLine && result.state !== "skipped" && <span className="truncate opacity-80">· {firstLine.replace(/^error[:\s-]*/i, "")}</span>}
        </p>
      ) : (
        summary && <p className="truncate border-t border-[#EFE8DF] px-3 py-2 text-xs text-[#736357]" title={summary}>{summary}</p>
      )}
      {warning && (
        <p className="flex items-center gap-1.5 rounded-b-2xl border-t border-[#EEDDB8] bg-[#FDF7EA] px-3 py-1.5 text-[11px] font-semibold text-[#8A5A0B]">
          <ExclamationTriangleIcon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          {warning}
        </p>
      )}

      <Handle type="source" position={Position.Bottom} />
    </div>
  )
}
