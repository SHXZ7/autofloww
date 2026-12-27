"use client"

import { useEffect, useState } from "react"
import { ArrowUpRight, Check, Copy, Inbox, ClipboardList } from "lucide-react"
import Modal from "./shell/Modal"

async function get(url, signal) {
  const response = await fetch(url, {
    signal, cache: "no-store", headers: { Authorization: "Bearer " + localStorage.getItem("token") },
  })
  if (!response.ok) throw new Error()
  return response.json()
}

function Submissions({ url, close }) {
  const [rows, setRows] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    get(url, controller.signal).then(data => setRows(Array.isArray(data) ? data : false))
      .catch(() => { if (!controller.signal.aborted) setRows(false) })
    return () => controller.abort()
  }, [url])
  return <Modal title="Form submissions" description="The 100 most recent requests, newest first. Check Runs for delivery results."
    icon={<Inbox />} onClose={close} width="max-w-xl">
    {!rows ? <p role="status">{rows === null ? "Loading…" : "Couldn’t load submissions."}</p> :
      rows.length === 0 ? <p>No submissions yet.</p> :
        <ul className="space-y-3">{rows.map((row, i) => {
          const standard = new Set(["created_at", "name", "email", "company", "phone", "interest"])
          const extra = Object.entries(row).filter(([key, value]) => !standard.has(key) && value)
          return <li key={i} className="rounded-xl border border-[#E5DCD0] p-4 text-sm [overflow-wrap:anywhere]">
            <time className="text-xs text-[#79685B]">{new Date(row.created_at).toLocaleString()}</time>
            <h3 className="mt-1 font-semibold">{row.name || row.email || "Form submission"}{row.company && ` · ${row.company}`}</h3>
            {row.email && <p>{row.email}{row.phone && " · " + row.phone}</p>}
            {row.interest && <p className="mt-2 whitespace-pre-wrap text-[#645246]">{row.interest}</p>}
            {extra.length > 0 && <dl className="mt-2 space-y-1 border-t border-[#F0EAE4] pt-2 text-xs text-[#645246]">
              {extra.map(([key, value]) => <div key={key} className="flex gap-2"><dt className="font-semibold">{key.replaceAll("_", " ")}:</dt><dd className="whitespace-pre-wrap">{String(value)}</dd></div>)}
            </dl>}
          </li>
        })}</ul>}
  </Modal>
}

export default function LeadFormLinks({ api, workflow, node, live, refresh, lead }) {
  const base = api + "/workflows/" + encodeURIComponent(workflow || "current_canvas")
  const [form, setForm] = useState(null)
  const [status, setStatus] = useState("")
  const [show, setShow] = useState(false)
  useEffect(() => {
    if (!live) return
    const controller = new AbortController()
    get(base + "/forms", controller.signal).then(forms => {
      const id = forms[node.id]
      if (!controller.signal.aborted) setForm(/^[a-f0-9]{32}$/.test(id) ? window.location.origin + "/forms?f=" + id : "")
    }).catch(() => { if (!controller.signal.aborted) setForm(false) })
    return () => controller.abort()
  }, [base, live, node.id, refresh])
  useEffect(() => {
    if (status !== "Copied") return
    const timer = setTimeout(() => setStatus(""), 2200)
    return () => clearTimeout(timer)
  }, [status])
  if (!form && !lead) return null
  async function copy() {
    try {
      await navigator.clipboard.writeText(form)
      setStatus("Copied")
    } catch {
      setStatus("Copy manually")
    }
  }
  return <div className="mt-2 rounded-xl border border-[#EADBD0] bg-[#FFF9F4] p-2.5">
    <div className="flex items-center gap-1.5 font-semibold"><ClipboardList size={15} className="text-[#BF4724]" />Customer lead form</div>
    {live && form ? <>
      <p className="my-2 leading-4 text-[#705E52]">{/^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(form).hostname)
        ? "Local only. This link works on this computer." : "Anyone with this link can submit while live."}</p>
      <button type="button" onClick={copy} className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#36261F] py-2 font-semibold text-white hover:bg-[#51372A]">
        {status === "Copied" ? <Check size={14} /> : <Copy size={14} />}{status || "Copy form link"}
      </button>
      {status === "Copy manually" && <input readOnly aria-label="Form link" className="mt-2 w-full" value={form} onFocus={e => e.target.select()} />}
      <a href={form + "&preview=1"} target="_blank" rel="noopener noreferrer" className="mt-2 flex items-center gap-1 font-semibold text-[#A93E21] hover:underline">
        Preview form <ArrowUpRight size={14} />
      </a>
    </> : <p className="mt-1 leading-4">{!live ? "Run to open the form." : form === null ? "Loading form…" :
      form === false ? "Couldn’t load the form. Refresh links." : "No active form. Check the webhook in Controller."}</p>}
    {(workflow || form) && <button type="button" onClick={() => setShow(true)} className="mt-2 flex items-center gap-1 font-semibold text-[#A93E21] hover:underline">
      View submissions <Inbox size={14} />
    </button>}
    {show && <Submissions url={base + "/submissions?node_id=" + encodeURIComponent(node.id)} close={() => setShow(false)} />}
  </div>
}
