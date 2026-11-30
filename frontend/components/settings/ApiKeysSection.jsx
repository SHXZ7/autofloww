"use client"

import { useState } from "react"
import { PlusIcon } from "@heroicons/react/24/outline"
import GoogleConnection from "./GoogleConnection"
import ServiceDialog from "./ServiceDialog"
import ServiceMark from "./ServiceMark"
import ServiceCard, { serviceState } from "./ServiceCard"
import { useConnectGoogle } from "./useConnectGoogle"
import { SearchBox, Segmented } from "../shell/Toolbar"
import { CATEGORIES, SERVICES } from "./services"
import { Spinner, secondary, surface } from "../shell/ui"

export default function ApiKeysSection({ notify, keys }) {
  const { connect: connectGoogle, connecting } = useConnectGoogle(notify)
  const [category, setCategory] = useState("All")
  const [query, setQuery] = useState("")
  const [editing, setEditing] = useState(null)

  // The Gmail trigger reads gmail_token_json, so a pasted token fills both,
  // the same way the one-click connection does on the server
  const saveGoogleToken = async (token) => {
    const result = await keys.save({ google_token_json: token, gmail_token_json: token })
    notify(result.success ? "Google token saved" : result.error || "Could not save the token", result.success ? "success" : "error")
    return result
  }

  const saveService = async (values) => {
    const result = await keys.save(values)
    if (result.success) {
      notify(`${editing.name} saved`)
      setEditing(null)
    }
    return result
  }

  const search = query.trim().toLowerCase()
  const matches = (service) => service.name.toLowerCase().includes(search)
  const cards = SERVICES.filter(
    (service) => !service.unused && (category === "All" || CATEGORIES.find((item) => item.label === category)?.id === service.category) && matches(service),
  )
  const later = SERVICES.filter((service) => service.unused && matches(service))
  const googleStatus =
    keys.status === "loading" ? "checking" : keys.status === "error" ? "unknown" : keys.google ? "connected" : "disconnected"

  return (
    <div className="space-y-8">
      <GoogleConnection
        status={googleStatus}
        connecting={connecting}
        onConnect={connectGoogle}
        onSaveToken={saveGoogleToken}
        disabled={keys.status !== "ready"}
      />

      <section aria-labelledby="services-title">
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 id="services-title" className="text-lg font-bold tracking-tight text-[#241812]">Services</h2>
            <p className="mt-1 text-[13px] text-[#736357]">Add a key to let your workflows use a service.</p>
          </div>
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <Segmented label="Filter by type" options={CATEGORIES.map((item) => item.label)} value={category} onChange={setCategory} />
            <SearchBox label="Search services" value={query} onChange={setQuery} />
          </div>
        </div>

        {keys.status === "loading" && (
          <div role="status" className={`flex items-center justify-center gap-2.5 py-14 text-sm text-[#736357] ${surface}`}>
            <Spinner className="h-5 w-5" />
            Loading your keys…
          </div>
        )}

        {keys.status === "error" && (
          <div role="alert" className={`flex flex-col items-center gap-3 px-4 py-12 text-center ${surface}`}>
            <p className="text-sm font-semibold text-[#241812]">Your keys could not be loaded</p>
            <p className="text-[13px] text-[#736357]">Check your connection and try again.</p>
            <button type="button" onClick={keys.retry} className={secondary}>Try again</button>
          </div>
        )}

        {keys.status === "ready" && (
          <ul className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
            {cards.map((service) => (
              <ServiceCard key={service.id} service={service} {...serviceState(keys.progress(service))} onClick={() => setEditing(service)} />
            ))}
          </ul>
        )}
        {keys.status === "ready" && cards.length === 0 && (
          <p className="rounded-2xl border border-dashed border-[#D9CCBD] px-4 py-10 text-center text-[13px] text-[#736357]">
            No service matches that.
          </p>
        )}
      </section>

      {keys.status === "ready" && later.length > 0 && (
        <section aria-labelledby="later-title" className="rounded-2xl border border-dashed border-[#D9CCBD] p-4 sm:p-5">
          <h2 id="later-title" className="text-sm font-bold text-[#241812]">Not used by workflows yet</h2>
          <p className="mt-1 text-[13px] text-[#736357]">You can save these keys now. Nothing reads them until support is added.</p>
          <ul className="mt-3.5 flex flex-wrap gap-2">
            {later.map((service) => {
              const { saved, total } = keys.progress(service)
              return (
                <li key={service.id}>
                  <button
                    type="button"
                    onClick={() => setEditing(service)}
                    className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#E5DCD0] bg-white py-1.5 pl-1.5 pr-3 text-[13px] font-semibold text-[#241812] transition-colors hover:border-[#241812]"
                  >
                    <ServiceMark service={service} size="h-7 w-7 text-xs" />
                    {service.name}
                    {saved === total ? (
                      <span className="text-xs text-[#1F7A69]">Saved</span>
                    ) : (
                      <PlusIcon aria-hidden="true" className="h-3.5 w-3.5 text-[#8A7C72]" />
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {editing && (
        <ServiceDialog
          key={editing.id}
          service={editing}
          isSaved={keys.isSaved}
          onSave={saveService}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}
