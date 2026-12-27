"use client"

import { useEffect, useState } from "react"
import { CircleHelp, Plug } from "lucide-react"
import { connectionsFor, questionsFor } from "../lib/agentSetup"
import { stepName } from "../lib/draft"
import { useEditorField, useFlowStore } from "../stores/flowStore"
import StepForm from "./editor/stepForms"

export function useAgentSetup(enabled, requirements, api) {
  const { nodes, edges, canvasActivityId } = useFlowStore()
  const [check, setCheck] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const needed = enabled ? connectionsFor(nodes) : []
  const id = needed.length ? JSON.stringify([canvasActivityId, needed, attempt]) : ""
  useEffect(() => {
    if (!id) return
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 12000)
    let current = true
    async function checkConnections() {
      try {
        const response = await fetch(api + "/api/user/api-keys", {
          headers: { Authorization: "Bearer " + localStorage.getItem("token") },
          cache: "no-store", signal: controller.signal,
        })
        const { apiKeys, imageProviders } = await response.json()
        if (!response.ok || !apiKeys) throw new Error()
        if (current) setCheck({ id, apiKeys, imageProviders })
      } catch {
        if (current) setCheck({ id, error: true })
      } finally {
        clearTimeout(timer)
      }
    }
    checkConnections()
    return () => { current = false; clearTimeout(timer); controller.abort() }
  }, [id, api])

  if (!enabled || !nodes.length) return null
  const inputs = requirements?.id === canvasActivityId ? requirements.inputs : []
  const questions = nodes.flatMap(node => questionsFor(node, nodes, edges, inputs))
  const checking = Boolean(id && check?.id !== id)
  const error = Boolean(id && !checking && check?.error)
  const missing = checking || error ? [] : needed.filter(([, groups]) =>
    groups.some(group => !group.some(key => check.apiKeys[key]?.isActive || check.imageProviders?.[key]))
  ).map(([name]) => name)
  return {
    checking, error, missing, questions, inputs, nodes, edges, canvasActivityId,
    blocked: Boolean(checking || error || missing.length || questions.length),
    retry: () => setAttempt(n => n + 1),
  }
}

function Answer({ setup, question }) {
  const { node, key, label } = question
  const [answer, setAnswer] = useEditorField("answer")
  const patch = answer?.nodeId === node.id && answer.key === key ? answer.patch : {}
  const candidate = { ...node, data: { ...node.data, ...patch } }
  const valid = !questionsFor(candidate, setup.nodes, setup.edges, setup.inputs).some(q => q.key === key)
  const set = change => setAnswer({ nodeId: node.id, key, patch: { ...patch, ...change } })
  const structured = ["file_path", "path", "duration", "cron", "provider", "values"].includes(key)
  return (
    <form className="space-y-3" onSubmit={event => {
      event.preventDefault()
      const store = useFlowStore.getState()
      if (valid && store.canvasActivityId === setup.canvasActivityId) {
        store.updateNodeData(node.id, patch)
        setAnswer(null)
      }
    }}>
      <p className="flex items-center gap-2 text-xs font-semibold text-[#9c431f]">
        <CircleHelp size={16} />{stepName(node)} · {setup.questions.length} remaining
      </p>
      <p className="text-[15px] font-semibold">{label}</p>
      {structured ? <StepForm step={candidate} set={set} /> : (
        <input aria-label={label} type={key === "url" ? "url" : key === "to" && node.type === "email" ? "email" : "text"}
          className="w-full rounded-xl border border-[#dfd6cb] bg-white px-3 py-2 text-base sm:text-sm focus:outline-[#eb5e3d]"
          value={patch[key] ?? ""} onChange={e => set({ [key]: e.target.value })} required />
      )}
      <button type="submit" disabled={!valid} className="rounded-xl bg-[#30241e] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">Continue</button>
    </form>
  )
}

export default function AgentSetup({ setup }) {
  const { questions, checking, error, missing, retry } = setup
  if (!setup.blocked) return null
  const first = questions[0]
  return (
    <div className="border-b border-[#efe7dc] bg-[#fffaf5] px-5 py-4 text-sm text-[#30241e]" aria-live="polite">
      {first ? <Answer key={JSON.stringify([setup.canvasActivityId, first.node.id, first.key])} setup={setup} question={first} /> :
        checking ? "Checking connections…" : (
          <div className="space-y-2">
            <p className="flex items-center gap-2 font-semibold"><Plug size={16} />
              {error ? "I couldn’t check your connections." : "Connect " + missing.join(", ") + " before running."}
            </p>
            {!error && <a className="mr-4 underline" href="/settings?tab=api" target="_blank" rel="noopener noreferrer">Open Settings</a>}
            <button type="button" className="font-semibold text-[#b5432a]" onClick={retry}>Check again</button>
          </div>
        )}
    </div>
  )
}
