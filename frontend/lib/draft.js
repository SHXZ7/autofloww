/** Helpers for a workflow the AI drafted, before it is added to the canvas. */

import { nodeType } from "./nodeTypes"

/** A readable name for a step: its own label, unless that only repeats the step type ("WEBHOOK Node"). */
export function stepName(node) {
  const type = node?.type || ""
  const label = String(node?.data?.label || "").replace(/\s+node$/i, "").trim()
  const squash = (text) => text.toLowerCase().replace(/[\s_-]/g, "")
  if (!label || squash(label) === squash(type)) return nodeType(type).label
  return label
}

/** The draft without one step; the steps either side of it are joined up. Null when nothing is left. */
export function removeDraftStep(workflow, stepId) {
  if (!workflow) return null
  const nodes = (workflow.nodes || []).filter((node) => node.id !== stepId)
  if (!nodes.length) return null
  const edges = workflow.edges || []
  const into = edges.filter((edge) => edge.target === stepId)
  const out = edges.filter((edge) => edge.source === stepId)
  const joined = into.flatMap((a) => out.map((b) => ({ id: `e_${a.source}_${b.target}`, source: a.source, target: b.target })))
  return {
    ...workflow,
    nodes,
    edges: [...edges.filter((edge) => edge.source !== stepId && edge.target !== stepId), ...joined],
    requiredInputs: (workflow.requiredInputs || []).filter((req) => req.nodeId !== stepId && req.node_id !== stepId),
  }
}

/** The steps in the order they run: follow the connections from the start, then any left over. */
export function orderedSteps(nodes = [], edges = []) {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const incoming = new Set(edges.map((edge) => edge.target))
  const queue = nodes.filter((node) => !incoming.has(node.id))
  const seen = new Set()
  const ordered = []
  while (queue.length) {
    const node = queue.shift()
    if (!node || seen.has(node.id)) continue
    seen.add(node.id)
    ordered.push(node)
    for (const edge of edges) if (edge.source === node.id && byId.has(edge.target)) queue.push(byId.get(edge.target))
  }
  return [...ordered, ...nodes.filter((node) => !seen.has(node.id))]
}
