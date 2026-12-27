/** Helpers for the editor's top bar: change detection, save times and run summaries. */

import { serverDate } from "../../lib/dates"

/**
 * What a workflow amounts to, ignoring what the canvas adds while you work
 * (selection, size, edge styling). Two equal signatures mean nothing to save.
 */
export function signature(nodes = [], edges = []) {
  return JSON.stringify([
    nodes.map(({ id, type, data, position }) => [
      id,
      type,
      data || {},
      position ? [Math.round(position.x), Math.round(position.y)] : null,
    ]),
    edges.map(({ source, target, sourceHandle, targetHandle }) => [source, target, sourceHandle || null, targetHandle || null]),
  ])
}

export function hasUnfinishedInput(editor) {
  return Boolean(editor.prompt || editor.pendingWorkflow || editor.isGenerating || editor.answer || editor.draftName)
}

/** "just now", "5 min ago", "3 h ago" or the date. */
export function savedAgo(value, now = Date.now()) {
  const date = serverDate(value)
  if (!date) return ""
  const minutes = Math.floor((now - date.getTime()) / 60_000)
  if (minutes < 1) return "just now"
  if (minutes < 60) return `${minutes} min ago`
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short" })
}

/** Turn the /run response into one message for the person who pressed Run. */
export function runSummary(result, seconds) {
  if (result?.error) {
    return { type: "error", text: "The run failed", detail: String(result.error).slice(0, 180) }
  }
  const outputs = Object.values(result?.message && typeof result.message === "object" ? result.message : {})
  const errors = outputs.filter((value) => typeof value === "string" && /^error/i.test(value))
  if (result?.is_active || result?.status === "active") {
    if (errors.length) {
      return {
        type: "error",
        text: `Live, but the first run had ${errors.length === 1 ? "an error" : `${errors.length} errors`}`,
        detail: errors[0].slice(0, 180),
      }
    }
    if (result.gmail_check?.status === "no_new" && !result.last_run) {
      return { type: "info", text: "Gmail checked", detail: "No new matching email. AutoFlow is still listening." }
    }
    if (["error", "disconnected"].includes(result.gmail_check?.status)) {
      return { type: "error", text: "Gmail check failed", detail: "Check your Google connection in Settings." }
    }
    return {
      type: "info",
      text: "Your workflow is live",
      detail: "It keeps running in the background (on its schedule, when new email arrives, or when its webhook address is called) until you stop it.",
    }
  }
  const done = outputs.filter((value) => !(typeof value === "string" && /^(error|skipped)/i.test(value))).length
  const time = seconds < 1 ? "under a second" : `${seconds.toFixed(1)} s`
  if (errors.length) {
    return {
      type: "error",
      text: `Run finished with ${errors.length} ${errors.length === 1 ? "error" : "errors"}`,
      detail: errors[0].slice(0, 180),
    }
  }
  return { type: "success", text: "Run finished", detail: `${done} ${done === 1 ? "step" : "steps"} done in ${time}.` }
}
