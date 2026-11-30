"use client"

import { useState } from "react"
import { ArrowLeftOnRectangleIcon, ComputerDesktopIcon } from "@heroicons/react/24/outline"
import { useAuthStore } from "../../stores/authStore"
import { ErrorBanner, FieldNote, PasswordField } from "../auth/fields"
import { IconTile, Panel, Spinner, primary, secondary } from "../shell/ui"

const EMPTY = { current: "", next: "", confirm: "" }

const STRENGTH = [
  ["Too short", "bg-[#C2441F]"],
  ["Okay", "bg-[#DDA449]"],
  ["Good", "bg-[#7FB86A]"],
  ["Strong", "bg-[#2EA38D]"],
]

/** A rough guide from length and variety. The only rule enforced is 6 characters. */
function strengthOf(password) {
  if (password.length < 6) return 0
  const mixed = /[a-z]/i.test(password) && /[^a-z]/i.test(password)
  return 1 + (password.length >= 10 ? 1 : 0) + (mixed && password.length >= 8 ? 1 : 0)
}

function Strength({ password }) {
  if (!password) return <FieldNote>Use at least 6 characters. Longer is better.</FieldNote>
  const level = strengthOf(password)
  const [label, colour] = STRENGTH[level]
  return (
    <div className="mt-2 flex items-center gap-3">
      <div aria-hidden="true" className="flex flex-1 gap-1">
        {[0, 1, 2].map((i) => (
          <span key={i} className={`h-1.5 flex-1 rounded-full transition-colors ${i < Math.max(level, 1) ? colour : "bg-[#EDE6DC]"}`} />
        ))}
      </div>
      <span role="status" className="w-16 text-right text-xs font-semibold text-[#736357]">{label}</span>
    </div>
  )
}

export default function SecuritySection({ notify }) {
  const email = useAuthStore((state) => state.user?.email)
  const changePassword = useAuthStore((state) => state.changePassword)
  const logout = useAuthStore((state) => state.logout)
  const [values, setValues] = useState(EMPTY)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  const field = (key) => ({
    value: values[key],
    invalid: Boolean(errors[key]),
    onChange: (event) => {
      const { value } = event.target
      setValues((previous) => ({ ...previous, [key]: value }))
      setErrors((previous) => ({ ...previous, [key]: undefined, general: undefined }))
    },
  })

  const save = async () => {
    const found = {
      ...(!values.current && { current: "Enter your current password." }),
      ...(values.next.length < 6 && { next: "Use at least 6 characters." }),
      ...(values.confirm !== values.next && { confirm: "The two passwords do not match." }),
    }
    setErrors(found)
    if (Object.keys(found).length > 0) return
    setSaving(true)
    const result = await changePassword(values.current, values.next)
    setSaving(false)
    if (result.success) {
      setValues(EMPTY)
      notify("Password changed")
    } else {
      setErrors({ general: result.error || "Could not change your password." })
    }
  }

  const started = Object.values(values).some(Boolean)

  return (
    <div>
      <Panel
        title="Password"
        description="Change the password you sign in with."
        onSubmit={save}
        footer={
          <>
            <p className="text-xs text-[#736357]">You stay signed in after changing it.</p>
            <button type="submit" disabled={!started || saving} className={primary}>
              {saving && <Spinner />}
              {saving ? "Updating…" : "Update password"}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <ErrorBanner>{errors.general}</ErrorBanner>
          <div className="sm:max-w-[calc(50%-8px)]">
            <PasswordField
              label="Current password"
              autoComplete="current-password"
              {...field("current")}
              hint={errors.current && <FieldNote error>{errors.current}</FieldNote>}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <PasswordField
              label="New password"
              autoComplete="new-password"
              {...field("next")}
              hint={errors.next ? <FieldNote error>{errors.next}</FieldNote> : <Strength password={values.next} />}
            />
            <PasswordField
              label="Confirm new password"
              autoComplete="new-password"
              {...field("confirm")}
              hint={errors.confirm && <FieldNote error>{errors.confirm}</FieldNote>}
            />
          </div>
        </div>
      </Panel>

      <Panel title="Session" description="Where you are signed in right now.">
        <div className="flex flex-wrap items-center gap-3.5">
          <IconTile icon={ComputerDesktopIcon} />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-[#241812]">This browser</p>
            <p className="truncate text-[13px] text-[#736357]">Signed in as {email}</p>
          </div>
          <button type="button" onClick={logout} className={`${secondary} w-full enabled:hover:!border-[#C2441F] enabled:hover:!text-[#C2441F] sm:w-auto`}>
            <ArrowLeftOnRectangleIcon aria-hidden="true" className="h-4 w-4" />
            Sign out
          </button>
        </div>
      </Panel>
    </div>
  )
}
