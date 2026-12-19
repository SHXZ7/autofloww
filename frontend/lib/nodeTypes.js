/** How each kind of workflow step is shown outside its settings form. */

import {
  ArrowUpTrayIcon,
  BoltIcon,
  ChatBubbleLeftRightIcon,
  ChatBubbleOvalLeftIcon,
  ClockIcon,
  CpuChipIcon,
  DocumentChartBarIcon,
  DocumentMagnifyingGlassIcon,
  DocumentTextIcon,
  EnvelopeIcon,
  GlobeAltIcon,
  HashtagIcon,
  InboxArrowDownIcon,
  LinkIcon,
  MegaphoneIcon,
  PauseCircleIcon,
  PhotoIcon,
  TableCellsIcon,
} from "@heroicons/react/24/outline"

const AI = { label: "AI model", icon: CpuChipIcon, colour: "#B7791F" }
const API = { label: "API request", icon: GlobeAltIcon, colour: "#3B7A8C" }

const TYPES = {
  webhook: { label: "Webhook", icon: LinkIcon, colour: "#1F8A70" },
  schedule: { label: "Schedule", icon: ClockIcon, colour: "#7C5CD6" },
  gmail_trigger: { label: "Gmail trigger", icon: InboxArrowDownIcon, colour: "#C2441F" },
  gpt: AI,
  claude: AI,
  gemini: AI,
  llama: AI,
  mistral: AI,
  image_generation: { label: "Image", icon: PhotoIcon, colour: "#B8336F" },
  email: { label: "Email", icon: EnvelopeIcon, colour: "#D14B32" },
  discord: { label: "Discord", icon: ChatBubbleLeftRightIcon, colour: "#5865F2" },
  whatsapp: { label: "WhatsApp", icon: ChatBubbleOvalLeftIcon, colour: "#128C4A" },
  slack: { label: "Slack", icon: HashtagIcon, colour: "#4A154B" },
  notion: { label: "Notion", icon: DocumentTextIcon, colour: "#191919" },
  airtable: { label: "Airtable", icon: TableCellsIcon, colour: "#1F6FEB" },
  google_sheets: { label: "Google Sheets", icon: TableCellsIcon, colour: "#188038" },
  file_upload: { label: "Google Drive", icon: ArrowUpTrayIcon, colour: "#2D6CDF" },
  document_parser: { label: "Document", icon: DocumentMagnifyingGlassIcon, colour: "#8A5A0B" },
  report_generator: { label: "Report", icon: DocumentChartBarIcon, colour: "#9B5A53" },
  social_media: { label: "Social post", icon: MegaphoneIcon, colour: "#0A66C2" },
  delay: { label: "Delay", icon: PauseCircleIcon, colour: "#8A7C72" },
  api_action: API,
  integration: API,
}

export function nodeType(type) {
  return TYPES[type] || { label: String(type || "Step").replace(/_/g, " "), icon: BoltIcon, colour: "#736357" }
}

/** The steps offered in the editor's step list, in the order shown. */
export const STEP_GROUPS = [
  {
    title: "Start the workflow",
    steps: [
      ["schedule", "Run on a timetable"],
      ["webhook", "Start when another app calls in"],
      ["gmail_trigger", "Start when new email arrives"],
    ],
  },
  {
    title: "AI",
    steps: [
      ["gpt", "Write, summarise or decide"],
      ["image_generation", "Create an image from a prompt"],
    ],
  },
  {
    title: "Send a message",
    steps: [
      ["email", "Send an email from your Gmail"],
      ["slack", "Post to a Slack channel"],
      ["discord", "Post to a Discord channel"],
      ["whatsapp", "Message a phone number"],
      ["social_media", "Post to X or LinkedIn"],
    ],
  },
  {
    title: "Data and files",
    steps: [
      ["google_sheets", "Read or add spreadsheet rows"],
      ["file_upload", "Save a file to Drive"],
      ["notion", "Add a page to a database"],
      ["airtable", "Add a record to a base"],
      ["document_parser", "Read text from a file"],
      ["report_generator", "Turn results into a report"],
    ],
  },
  {
    title: "Other",
    steps: [
      ["api_action", "Call any web address"],
      ["delay", "Wait up to 2 minutes"],
    ],
  },
]

