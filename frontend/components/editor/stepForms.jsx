"use client"

/**
 * The settings of each kind of step. Only settings the backend reads are offered; empty
 * fields are described the way the backend fills them in.
 */

import { useState } from "react"
import { ArrowUpTrayIcon, DocumentIcon, XMarkIcon } from "@heroicons/react/24/outline"
import { useFlowStore } from "../../stores/flowStore"
import { describeCron } from "../../lib/nodeTypes"
import { Choice, CopyField, Note, Select, TextArea, TextField } from "./fields"

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "https://autoflow-f6hga9djg0a5b4fj.uaenorth-01.azurewebsites.net"

const AI_TYPES = new Set(["gpt", "claude", "gemini", "llama", "mistral"])

export default function StepForm({ step, set }) {
  const { type, data } = step
  if (AI_TYPES.has(type)) return <AiForm data={data} set={set} />
  const Form = FORMS[type]
  return Form ? <Form data={data} set={set} id={step.id} /> : <Note>This step has no settings.</Note>
}

function AiForm({ data, set }) {
  const models = useFlowStore((state) => state.availableModels)
  const options = (models?.length ? models : [{ id: "openai/gpt-oss-120b", name: "GPT-OSS 120B" }]).map((model) => [model.id, model.name || model.id])
  if (data.model && !options.some(([id]) => id === data.model)) options.unshift([data.model, data.model.split("/").pop()])
  // Older steps kept their instructions in the name, so show them until real ones are written
  const prompt = data.prompt ?? ""
  return (
    <>
      <TextArea
        label="Instructions"
        value={prompt}
        onChange={(value) => set({ prompt: value })}
        rows={7}
        placeholder="For example: Summarise this email in three bullet points and say how urgent it is."
        help="What earlier steps produced, such as an email or document, is passed to the AI along with these instructions."
      />
      <Select label="Model" value={data.model || options[0][0]} onChange={(value) => set({ model: value })} options={options} />
    </>
  )
}

function ImageForm({ data, set }) {
  return (
    <>
      <TextArea
        label="Describe the image"
        value={data.prompt}
        onChange={(value) => set({ prompt: value })}
        placeholder="A clean product photo on a cream background"
        help="Leave empty to use the text from an earlier AI step."
      />
      <Select
        label="Made with"
        value={data.provider === "stability" ? "stability" : "openai"}
        onChange={(value) => set({ provider: value })}
        options={[["openai", "OpenAI"], ["stability", "Stability AI"]]}
        help="Needs that service's key in Settings > API keys."
      />
      <Select label="Size" value={data.size || "1024x1024"} onChange={(value) => set({ size: value })} options={[["1024x1024", "Square (1024 × 1024)"], ["1792x1024", "Wide (1792 × 1024)"], ["1024x1792", "Tall (1024 × 1792)"]]} />
      <Choice label="Quality" value={data.quality || "standard"} onChange={(value) => set({ quality: value })} options={[["standard", "Standard"], ["hd", "HD"]]} />
    </>
  )
}

function EmailForm({ data, set }) {
  return (
    <>
      <TextField label="To" type="email" value={data.to} onChange={(value) => set({ to: value })} placeholder="name@example.com" help="Leave empty to send it to your own account's address." />
      <TextField label="Subject" value={data.subject} onChange={(value) => set({ subject: value })} placeholder="Leave empty for an automatic subject" />
      <TextArea label="Message" value={data.body} onChange={(value) => set({ body: value })} placeholder="Hi team, here is today's summary." help="Results from earlier AI steps are added below your message. Leave empty to send the previous step's result." />
      <Note>Sent from the Google account you connected in Settings.</Note>
    </>
  )
}

// Addresses the server hands out end in a 32-character secret; older ones are not real
const LIVE_ADDRESS = /\/webhook\/trigger\/[0-9a-f]{32}$/

function WebhookForm({ data, set }) {
  const address = LIVE_ADDRESS.test(data.webhook_url || "") ? data.webhook_url : ""
  return (
    <>
      {address ? (
        <CopyField
          label="Address"
          value={address}
          help="Another app sends a request here (JSON, a form or text) to start the workflow. It works while the workflow is live; Stop turns it off."
        />
      ) : (
        <Note>
          <span className="font-semibold text-[#241812]">Run the workflow to get its address.</span> Save it first, so the address stays the same.
          What is sent to the address is passed to the next step.
        </Note>
      )}
      <Select label="Request type" value={data.method || "POST"} onChange={(value) => set({ method: value })} options={["POST", "GET", "PUT", "DELETE"].map((m) => [m, m])} />
      <TextField label="Note" value={data.description} onChange={(value) => set({ description: value })} placeholder="What calls this address" />
    </>
  )
}

