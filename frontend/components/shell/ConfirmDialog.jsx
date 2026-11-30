"use client"

/** Asks before something that cannot easily be undone. Cancel is focused first. */

import { useState } from "react"
import { TrashIcon } from "@heroicons/react/24/outline"
import Modal from "./Modal"
import { Spinner, primary, secondary } from "./ui"

export default function ConfirmDialog({ title, text, action, onConfirm, onClose, icon, tone = "danger" }) {
  const [busy, setBusy] = useState(false)

  const confirm = async () => {
    setBusy(true)
    await onConfirm()
  }

  return (
    <Modal
      title={title}
      description={text}
      icon={icon || <TrashIcon className="h-5 w-5" />}
      tone={tone}
      locked={busy}
      onClose={onClose}
      width="max-w-[400px]"
      footer={
        <>
          <button type="button" data-autofocus onClick={onClose} disabled={busy} className={secondary}>Cancel</button>
          <button type="button" onClick={confirm} disabled={busy} className={primary}>
            {busy && <Spinner />}
            {action}
          </button>
        </>
      }
    />
  )
}
