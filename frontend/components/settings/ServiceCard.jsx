/** One service: what it is, whether it is connected, and the button to change that. */

import ServiceMark from "./ServiceMark"
import { Pill, secondary, surface } from "../shell/ui"

export default function ServiceCard({ service, tone, status, action, onClick, tag, busy }) {
  const connected = tone === "good"
  const quiet = tone === "muted"
  return (
    <li className={`flex flex-col p-4 transition-all hover:-translate-y-0.5 hover:border-[#CDBBA6] ${surface} ${connected ? "!border-[#A9D8CC]" : ""}`}>
      <div className="flex items-start justify-between gap-3">
        <ServiceMark service={service} />
        <Pill tone={tone}>{status}</Pill>
      </div>
      <div className="mt-3.5 flex flex-wrap items-center gap-x-2 gap-y-1">
        <h3 className="text-[15px] font-bold text-[#241812]">{service.name}</h3>
        {tag && <span className="rounded-md bg-[#F6F1EA] px-1.5 py-0.5 text-[11px] font-semibold text-[#736357]">{tag}</span>}
      </div>
      <p className="mt-1 flex-1 text-[13px] leading-relaxed text-[#736357]">{service.about}</p>
      <button
        type="button"
        onClick={onClick}
        disabled={busy}
        aria-label={`${action} ${service.name}`}
        className={`${secondary} mt-4 w-full ${quiet ? "!bg-[#F6F1EA] hover:!bg-white" : ""}`}
      >
        {action}
      </button>
    </li>
  )
}

/** The pill and button wording for a service, from how many of its keys are saved. */
export function serviceState({ saved, total, server }) {
  if (server) return { tone: "good", status: "Server configured", action: "Manage" }
  if (saved === total) return { tone: "good", status: "Connected", action: "Manage" }
  if (saved > 0) return { tone: "warn", status: `${saved} of ${total} saved`, action: "Manage" }
  return { tone: "muted", status: "Not connected", action: "Connect" }
}
