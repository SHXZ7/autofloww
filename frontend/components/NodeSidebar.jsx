"use client"

import { useState } from "react"
import {
  AlarmClock, Webhook, MailOpen, Sparkles, ImagePlus, Mail, Hash, MessagesSquare,
  MessageCircle, Megaphone, Sheet, CloudUpload, NotebookText, Table2, FileSearch,
  FileChartColumn, Globe, Timer, Search, Plus, TriangleAlert, ChevronDown,
} from "lucide-react"
import { useFlowStore } from "../stores/flowStore"
import { STEP_GROUPS, nodeType, stepWarning } from "../lib/nodeTypes"
import styles from "./NodeSidebar.module.css"

export const STEP_DRAG_TYPE = "application/x-autoflow-step"

const icons = {
  schedule: AlarmClock, webhook: Webhook, gmail_trigger: MailOpen,
  gpt: Sparkles, image_generation: ImagePlus, email: Mail, slack: Hash,
  discord: MessagesSquare, whatsapp: MessageCircle, social_media: Megaphone,
  google_sheets: Sheet, file_upload: CloudUpload, notion: NotebookText, airtable: Table2,
  document_parser: FileSearch, report_generator: FileChartColumn, api_action: Globe, delay: Timer,
}

export default function NodeSidebar({ onAdded }) {
  const addNode = useFlowStore((state) => state.addNode)
  const [query, setQuery] = useState("")
  const [collapsed, setCollapsed] = useState({})
  const search = query.trim().toLowerCase()
  const groups = STEP_GROUPS.map((group) => ({
    ...group,
    steps: group.steps.filter(([type, about]) =>
      [group.title, nodeType(type).label, about].join(" ").toLowerCase().includes(search)),
  })).filter((group) => group.steps.length)

  return (
    <aside aria-label="Workflow steps" className={styles.palette}>
      <header>
        <label className={styles.search}>
          <Search size={17} aria-hidden />
          <input type="search" aria-label="Search steps" value={query}
            onChange={event => setQuery(event.target.value)} placeholder="Search steps" />
        </label>
        <p>{onAdded ? "Tap a step to add it." : "Click to add or drag onto the canvas."}</p>
      </header>
      <div className={styles.list}>
        {!groups.length && <p role="status">No matching steps. Try another search.</p>}
        {groups.map(({ title, steps }) => {
          const open = !!search || !collapsed[title]
          return (
            <section key={title} aria-label={title}>
              <h3>
                <button type="button" className={styles.group} aria-expanded={open} disabled={!!search}
                  onClick={() => setCollapsed(prev => ({ ...prev, [title]: open }))}>
                  {title}
                  {!search && <ChevronDown size={14} aria-hidden />}
                </button>
              </h3>
              {open && <ul>
                {steps.map(([type, about]) => {
                  const { label, icon, colour } = nodeType(type)
                  const Icon = icons[type] || icon
                  const warning = stepWarning(type)
                  return (
                    <li key={type}>
                      <button type="button" draggable className={styles.step}
                        onDragStart={event => {
                          event.dataTransfer.setData(STEP_DRAG_TYPE, type)
                          event.dataTransfer.effectAllowed = "move"
                        }}
                        onClick={() => { addNode(type); onAdded?.(type) }}
                        title={warning || `Add ${label}`}>
                        <span className={styles.icon} style={{ "--step-color": colour }} aria-hidden>
                          <Icon size={19} strokeWidth={1.8} />
                        </span>
                        <span className={styles.copy}>
                          <strong>{label}{warning && <TriangleAlert size={14} aria-label="Does not run yet" />}</strong>
                          <small>{warning || about}</small>
                        </span>
                        <Plus className={styles.plus} size={15} aria-hidden />
                      </button>
                    </li>
                  )
                })}
              </ul>}
            </section>
          )
        })}
      </div>
    </aside>
  )
}
