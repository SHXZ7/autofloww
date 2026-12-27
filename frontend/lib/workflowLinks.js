// Build links only from known provider formats. Never open a trigger, a delivery
// webhook, or a URL found in arbitrary workflow text.
function fileLink(api, path, folder, extensions) {
  const name = path?.split(/[\\/]/).pop()
  if (!name || !extensions.test(name)) return null
  return api.replace(/\/$/, "") + "/" + folder + "/" + encodeURIComponent(name)
}

export function destination(node, output, { live, name, api }) {
  const { type, data: d = {} } = node
  const text = typeof output === "string" && !/^(error|skipped)/i.test(output) ? output : ""
  const link = (action, url, detail) => ({ action, url, detail })
  const pending = detail => ({ detail })
  switch (type) {
    case "webhook": {
      const address = d.webhook_url
      if (!live || !/^https?:\/\/[^?#\s]+\/webhook\/trigger\/[a-f0-9]{32}$/.test(address))
        return pending(live ? "Waiting for the webhook address" : "Run to get a private webhook address")
      if (!URL.canParse(address)) return pending("Check your webhook address")
      const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(address).hostname)
      return { copy: address, detail: (d.method || "POST") + (local ? " · Local only" : " · Private") + " · For your form’s integration" }
    }
    case "google_sheets": {
      const explicit = String(d.spreadsheet_id || "").trim().replace(/^(auto|default|autoflow|none)$/i, "")
      const id = explicit.match(/^(?:https:\/\/docs\.google\.com\/spreadsheets\/d\/)?([\w-]+)(?:[/?#].*)?$/)?.[1]
        || (!explicit && text.match(/^Google Sheets.*https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]+)/)?.[1])
      const range = d.range || ""
      const detail = [explicit ? id || "Check spreadsheet ID" : "AutoFlow - " + name, range].filter(Boolean).join(" · ")
      if (id) return link("Open sheet", "https://docs.google.com/spreadsheets/d/" + id + "/edit" + (range ? "#range=" + encodeURIComponent(range) : ""), detail)
      return pending(detail + (explicit || d.operation === "read" ? " · Choose a sheet" : " · Link after first write"))
    }
    case "gmail_trigger": {
      const id = text.match(/\nMessage ID: ([\da-f]+)$/i)?.[1]
      return link(id ? "Open email" : "Open Gmail", "https://mail.google.com/mail/u/0/#" + (id ? "all/" + id : d.query ? "search/" + encodeURIComponent(d.query) : "inbox"), d.query || d.label_filter || "Inbox")
    }
    case "email":
      return link("View sent mail", "https://mail.google.com/mail/u/0/#search/" + encodeURIComponent("in:sent" + (d.to ? " to:" + d.to : "")), d.to || "Gmail · Sent")
    case "discord": {
      const url = text.match(/(https:\/\/discord\.com\/channels\/\d+\/\d+\/\d+)$/)?.[1]
      return url ? link("Open message", url, "Discord · Last delivery") : link("Open Discord", "https://discord.com/channels/@me", text ? "No message link returned" : "Message link after delivery")
    }
    case "slack": {
      const url = text.match(/(https:\/\/slack\.com\/app_redirect\?channel=[A-Z0-9]+)$/)?.[1]
      return link(url ? "Open channel" : "Open Slack", url || "https://app.slack.com/client", d.channel || "Slack · Connected workspace")
    }
    case "whatsapp": {
      const phone = String(d.to || "").replace(/\D/g, "")
      return phone ? link("Open chat", "https://wa.me/" + phone, d.to) : pending("Add a WhatsApp number")
    }
    case "notion": {
      const url = text.match(/^Notion Page Created: (https:\/\/(?:[\w-]+\.)?notion\.so\/[^\s]+)$/)?.[1]
      const id = String(d.database_id || "").split("?")[0].replaceAll("-", "").match(/[a-f\d]{32}$/i)?.[0]
      return url ? link("Open page", url, "Notion") : id ? link("Open database", "https://www.notion.so/" + id, "Notion") : pending("Notion page link after creation")
    }
    case "airtable": {
      const id = text.match(/\(https:\/\/airtable\.com\/(app\w+)\)$/)?.[1] || String(d.base_id || "").match(/^app\w+$/)?.[0]
      return id ? link("Open base", "https://airtable.com/" + id, d.table_name || "Airtable") : pending("Airtable link after creation")
    }
    case "social_media": {
      const url = text.match(/https:\/\/(?:x\.com\/i\/web\/status\/\d+|www\.linkedin\.com\/feed\/update\/[\w:-]+)/)?.[0]
      return url ? link("Open post", url, d.platform === "linkedin" ? "LinkedIn" : "X") : pending("Post link after publishing")
    }
    case "file_upload": {
      const url = text.match(/^File uploaded: (https:\/\/(?:drive|docs)\.google\.com\/\S+)$/)?.[1]
      return link(url ? "Open file" : "Open Drive", url || "https://drive.google.com/drive/my-drive", d.name || "Google Drive")
    }
    case "image_generation":
    case "report_generator": {
      const image = type === "image_generation"
      const path = text.match(/^(?:Image|Report) generated: (.+)$/)?.[1]
      const url = fileLink(api, path, image ? "images" : "reports", image ? /\.(png|jpe?g|webp)$/i : /\.(pdf|docx)$/i)
      return url ? link(image ? "View image" : "Open report", url, "Latest output") : pending("File link after generation")
    }
    case "document_parser": {
      const url = fileLink(api, d.file_path, "uploads", /\.(pdf|docx?|xlsx?|csv|txt|png|jpe?g)$/i)
      return url ? link("View document", url, d.filename || "Uploaded document") : pending("Upload a document to preview it")
    }
    case "api_action":
    case "integration":
      try {
        return pending((d.method || "POST") + " · " + new URL(d.url).hostname + " · See response in Runs")
      } catch { return pending("Set an API address") }
    default: return null
  }
}
