import assert from "node:assert/strict"
import { destination } from "../lib/workflowLinks.js"

function resolve(type, data, result) {
  return destination({ type, data }, result, { api: "http://localhost:8000", live: true, name: "Leads" })
}

const hook = "http://localhost:8000/webhook/trigger/" + "a".repeat(32)
assert.equal(resolve("webhook", { webhook_url: hook }).copy, hook)
assert.equal(resolve("webhook", { webhook_url: hook }).url, undefined)
assert.equal(resolve("discord", { webhook_url: hook }).copy, undefined)
assert.equal(resolve("google_sheets", { spreadsheet_id: "auto" }).url, undefined)
assert.equal(resolve("google_sheets", { range: "Leads!A1" }, "Google Sheets updated successfully. Appended 1 row(s) to spreadsheet: https://docs.google.com/spreadsheets/d/actual").url, "https://docs.google.com/spreadsheets/d/actual/edit#range=Leads!A1")
assert.equal(resolve("google_sheets", { spreadsheet_id: "https://docs.google.com/spreadsheets/d/target/edit" }).url, "https://docs.google.com/spreadsheets/d/target/edit")
assert.equal(resolve("report_generator", {}, "Report generated: C:\\Temp\\a b.pdf").url, "http://localhost:8000/reports/a%20b.pdf")
assert.equal(resolve("image_generation", {}, "Image generated: /tmp/photo.png").url, "http://localhost:8000/images/photo.png")
assert.equal(resolve("document_parser", { file_path: "/tmp/a.pdf" }).url, "http://localhost:8000/uploads/a.pdf")
assert.equal(resolve("whatsapp", { to: "+1 555 555 1212" }).url, "https://wa.me/15555551212")
assert.equal(resolve("email", { to: "sales@example.test" }).url, "https://mail.google.com/mail/u/0/#search/in%3Asent%20to%3Asales%40example.test")
assert.equal(resolve("gmail_trigger", {}, "Gmail trigger fired.\nMessage ID: 123abc").url, "https://mail.google.com/mail/u/0/#all/123abc")
for (const [type, prefix, url] of [
  ["discord", "Discord message sent successfully ", "https://discord.com/channels/1/2/3"],
  ["slack", "Slack message posted to #general ", "https://slack.com/app_redirect?channel=C12"],
  ["notion", "Notion Page Created: ", "https://www.notion.so/page"],
  ["social_media", "Post published: ", "https://x.com/i/web/status/123"],
  ["social_media", "Post published: ", "https://www.linkedin.com/feed/update/urn:li:share:123"],
  ["file_upload", "File uploaded: ", "https://drive.google.com/file/d/abc/view"],
]) {
  assert.equal(resolve(type, {}, prefix + url).url, url)
  assert.notEqual(resolve(type, {}, "Error: " + prefix + url).url, url)
  assert.ok(!resolve(type, {}, prefix + "https://evil.example/")?.url?.includes("evil.example"))
}
assert.equal(resolve("airtable", {}, "Airtable Record Created in 'Leads': rec1 (https://airtable.com/appABC)").url, "https://airtable.com/appABC")
assert.ok(!JSON.stringify(resolve("api_action", { url: "https://example.test/secret?token=abc" })).includes("secret"))
assert.equal(resolve("gpt", {}, hook), null)
console.log("Workflow link checks passed")