function DiscordForm({ data, set }) {
  return (
    <>
      <TextArea label="Message" value={data.message} onChange={(value) => set({ message: value })} rows={3} placeholder="New lead logged" help="Leave empty to post the previous step's result." />
      <TextField label="Webhook address" type="url" value={data.webhook_url} onChange={(value) => set({ webhook_url: value })} placeholder="https://discord.com/api/webhooks/..." help="Leave empty to use the one saved in Settings > API keys." />
      <TextField label="Posted as" value={data.username} onChange={(value) => set({ username: value })} placeholder="AutoFlow Bot" />
    </>
  )
}

function SlackForm({ data, set }) {
  return (
    <>
      <TextArea label="Message" value={data.message} onChange={(value) => set({ message: value })} rows={3} placeholder="Leave empty to post the previous step's result" />
      <TextField label="Channel" value={data.channel} onChange={(value) => set({ channel: value })} placeholder="#general" help="Leave empty to post to #general or another channel the app can see." />
      <TextField label="Webhook address" type="url" value={data.webhook_url} onChange={(value) => set({ webhook_url: value })} placeholder="https://hooks.slack.com/services/..." help="Leave empty to use the Slack key saved in Settings." />
    </>
  )
}

function WhatsAppForm({ data, set }) {
  return (
    <>
      <TextField label="Phone number" type="tel" value={data.to} onChange={(value) => set({ to: value })} placeholder="+919876543210" help="With the country code." />
      <TextArea label="Message" value={data.message} onChange={(value) => set({ message: value })} rows={3} placeholder="Leave empty to send the previous step's result" />
      <Note>Uses the WhatsApp keys saved in Settings, under API keys.</Note>
    </>
  )
}

function SheetsForm({ data, set }) {
  const values = Array.isArray(data.values) ? data.values.join(", ") : data.values || ""
  return (
    <>
      <TextField label="Spreadsheet ID" value={data.spreadsheet_id} onChange={(value) => set({ spreadsheet_id: value })} mono placeholder="Leave empty to create one" help="The long code in the sheet's web address. Leave empty and AutoFlow finds or creates an “AutoFlow Automations” sheet." />
      <TextField label="Where to write" value={data.range} onChange={(value) => set({ range: value })} mono placeholder="First tab (automatic)" help="Leave blank to append to the first visible tab, or enter a tab name or cell range." />
      <TextArea label="Row values" value={values} onChange={(value) => set({ values: value.split(",").map((v) => v.trim()) })} rows={2} placeholder="Leave empty to use what earlier steps found" help="Separate values with commas." />
    </>
  )
}

const DAYS = [["1", "Mon"], ["2", "Tue"], ["3", "Wed"], ["4", "Thu"], ["5", "Fri"], ["6", "Sat"], ["0", "Sun"]]

/** Reads a timetable back into the builder's terms, or "custom". */
function readCron(cron = "") {
  const [minute, hour, dayOfMonth, month, weekday] = String(cron).trim().split(/\s+/)
  const time = /^\d+$/.test(minute) && /^\d+$/.test(hour) ? `${hour.padStart(2, "0")}:${minute.padStart(2, "0")}` : "09:00"
  if (month !== "*" || !weekday) return { repeat: "custom", time }
  if (/^\d+$/.test(minute) && hour === "*") return { repeat: "hourly", time }
  if (/^\d+$/.test(minute) && hour?.startsWith("*/")) return { repeat: "hours", every: hour.slice(2), time }
  if (time && dayOfMonth === "*" && weekday === "*") return { repeat: "daily", time }
  if (time && dayOfMonth === "*" && weekday === "1-5") return { repeat: "weekdays", time }
  if (time && dayOfMonth === "*" && /^[0-6]$/.test(weekday)) return { repeat: "weekly", day: weekday, time }
  if (time && /^\d+$/.test(dayOfMonth) && weekday === "*") return { repeat: "monthly", date: dayOfMonth, time }
  return { repeat: "custom", time }
}

