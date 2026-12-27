"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { ArrowUpRight, Check, Copy, Eye, EyeOff, History, Link2, RefreshCw } from "lucide-react"
import { useFlowStore } from "../stores/flowStore"
import { nodeType } from "../lib/nodeTypes"
import { orderedSteps, stepName } from "../lib/draft"
import { destination } from "../lib/workflowLinks"
import LeadFormLinks from "./LeadFormLinks"
import Modal from "./shell/Modal"

function Address({ value }) {
  const [visible, reveal] = useState(false)
  const [status, setStatus] = useState("")
  useEffect(() => {
    if (!status) return
    const timer = setTimeout(() => setStatus(""), 2500)
    return () => clearTimeout(timer)
  }, [status])
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setStatus("Copied")
    } catch {
      reveal(true)
      setStatus("Select and copy manually")
    }
  }
  return <>
    <div className="mt-2 flex items-center gap-1 rounded-lg border border-[#E7DED4] bg-[#FAF7F3] px-2">
      <input readOnly aria-label="Private webhook address" onFocus={e => e.target.select()}
        className="w-0 flex-1 bg-transparent font-mono text-[11px]" value={visible ? value : value.replace(/[^/]+$/, "••••••••")} />
      <button type="button" aria-label={visible ? "Hide address" : "Show address"} className="p-1.5" onClick={() => reveal(!visible)}>
        {visible ? <EyeOff size={15} /> : <Eye size={15} />}
      </button>
    </div>
    <button type="button" onClick={copy} className="mt-2 inline-flex items-center gap-1.5 font-semibold text-[#A93E21]" aria-live="polite">
      {status === "Copied" ? <Check size={14} /> : <Copy size={14} />}{status || "Copy webhook address"}
    </button>
  </>
}

export default function WorkflowLinks({ api, mobile }) {
  const { currentWorkflowId: id, savedWorkflows, nodes, edges, editor, workflowStatus, lastRun } = useFlowStore()
  const [open, setOpen] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const [history, setHistory] = useState(null)
  const live = workflowStatus === "active"
  const name = savedWorkflows.find(w => w._id === id)?.name || editor.draftName || "Untitled workflow"

  // Only saved workflows have a stable identity across browser sessions.
  useEffect(() => {
    if (!id) return
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch(api + "/executions?workflow_id=" + encodeURIComponent(id), {
          signal: controller.signal, cache: "no-store",
          headers: { Authorization: "Bearer " + localStorage.getItem("token") },
        })
        if (!response.ok) throw new Error()
        const run = (await response.json()).find(item => item.workflow_id === id)
        if (!controller.signal.aborted) setHistory({ id, run })
      } catch {
        if (!controller.signal.aborted) setHistory({ id, failed: true })
      }
    }
    load()
    const timer = live ? setInterval(() => {
      if (!document.hidden) load()
    }, 30000) : null
    return () => {
      controller.abort()
      clearInterval(timer)
    }
  }, [api, id, refresh, live])

  const previous = history?.id === id ? history.run : null
  const items = orderedSteps(nodes, edges).flatMap(node => {
    const old = previous?.nodes?.find(n => n.id === node.id && n.type === node.type)
    const output = lastRun?.results?.[node.id] ?? (old && previous.result?.[node.id])
    const entry = destination(node, output, { name, api, live })
    return entry ? [{ node, ...entry }] : []
  })

  const refreshButton = id && <button type="button" title="Refresh links from run history" aria-label="Refresh links" className="rounded-lg p-1.5 hover:bg-[#F7F1EB] max-[900px]:grid max-[900px]:size-11 max-[900px]:place-items-center"
    onClick={() => setRefresh(r => r + 1)}><RefreshCw size={14} /></button>
  const panel = <aside aria-label={mobile ? undefined : "Workflow links"} className={mobile ? "text-sm text-[#30241E]" : "flex max-h-full w-full flex-col overflow-hidden rounded-2xl border border-[#E5DCD0] bg-white text-xs text-[#30241E] shadow-[0_8px_24px_#3924170d]"}>
    {!mobile && <header className="flex items-center gap-2 border-b border-[#EEE6DD] px-4 py-3">
      <Link2 size={17} className="text-[#CE4726]" />
      <h2 className="flex-1 text-sm font-semibold">Workflow links</h2>
      {refreshButton}
    </header>}
    <div className={mobile ? "" : "min-h-0 overflow-y-auto overscroll-contain px-4"}>
      {mobile && id && <div className="flex justify-end">{refreshButton}</div>}
      {history?.id === id && history?.failed && <p role="status" className="py-2 text-[#A93E21]">Couldn’t load previous links. Try refreshing.</p>}
      {!items.length && <p className="py-4 leading-5 text-[#75665B]">This workflow has no external links. Find its results in Runs.</p>}
      <ul className="divide-y divide-[#F0EAE4]">
        {items.map(({ node, detail, action, url, copy }) => {
          const { icon: Icon, colour } = nodeType(node.type)
          return <li key={node.id} className="py-3">
            <div className="flex items-center gap-2">
              <span className="grid size-7 shrink-0 place-items-center rounded-lg" style={{ color: colour, background: colour + "15" }}>
                <Icon className="size-4" />
              </span>
              <h3 className="break-words text-[13px] font-semibold">{stepName(node)}</h3>
            </div>
            {node.type === "webhook" && <LeadFormLinks key={JSON.stringify([id, live, node.id])}
              api={api} workflow={id} node={node} live={live} refresh={refresh}
              lead={node.data.lead_form === "on" || (node.data.lead_form !== "off" &&
                (/\bleads?\b/i.test([node.data.label, node.data.description].join(" ")) ||
                  (nodes.filter(n => n.type === "webhook").length === 1 && nodes.some(n => n.data.output_format === "lead"))))} />}
            <p className="mt-1.5 break-words leading-4 text-[#75665B]">{detail}</p>
            {copy && <Address key={copy} value={copy} />}
            {url && <a className="mt-2 inline-flex items-center gap-1 font-semibold text-[#A93E21] hover:underline" href={url} target="_blank" rel="noopener noreferrer">
              {action}<ArrowUpRight size={14} />
            </a>}
          </li>
        })}
      </ul>
    </div>
    <Link href="/runs" onClick={mobile ? () => setOpen(false) : undefined} className="flex min-h-11 items-center gap-2 border-t border-[#EEE6DD] bg-[#FCFAF8] px-4 py-3 font-semibold hover:bg-[#F6F1EA] min-[901px]:min-h-0">
      <History size={15} />Run history<ArrowUpRight size={14} className="ml-auto" />
    </Link>
  </aside>
  if (!mobile) return <div className="w-[clamp(254px,23vw,320px)] shrink-0 bg-[#F6F1EA] py-3 pr-3">{panel}</div>
  return <>
    <button type="button" className="flex min-h-11 items-center gap-1.5 rounded-lg border border-[#E5DCD0] bg-white px-3 text-xs font-semibold"
      aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}><Link2 size={15} aria-hidden /> Links</button>
    {open && <Modal title="Workflow links" onClose={() => setOpen(false)} focusInput={false}>{panel}</Modal>}
  </>
}
