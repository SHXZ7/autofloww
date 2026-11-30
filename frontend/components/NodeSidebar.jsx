"use client"

/**
 * The list of steps beside the canvas. Click a step to add it, or drag it onto the canvas
 * to place it.
 */

import { useState } from "react"
import { ExclamationTriangleIcon, MagnifyingGlassIcon, PlusIcon } from "@heroicons/react/24/outline"
import { useFlowStore } from "../stores/flowStore"
import { STEP_GROUPS, nodeType, stepWarning } from "../lib/nodeTypes"

// The canvas reads this when a step is dropped on it
export const STEP_DRAG_TYPE = "application/x-autoflow-step"

export default function NodeSidebar({ onAdded }) {
  const addNode = useFlowStore((state) => state.addNode)
  const [query, setQuery] = useState("")

  const search = query.trim().toLowerCase()
  const groups = STEP_GROUPS.map((group) => ({
    ...group,
    steps: group.steps.filter(([type, about]) => `${nodeType(type).label} ${about}`.toLowerCase().includes(search)),
  })).filter((group) => group.steps.length > 0)

  const add = (type) => {
    addNode(type)
    onAdded?.(type)
  }

  return (
    <div className="flex h-full flex-col bg-white text-[#241812]">
      <div className="border-b border-[#EFE8DF] p-3">
        <label className="relative block">
          <span className="sr-only">Search steps</span>
          <MagnifyingGlassIcon aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A7C72]" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search steps"
            className="auth-field w-full rounded-lg border border-[#E5DCD0] bg-[#FCFAF7] py-2 pl-9 pr-3 text-base text-[#241812] outline-none placeholder:text-[#A89C94] focus:border-[#EB5E3D] focus:bg-white focus:ring-4 focus:ring-[#EB5E3D]/15 sm:text-[13px]"
          />
        </label>
        <p className="mt-2 px-0.5 text-[11px] text-[#8A7C72]">Click to add, or drag onto the canvas.</p>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4 pt-1">
        {groups.length === 0 && <p className="px-3 py-8 text-center text-[13px] text-[#736357]">No step matches that.</p>}
        {groups.map((group) => (
          <section key={group.title} aria-label={group.title} className="mt-3">
            <h3 className="mb-1 px-2 text-[11px] font-semibold text-[#8A7C72]">{group.title}</h3>
            <ul>
              {group.steps.map(([type, about]) => {
                const { label, icon: Icon, colour } = nodeType(type)
                const warning = stepWarning(type)
                return (
                  <li key={type}>
                    <button
                      type="button"
                      draggable
                      onDragStart={(event) => {
                        event.dataTransfer.setData(STEP_DRAG_TYPE, type)
                        event.dataTransfer.effectAllowed = "move"
                      }}
                      onClick={() => add(type)}
                      title={warning || `Add ${label}`}
                      className="group flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-[#F6F1EA] active:cursor-grabbing"
                    >
                      <span
                        aria-hidden="true"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white shadow-sm"
                        style={{ backgroundColor: colour }}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-[13px] font-semibold">
                          {label}
                          {warning && <ExclamationTriangleIcon aria-label="Does not run yet" className="h-3.5 w-3.5 shrink-0 text-[#B7791F]" />}
                        </span>
                        <span className="block truncate text-[11px] leading-snug text-[#8A7C72]">{warning || about}</span>
                      </span>
                      <PlusIcon aria-hidden="true" className="h-4 w-4 shrink-0 text-[#A89C94] opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}