function buildCron({ repeat, time = "09:00", every = "2", day = "1", date = "1" }, current) {
  const [hour, minute] = time.split(":").map(Number)
  switch (repeat) {
    case "hourly": return "0 * * * *"
    case "hours": return `0 */${every} * * *`
    case "daily": return `${minute} ${hour} * * *`
    case "weekdays": return `${minute} ${hour} * * 1-5`
    case "weekly": return `${minute} ${hour} * * ${day}`
    case "monthly": return `${minute} ${hour} ${date} * *`
    default: return current
  }
}

function ScheduleForm({ data, set }) {
  const read = readCron(data.cron)
  // "Custom" is kept even while the expression happens to match a simple timetable
  const [custom, setCustom] = useState(read.repeat === "custom")
  const plan = { ...read, repeat: custom ? "custom" : read.repeat }
  const change = (part) => {
    const next = { ...plan, ...part }
    setCustom(next.repeat === "custom")
    if (next.repeat !== "custom") set({ cron: buildCron(next, data.cron) })
  }

  return (
    <>
      <Select
        label="Repeat"
        value={plan.repeat}
        onChange={(repeat) => change({ repeat })}
        options={[["hourly", "Every hour"], ["hours", "Every few hours"], ["daily", "Every day"], ["weekdays", "Every weekday"], ["weekly", "Once a week"], ["monthly", "Once a month"], ["custom", "Custom (cron)"]]}
      />
      {plan.repeat === "hours" && (
        <Select label="How often" value={plan.every || "2"} onChange={(every) => change({ every })} options={[2, 3, 4, 6, 8, 12].map((n) => [String(n), `Every ${n} hours`])} />
      )}
      {plan.repeat === "weekly" && <Choice label="Day" value={plan.day || "1"} onChange={(day) => change({ day })} options={DAYS} />}
      {plan.repeat === "monthly" && (
        <Select label="Day of the month" value={plan.date || "1"} onChange={(date) => change({ date })} options={Array.from({ length: 28 }, (_, i) => [String(i + 1), String(i + 1)])} />
      )}
      {["daily", "weekdays", "weekly", "monthly"].includes(plan.repeat) && (
        <TextField label="Time" type="time" value={plan.time} onChange={(time) => time && change({ time })} help="By the server's clock, which may not match your timezone." />
      )}
      {plan.repeat === "custom" && (
        <TextField label="Cron expression" value={data.cron} onChange={(value) => set({ cron: value })} mono placeholder="0 9 * * 1-5" help="Minute, hour, day of month, month, day of week." />
      )}
      <Note>
        <span className="font-semibold text-[#241812]">{describeCron(data.cron)}</span>
        <span className="ml-2 font-mono text-[#8A7C72]">{data.cron}</span>
      </Note>
    </>
  )
}

const GMAIL_PRESETS = [
  ["Invoices and receipts", "subject:(invoice OR bill OR receipt OR payment OR statement)"],
  ["Job applications", "subject:(application OR interview OR job OR offer OR candidate)"],
  ["Unread only", "is:unread"],
]

function GmailTriggerForm({ data, set }) {
  return (
    <>
      <TextField
        label="Which emails"
        value={data.query}
        onChange={(value) => set({ query: value })}
        mono
        placeholder="Every new email"
        help="Gmail search words, as in Gmail's search box."
      />
      <div className="-mt-2 flex flex-wrap gap-1.5">
        {GMAIL_PRESETS.map(([label, query]) => (
          <button key={label} type="button" onClick={() => set({ query })} className="cursor-pointer rounded-md border border-[#E0D6CA] bg-white px-2 py-1 text-[11px] font-semibold text-[#5F5047] hover:border-[#241812] hover:text-[#241812]">
            {label}
          </button>
        ))}
      </div>
      <Select
        label="Folder"
        value={data.label_filter || "INBOX"}
        onChange={(value) => set({ label_filter: value })}
        options={[["INBOX", "Inbox"], ["IMPORTANT", "Important"], ["CATEGORY_PRIMARY", "Primary tab"], ["UNREAD", "Unread"]]}
      />
      <Select
        label="Check for new mail"
        value={String(data.poll_interval || 1)}
        onChange={(value) => set({ poll_interval: Number(value) })}
        options={[1, 5, 15, 30, 60].map((n) => [String(n), n === 1 ? "Every minute" : n === 60 ? "Every hour" : `Every ${n} minutes`])}
      />
      <Note>Watches the Gmail account you connected in Settings, once the workflow is running.</Note>
    </>
  )
}

