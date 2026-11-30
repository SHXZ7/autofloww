"use client"

/**
 * The Google account card at the top of Settings > API keys.
 *
 * One-click sign-in is the normal route and saves the token by itself. Pasting a token
 * by hand is kept under "Advanced".
 */

import { useState } from "react"
import {
  CheckCircleIcon,
  ChevronDownIcon,
  CircleStackIcon,
  EnvelopeIcon,
  TableCellsIcon,
} from "@heroicons/react/24/outline"
import { Pill, Spinner, primary, secondary, surface } from "../shell/ui"

// What the requested Google permissions allow
const ACCESS = [
  ["Gmail", "Read your mail and send email", EnvelopeIcon, "bg-[#FCEAE6] text-[#C2441F]"],
  ["Google Sheets", "Read and edit your spreadsheets", TableCellsIcon, "bg-[#E4F4EF] text-[#1F7A69]"],
  ["Google Drive", "Only files AutoFlow creates or opens", CircleStackIcon, "bg-[#FBF0DA] text-[#8A5A0B]"],
]

const SCOPES = ["gmail.readonly", "gmail.send", "spreadsheets", "drive.file"]

const EXAMPLE_TOKEN = `{
  "refresh_token": "...",
  "client_id": "...",
  "client_secret": "...",
  "token_uri": "https://oauth2.googleapis.com/token"
}`

const STATUS = {
  connected: ["good", "Connected"],
  disconnected: ["muted", "Not connected"],
  checking: ["muted", "Checking…"],
  unknown: ["warn", "Status unavailable"],
}

