"use client"

import { useId, useState } from "react"
import { ChevronDownIcon } from "@heroicons/react/24/outline"
import { useAuthStore } from "../../stores/authStore"
import { Field, FieldNote } from "../auth/fields"
import { Panel, SaveActions } from "../shell/ui"

const TIMEZONES = [
  "UTC-8 (Pacific Time)",
  "UTC-5 (Eastern Time)",
  "UTC+0 (GMT)",
  "UTC+1 (CET)",
  "UTC+5:30 (IST)",
  "UTC+8 (CST)",
  "UTC+9 (JST)",
]

const isEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)

/** A card's worth of profile fields. Only what was edited is kept, and only that is sent. */
function useProfileForm(saved, validate, notify, message) {
  const updateUserProfile = useAuthStore((state) => state.updateUserProfile)
  const [edits, setEdits] = useState({})
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  const values = { ...saved, ...edits }
  const changed = Object.fromEntries(Object.entries(edits).filter(([key, value]) => value !== saved[key]))
  const dirty = Object.keys(changed).length > 0

  const set = (key) => (event) => {
    const { value } = event.target
    setEdits((previous) => ({ ...previous, [key]: value }))
    setErrors((previous) => ({ ...previous, [key]: undefined }))
  }

  const reset = () => {
    setEdits({})
    setErrors({})
  }

  const save = async () => {
    const found = validate(values)
    setErrors(found)
    if (Object.keys(found).length > 0 || !dirty) return
    setSaving(true)
    const result = await updateUserProfile(changed)
    setSaving(false)
    if (result.success) {
      setEdits({})
      notify(message)
    } else {
      notify(result.error || "Could not save your changes", "error")
    }
  }

  return { values, errors, dirty, saving, set, reset, save }
}

function Problem({ children }) {
  return children ? <FieldNote error>{children}</FieldNote> : null
}

export default function ProfileSection({ notify }) {
  const user = useAuthStore((state) => state.user)
  const timezoneId = useId()

  const account = useProfileForm(
    { name: user?.name || "", email: user?.email || "" },
    ({ name, email }) => ({
      ...(!name.trim() && { name: "Enter your name." }),
      ...(!isEmail(email) && { email: "Enter a valid email address." }),
    }),
    notify,
    "Profile saved",
  )

  const workspace = useProfileForm(
    {
      workspace: user?.profile?.workspace || "My Workspace",
      timezone: user?.profile?.timezone || "UTC-5 (Eastern Time)",
    },
    (values) => (values.workspace.trim() ? {} : { workspace: "Enter a workspace name." }),
    notify,
    "Workspace saved",
  )

  const zones = TIMEZONES.includes(workspace.values.timezone) ? TIMEZONES : [workspace.values.timezone, ...TIMEZONES]

  return (
    <div>
      <Panel
        title="Personal details"
        description="Your name, and the email address you sign in with."
        onSubmit={account.save}
        footer={<SaveActions dirty={account.dirty} saving={account.saving} onReset={account.reset} />}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Full name"
            value={account.values.name}
            onChange={account.set("name")}
            autoComplete="name"
            invalid={Boolean(account.errors.name)}
            hint={<Problem>{account.errors.name}</Problem>}
          />
          <Field
            label="Email address"
            type="email"
            value={account.values.email}
            onChange={account.set("email")}
            autoComplete="email"
            invalid={Boolean(account.errors.email)}
            hint={<Problem>{account.errors.email}</Problem>}
          />
        </div>
      </Panel>

      <Panel
        title="Workspace"
        description="What your workspace is called, and where you are."
        onSubmit={workspace.save}
        footer={<SaveActions dirty={workspace.dirty} saving={workspace.saving} onReset={workspace.reset} />}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Workspace name"
            value={workspace.values.workspace}
            onChange={workspace.set("workspace")}
            invalid={Boolean(workspace.errors.workspace)}
            hint={<Problem>{workspace.errors.workspace}</Problem>}
          />
          <div>
            <label htmlFor={timezoneId} className="mb-1.5 block text-sm font-medium text-[#241812]">Timezone</label>
            <div className="relative">
              <select
                id={timezoneId}
                value={workspace.values.timezone}
                onChange={workspace.set("timezone")}
                className="auth-field w-full cursor-pointer appearance-none rounded-xl border border-[#E0D6CA] bg-[#FCFAF7] py-2.5 pl-3.5 pr-10 text-base text-[#241812] outline-none focus:border-[#EB5E3D] focus:bg-white focus:ring-4 focus:ring-[#EB5E3D]/15 sm:text-sm"
              >
                {zones.map((zone) => (
                  <option key={zone}>{zone}</option>
                ))}
              </select>
              <ChevronDownIcon aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A7C72]" />
            </div>
            <FieldNote>Saved to your profile. Schedules still follow the server&apos;s clock.</FieldNote>
          </div>
        </div>
      </Panel>
    </div>
  )
}
