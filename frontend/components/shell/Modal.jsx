"use client"

/**
 * A centred pop-up. It is a modal <dialog>, so focus stays inside it and returns to the
 * button that opened it. Escape and a click outside close it unless `locked`.
 */

import { useId, useLayoutEffect, useRef } from "react"
import { XMarkIcon } from "@heroicons/react/24/outline"

const TONES = {
  danger: "bg-[#FDF1EF] text-[#C2441F]",
  neutral: "bg-[#F6F1EA] text-[#EB5E3D]",
  plain: "border border-[#EFE8DF] bg-white shadow-sm",
}

export default function Modal({ title, description = "", icon = null, tone = "neutral", footer = null, onClose, locked = false, width = "max-w-[420px]", focusInput = true, children }) {
  const dialog = useRef(null)
  const id = useId()

  // Closed while still on the page, or the browser cannot hand focus back
  useLayoutEffect(() => {
    const element = dialog.current
    if (!element.open) element.showModal()
    const focusTarget = element.querySelector("[data-autofocus]") || (focusInput ? element.querySelector("input, textarea") : null)
    focusTarget?.focus()
    return () => element.close()
  }, [focusInput])

  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${id}-title`}
      aria-describedby={description ? `${id}-text` : undefined}
      onCancel={(event) => { event.preventDefault(); if (!locked) onClose() }}
      onClick={(event) => { if (event.target === dialog.current && !locked) onClose() }}
      className={`m-auto w-[calc(100%-32px)] ${width} max-h-[min(640px,calc(100dvh-32px))] overflow-hidden rounded-2xl border border-[#E5DCD0] bg-white p-0 text-[#241812] shadow-[0_30px_70px_-30px_rgba(36,24,18,0.6)] backdrop:bg-[#241812]/45`}
    >
      <div className="flex max-h-[inherit] flex-col">
        <header className="flex items-start gap-3.5 p-5 pb-0 sm:p-6 sm:pb-0">
          {icon && (
            <span aria-hidden="true" className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${TONES[tone]}`}>
              {icon}
            </span>
          )}
          <div className="min-w-0 flex-1 pt-0.5">
            <h2 id={`${id}-title`} className="break-words text-lg font-bold leading-snug tracking-tight">{title}</h2>
            {description && <p id={`${id}-text`} className="mt-1 text-[13px] leading-relaxed text-[#736357]">{description}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={locked}
            aria-label="Close"
            className="-mr-1.5 -mt-1 grid size-11 shrink-0 cursor-pointer place-items-center rounded-lg text-[#8A7C72] hover:bg-[#F6F1EA] hover:text-[#241812] disabled:opacity-40 min-[901px]:size-8"
          >
            <XMarkIcon className="h-5 w-5" />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-5 sm:p-6">{children}</div>
        {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-[#EFE8DF] bg-[#FCFAF7] p-4">{footer}</footer>}
      </div>
    </dialog>
  )
}