/** Uploads a file to the server and reports where it was stored. */
function useUpload() {
  const [state, setState] = useState({ busy: false, error: "" })
  const upload = async (file) => {
    setState({ busy: true, error: "" })
    try {
      const form = new FormData()
      form.append("file", file)
      const token = localStorage.getItem("token")
      const response = await fetch(`${API_BASE_URL}/upload`, { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body: form })
      const result = await response.json()
      if (!response.ok || result.error) throw new Error(result.error || result.detail || "Upload failed")
      setState({ busy: false, error: "" })
      return result
    } catch (error) {
      setState({ busy: false, error: error.message })
      return null
    }
  }
  return { ...state, upload }
}

function FilePicker({ label, fileName, accept, busy, error, onPick, onClear, help }) {
  return (
    <div>
      <p className="mb-1.5 text-[13px] font-semibold text-[#241812]">{label}</p>
      {fileName && (
        <div className="mb-2 flex items-center gap-2.5 rounded-lg border border-[#BFE3D9] bg-[#E4F4EF] px-3 py-2">
          <DocumentIcon aria-hidden="true" className="h-4 w-4 shrink-0 text-[#1F7A69]" />
          <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-[#1F6A5A]">{fileName}</span>
          <button type="button" onClick={onClear} aria-label="Remove file" className="cursor-pointer rounded p-0.5 text-[#1F6A5A] hover:bg-white/60">
            <XMarkIcon className="h-4 w-4" />
          </button>
        </div>
      )}
      <label className={`flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed px-3 py-3 text-[13px] font-semibold transition-colors ${busy ? "cursor-wait border-[#E0D6CA] text-[#A89C94]" : "border-[#D9CCBD] text-[#5F5047] hover:border-[#EB5E3D] hover:bg-[#FCFAF7] hover:text-[#241812]"}`}>
        <ArrowUpTrayIcon aria-hidden="true" className="h-4 w-4" />
        {busy ? "Uploading…" : fileName ? "Choose another file" : "Choose a file"}
        <input type="file" accept={accept} disabled={busy} className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) onPick(file) }} />
      </label>
      {error ? <p role="alert" className="mt-1.5 text-xs text-[#C2441F]">{error}</p> : help && <p className="mt-1.5 text-xs text-[#8A7C72]">{help}</p>}
    </div>
  )
}

function DriveForm({ data, set }) {
  const { busy, error, upload } = useUpload()
  return (
    <>
      <FilePicker
        label="File to save"
        fileName={data.path ? data.name || "Uploaded file" : ""}
        busy={busy}
        error={error}
        onPick={async (file) => {
          const result = await upload(file)
          if (result) set({ name: result.filename, mime_type: result.mime_type, path: result.file_path })
        }}
        onClear={() => set({ name: "", mime_type: "", path: "" })}
        help="Leave empty to save a file made by an earlier step, such as an image or report."
      />
      <TextField label="Save as" value={data.name} onChange={(value) => set({ name: value })} placeholder="report.pdf" />
      <Note>Saved to the Google Drive you connected in Settings.</Note>
    </>
  )
}

function DocumentForm({ data, set }) {
  const { busy, error, upload } = useUpload()
  return (
    <>
      <FilePicker
        label="Document"
        fileName={data.file_path ? data.filename || "Uploaded document" : ""}
        accept=".pdf,.docx,.doc,.xlsx,.xls,.txt,.md,.csv"
        busy={busy}
        error={error}
        onPick={async (file) => {
          const result = await upload(file)
          if (result) set({ file_path: result.file_path, filename: result.filename })
        }}
        onClear={() => set({ file_path: "", filename: "" })}
        help="PDF, Word, Excel, text or CSV. Its text is passed to the next step."
      />
    </>
  )
}

function ReportForm({ data, set }) {
  return (
    <>
      <TextField label="Title" value={data.title} onChange={(value) => set({ title: value })} placeholder="Weekly report" />
      <TextArea label="Content" value={data.content} onChange={(value) => set({ content: value })} rows={6} mono placeholder={"# Weekly report\n\n## Summary"} help="Written in Markdown. Results from earlier steps are added to it." />
      <Choice label="Format" value={data.format || "pdf"} onChange={(value) => set({ format: value })} options={[["pdf", "PDF"], ["docx", "Word"], ["html", "Web page"]]} />
    </>
  )
}