export default function GoogleConnection({ status, connecting, onConnect, onSaveToken, disabled }) {
  const [token, setToken] = useState("")
  const [saving, setSaving] = useState(false)
  const connected = status === "connected"
  const [tone, label] = STATUS[status] || STATUS.unknown
  const looksWrong = token.trim() !== "" && !token.trim().startsWith("{")

  const saveToken = async () => {
    setSaving(true)
    const result = await onSaveToken(token)
    setSaving(false)
    if (result.success) setToken("")
  }

  return (
    <section aria-labelledby="google-account-title" className={`overflow-hidden text-[#241812] ${surface}`}>
      <div className="grid lg:grid-cols-[1fr_1fr]">
        <div className="flex flex-col p-5 sm:p-7">
          <div className="flex items-center justify-between gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#EFE8DF] bg-white shadow-sm">
              <GoogleMark />
            </span>
            <span role="status">
              <Pill tone={tone}>{label}</Pill>
            </span>
          </div>
          <h2 id="google-account-title" className="mt-4 text-xl font-bold tracking-tight">
            {connected ? "Google is connected" : "Connect your Google account"}
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[#736357]">
            {connected
              ? "Your Gmail, Sheets and Drive steps run on this connection."
              : "Connect once so that Gmail, Sheets and Drive steps can run on your own account."}
          </p>
          <div className="mt-auto pt-5">
            <button
              type="button"
              onClick={onConnect}
              disabled={connecting}
              className={`${connected ? secondary : primary} w-full !px-6 !py-2.5 !text-sm sm:w-auto`}
            >
              {connecting && <Spinner />}
              {connecting ? "Opening Google…" : connected ? "Reconnect Google" : "Connect Google"}
            </button>
            <p className="mt-2.5 text-xs text-[#8A7C72]">You sign in on Google&apos;s page. The connection is then saved for you.</p>
          </div>
        </div>

        <div className="border-t border-[#EFE8DF] bg-[#FCFAF7] p-5 sm:p-7 lg:border-l lg:border-t-0">
          <p className="mb-3 text-[13px] font-bold">What AutoFlow can do</p>
          <ul className="space-y-2.5">
            {ACCESS.map(([name, text, Icon, colours]) => (
              <li key={name} className="flex items-center gap-3 rounded-xl border border-[#EFE8DF] bg-white p-3">
                <span aria-hidden="true" className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${colours}`}>
                  <Icon className="h-[18px] w-[18px]" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold">{name}</p>
                  <p className="text-xs text-[#736357]">{text}</p>
                </div>
                {connected && <CheckCircleIcon aria-label="Allowed" className="h-5 w-5 shrink-0 text-[#2EA38D]" />}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <details className="group border-t border-[#EFE8DF]">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 text-[13px] font-semibold text-[#5F5047] hover:bg-[#FCFAF7] hover:text-[#241812] sm:px-7 [&::-webkit-details-marker]:hidden">
          Advanced: paste a token yourself
          <ChevronDownIcon aria-hidden="true" className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" />
        </summary>
        <div className="grid gap-5 px-5 pb-5 pt-1 sm:px-7 lg:grid-cols-[1.4fr_1fr]">
          <div className="min-w-0">
            <label htmlFor="google-token-json" className="mb-1.5 block text-[13px] font-semibold">Google OAuth token JSON</label>
            <textarea
              id="google-token-json"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              disabled={disabled}
              aria-invalid={looksWrong || undefined}
              rows={6}
              spellCheck={false}
              autoComplete="off"
              placeholder={connected ? "A token is saved. Paste a new one to replace it." : EXAMPLE_TOKEN}
              className="auth-field w-full resize-y rounded-xl border border-[#E0D6CA] bg-[#FCFAF7] px-3 py-2 font-mono text-xs leading-relaxed text-[#241812] outline-none placeholder:text-[#A89C94] focus:border-[#EB5E3D] focus:bg-white focus:ring-4 focus:ring-[#EB5E3D]/15 disabled:opacity-60"
            />
            {looksWrong && (
              <p role="alert" className="mt-1 text-xs font-medium text-[#9F2A16]">
                This does not look like token JSON. It should start with {"{"}.
              </p>
            )}
            <button
              type="button"
              onClick={saveToken}
              disabled={disabled || saving || looksWrong || !token.trim()}
              className={`${primary} mt-3`}
            >
              {saving && <Spinner />}
              {saving ? "Saving…" : "Save token"}
            </button>
          </div>
          <div>
            <p className="text-xs leading-relaxed text-[#736357]">
              You can create a token in{" "}
              <a
                href="https://developers.google.com/oauthplayground"
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-[#C2441F] underline underline-offset-2"
              >
                Google OAuth Playground
              </a>{" "}
              using your own OAuth client, with these scopes:
            </p>
            <ul className="mt-2.5 flex flex-wrap gap-1.5">
              {SCOPES.map((scope) => (
                <li key={scope} className="rounded-md border border-[#E5DCD0] bg-[#FCFAF7] px-2 py-1 font-mono text-[11px] text-[#5F5047]">{scope}</li>
              ))}
            </ul>
          </div>
        </div>
      </details>
    </section>
  )
}

function GoogleMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" className="h-7 w-7">
      <path fill="#4285F4" d="M45.1 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h11.8c-.5 2.8-2.1 5.1-4.4 6.7v5.5h7.1c4.2-3.8 6.6-9.5 6.6-16.2z" />
      <path fill="#34A853" d="M24 46c5.9 0 10.9-2 14.5-5.3l-7.1-5.5c-2 1.3-4.5 2.1-7.4 2.1-5.7 0-10.5-3.8-12.3-9H4.4v5.7C8 41.1 15.4 46 24 46z" />
      <path fill="#FBBC05" d="M11.7 28.3c-.4-1.3-.7-2.8-.7-4.3s.3-3 .7-4.3V14H4.4C2.9 17 2 20.4 2 24s.9 7 2.4 10z" />
      <path fill="#EA4335" d="M24 10.7c3.2 0 6.1 1.1 8.4 3.3l6.3-6.3C34.9 4.1 29.9 2 24 2 15.4 2 8 6.9 4.4 14l7.3 5.7c1.8-5.2 6.6-9 12.3-9z" />
    </svg>
  )
}
