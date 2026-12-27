const ai = new Set(["gpt", "gemini", "claude", "llama", "mistral"])
const blank = value => !String(value ?? "").trim() ||
  /^(?:TODO|TBD|your[_ -].+|<[^>]+>|\[.+\]|(?:https?:\/\/)?(?:www\.)?example\.com(?:\/.*)?)$/i.test(String(value).trim())

// Only ask for workflow inputs. Credentials belong in Settings, never in a model-generated form.
const fields = {
  to: "Who should receive this?", subject: "What subject should I use?",
  body: "What should the email say?", message: "What message should I send?",
  prompt: "What should this step create?", url: "Which URL should I call?",
  query: "Which Gmail messages should I look for?", channel: "Which Slack channel should I use?",
  cron: "When should this run?", duration: "How long should I wait?",
  file_path: "Which document should I read?", path: "Which file should I upload?",
  provider: "Which image service should I use?",
}

export function questionsFor(node, nodes, edges, requirements) {
  const { type, data = {} } = node
  const sources = edges.filter(e => e.target === node.id).map(e => nodes.find(n => n.id === e.source)?.type)
  const questions = new Map()
  function ask(key, label = fields[key]) {
    questions.set(key, { node, key, label })
  }
  for (const request of requirements) {
    if ((request?.nodeId ?? request?.node_id) !== node.id || !Array.isArray(request.fields)) continue
    for (const field of request.fields) {
      if (typeof field?.key === "string" && Object.hasOwn(fields, field.key) && blank(data[field.key])) ask(field.key)
    }
  }
  if (type === "api_action" || type === "integration") {
    if (blank(data.url) || !/^https?:\/\//i.test(data.url) || !URL.canParse(data.url)) ask("url")
  }
  if (ai.has(type) && blank(data.prompt)) ask("prompt", "What should the AI do?")
  if (type === "image_generation") {
    if (blank(data.prompt) && !sources.some(t => ai.has(t))) ask("prompt", "What should the image show?")
    if (data.provider === "openai") ask("provider", "DALL·E 3 has retired. Which image service should I use?")
  }
  if (type === "email") {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.to || "") || /@example\.com$/i.test(data.to)) ask("to", "Which email address should receive this?")
    if (!sources.length && blank(data.body)) ask("body")
  }
  if (type === "whatsapp" && !/^\+?[1-9]\d{6,14}$/.test(data.to || "")) ask("to", "What is the WhatsApp number, including country code?")
  if (["slack", "discord", "whatsapp"].includes(type) && !sources.length && blank(data.message)) ask("message")
  if (type === "document_parser" && blank(data.file_path)) ask("file_path")
  if (type === "file_upload" && blank(data.path) && !sources.some(t => ["image_generation", "report_generator", "document_parser"].includes(t))) ask("path")
  if (type === "google_sheets") {
    const read = data.operation === "read" || (!data.operation && ["Read Sheet", "Read KPI Source"].includes(data.label))
    if (read && blank(data.spreadsheet_id)) ask("spreadsheet_id", "Which spreadsheet should I read? Enter its link or ID.")
    if (!read && !sources.length && blank(data.values)) ask("values", "What values should I add to the row?")
  }
  if (type === "schedule" && String(data.cron || "").trim().split(/\s+/).length !== 5) ask("cron")
  if (type === "delay") {
    const seconds = Number(data.duration ?? data.seconds ?? 5) * ({ seconds: 1, minutes: 60 }[data.unit || "seconds"] ?? NaN)
    if (!(seconds >= 0 && seconds <= 120)) ask("duration", "Choose a delay of up to two minutes.")
  }
  return [...questions.values()]
}

export function connectionsFor(nodes) {
  const needed = new Map()
  for (const { type, data = {} } of nodes) {
    if (["gmail_trigger", "email", "google_sheets", "file_upload"].includes(type)) needed.set("Google", [["google_token_json", "gmail_token_json", "google"]])
    if (type === "discord" && blank(data.webhook_url)) needed.set("Discord", [["discord"]])
    if (type === "slack" && blank(data.webhook_url) && !data.token) needed.set("Slack", [["slack_token"]])
    if (type === "notion" && !data.api_key) needed.set("Notion", [["notion_token"]])
    if (type === "airtable" && !data.api_key) needed.set("Airtable", [["airtable_token"]])
    if (type === "whatsapp") needed.set("WhatsApp", [["whatsapp_token"], ["whatsapp_phone_number_id"]])
    if (type === "image_generation" && (!data.provider || data.provider === "stability")) needed.set("Stability AI", [["stability"]])
    if (type === "image_generation" && data.provider === "cloudflare") needed.set("Cloudflare Workers AI", [["cloudflare"]])
    if (type === "image_generation" && data.provider === "gemini") needed.set("Gemini", [["gemini"]])
  }
  return [...needed]
}