function NotionForm({ data, set }) {
  return (
    <>
      <TextField label="Page title" value={data.title} onChange={(value) => set({ title: value })} placeholder="Leave empty to take it from earlier steps" />
      <TextField label="Database" value={data.database_id} onChange={(value) => set({ database_id: value })} mono placeholder="Leave empty to find one" help="A database ID or link. Leave empty and AutoFlow uses a database shared with its integration, or creates one." />
      <TextField label="Integration token" type="password" value={data.api_key} onChange={(value) => set({ api_key: value })} autoComplete="new-password" placeholder="Saved in Settings" help="Only needed to use a different token from the one in Settings." />
    </>
  )
}

function AirtableForm({ data, set }) {
  return (
    <>
      <TextField label="Base" value={data.base_id} onChange={(value) => set({ base_id: value })} mono placeholder="Leave empty to find one" />
      <TextField label="Table" value={data.table_name} onChange={(value) => set({ table_name: value })} placeholder="Table 1" />
      <TextField label="Access token" type="password" value={data.api_key} onChange={(value) => set({ api_key: value })} autoComplete="new-password" placeholder="Saved in Settings" help="Only needed to use a different token from the one in Settings." />
    </>
  )
}

/** Text that must be JSON. It is kept as typed and stored once it parses. */
function JsonField({ label, value, onChange, placeholder }) {
  const [text, setText] = useState(() => (value && typeof value === "object" && Object.keys(value).length ? JSON.stringify(value, null, 2) : typeof value === "string" ? value : ""))
  const [error, setError] = useState("")
  return (
    <TextArea
      label={label}
      value={text}
      rows={4}
      mono
      placeholder={placeholder}
      error={error}
      onChange={(next) => {
        setText(next)
        if (!next.trim()) { setError(""); onChange({}); return }
        try { onChange(JSON.parse(next)); setError("") } catch { setError("This is not valid JSON yet.") }
      }}
    />
  )
}

function ApiForm({ data, set }) {
  return (
    <>
      <TextField label="Address" type="url" value={data.url} onChange={(value) => set({ url: value })} mono placeholder="https://api.example.com/v1/items" />
      <Select label="Request type" value={data.method || "POST"} onChange={(value) => set({ method: value })} options={["POST", "GET", "PUT", "PATCH", "DELETE"].map((m) => [m, m])} />
      <JsonField label="Headers" value={data.headers} onChange={(value) => set({ headers: value })} placeholder={'{ "Authorization": "Bearer ..." }'} />
      <JsonField label="Body" value={data.body} onChange={(value) => set({ body: value })} placeholder={'{ "name": "New item" }'} />
    </>
  )
}

function SocialForm({ data, set }) {
  const platform = data.platform === "linkedin" ? "linkedin" : "twitter"
  return (
    <>
      <Choice label="Post to" value={platform} onChange={(value) => set({ platform: value })} options={[["twitter", "X"], ["linkedin", "LinkedIn"]]} />
      <TextArea
        label="Post"
        value={data.content}
        onChange={(value) => set({ content: value })}
        rows={3}
        placeholder="Leave empty to use text from an earlier step"
        help={platform === "twitter" ? "Up to 280 characters; longer text is shortened. An image from an earlier step is attached." : "Text posts to your own LinkedIn feed."}
      />
      <Note>
        {platform === "twitter"
          ? "Uses the four X keys saved in Settings > API keys."
          : "Uses the LinkedIn token saved in Settings > API keys. It needs the openid, profile and w_member_social permissions."}
      </Note>
    </>
  )
}

function DelayForm({ data, set }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <TextField label="Wait for" type="number" min="1" max="120" value={data.duration ?? data.seconds ?? 5} onChange={(value) => set({ duration: Number(value) || 1 })} />
        <Select label="Unit" value={data.unit === "minutes" ? "minutes" : "seconds"} onChange={(value) => set({ unit: value })} options={[["seconds", "Seconds"], ["minutes", "Minutes"]]} />
      </div>
      <Note>Waits up to 2 minutes. A run happens in one go, so longer waits are not possible yet.</Note>
    </>
  )
}

const FORMS = {
  image_generation: ImageForm,
  email: EmailForm,
  webhook: WebhookForm,
  discord: DiscordForm,
  slack: SlackForm,
  whatsapp: WhatsAppForm,
  google_sheets: SheetsForm,
  schedule: ScheduleForm,
  gmail_trigger: GmailTriggerForm,
  file_upload: DriveForm,
  document_parser: DocumentForm,
  report_generator: ReportForm,
  notion: NotionForm,
  airtable: AirtableForm,
  api_action: ApiForm,
  integration: ApiForm,
  social_media: SocialForm,
  delay: DelayForm,
}