// Steps the backend cannot run today. Remove a line once it can.
const NOT_RUNNING = {}

/** Why this kind of step will not run, if it will not. */
export const stepWarning = (type) => NOT_RUNNING[type] || null

/** Why parts of a workflow will not run, if any. */
export function stepWarnings(nodes = []) {
  return Object.entries(NOT_RUNNING)
    .filter(([type]) => nodes.some((node) => node.type === type))
    .map(([, warning]) => warning)
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]

/** "Every day at 09:00" for the common timetables, else the expression itself. */
export function describeCron(cron = "") {
  const parts = String(cron).trim().split(/\s+/)
  if (parts.length !== 5) return cron || "No timetable set"
  const [minute, hour, dayOfMonth, month, weekday] = parts
  const time = /^\d+$/.test(minute) && /^\d+$/.test(hour) ? `${hour.padStart(2, "0")}:${minute.padStart(2, "0")}` : null
  if (minute.startsWith("*/") && hour === "*") return `Every ${minute.slice(2)} minutes`
  if (/^\d+$/.test(minute) && hour === "*" && dayOfMonth === "*" && weekday === "*") return "Every hour"
  if (!time || month !== "*") return cron
  if (dayOfMonth === "*" && weekday === "*") return `Every day at ${time}`
  if (dayOfMonth === "*" && weekday === "1-5") return `Weekdays at ${time}`
  if (dayOfMonth === "*" && /^[0-6]$/.test(weekday)) return `Every ${DAYS[Number(weekday)]} at ${time}`
  if (/^\d+$/.test(dayOfMonth) && weekday === "*") return `Monthly on day ${dayOfMonth} at ${time}`
  return cron
}

/** One line telling what a step on the canvas is set to do. */
export function stepSummary(type, data = {}) {
  const pick = (value, fallback) => (value && String(value).trim()) || fallback
  switch (type) {
    case "schedule": return describeCron(data.cron)
    case "webhook": return `${data.method || "POST"} request starts it`
    case "gmail_trigger": return data.query ? `Mail matching "${data.query}"` : `New mail in ${data.label_filter || "INBOX"}`
    case "gpt": case "claude": case "gemini": case "llama": case "mistral":
      return pick(data.prompt && data.prompt !== data.label && data.prompt, `Model: ${String(data.model || "default").split("/").pop()}`)
    case "image_generation": return pick(data.prompt, "No prompt yet")
    case "email": return data.to ? `To ${data.to}` : "To your own address"
    case "slack": return data.channel ? `#${String(data.channel).replace(/^#/, "")}` : "Your default channel"
    case "discord": return data.webhook_url ? "Posts to your channel" : "Uses the webhook in Settings"
    case "whatsapp": return data.to ? `To ${data.to}` : "No number yet"
    case "google_sheets": return pick(data.range, "First visible tab")
    case "file_upload": return pick(data.name, "File from an earlier step")
    case "notion": return pick(data.title, "Database found automatically")
    case "airtable": return pick(data.table_name, "Table found automatically")
    case "document_parser": return pick(data.filename, "No file chosen yet")
    case "report_generator": return `${String(data.format || "pdf").toUpperCase()} report`
    case "api_action": case "integration": return data.url ? `${data.method || "POST"} ${data.url}` : "No address yet"
    case "social_media": return `Post to ${data.platform === "linkedin" ? "LinkedIn" : "X"}`
    case "delay": return `Wait ${data.duration || data.seconds || 5} ${data.unit || "seconds"}`
    default: return ""
  }
}
