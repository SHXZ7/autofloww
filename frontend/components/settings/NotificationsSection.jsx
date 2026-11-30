"use client"

import { useState } from "react"
import { BoltIcon, EnvelopeIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline"
import { useAuthStore } from "../../stores/authStore"
import { Notice, Panel, SaveActions, Switch } from "../shell/ui"

const OPTIONS = [
  ["email", "Account email", "Updates about your account.", EnvelopeIcon],
  ["workflow", "Workflow results", "When a workflow finishes or fails.", BoltIcon],
  ["errors", "Error alerts", "When something goes badly wrong.", ExclamationTriangleIcon],
]

export default function NotificationsSection({ notify }) {
  const user = useAuthStore((state) => state.user)
  const updateUserProfile = useAuthStore((state) => state.updateUserProfile)
  const [edits, setEdits] = useState({})
  const [saving, setSaving] = useState(false)

  const saved = Object.fromEntries(OPTIONS.map(([key]) => [key, user?.profile?.notifications?.[key] ?? true]))
  const values = { ...saved, ...edits }
  const dirty = OPTIONS.some(([key]) => values[key] !== saved[key])

  const save = async () => {
    setSaving(true)
    const result = await updateUserProfile({ notifications: values })
    setSaving(false)
    if (result.success) {
      setEdits({})
      notify("Notification preferences saved")
    } else {
      notify(result.error || "Could not save your preferences", "error")
    }
  }

  return (
    <div>
      <Panel
        title="Email notifications"
        description="Choose what you would like to hear about."
        onSubmit={save}
        footer={<SaveActions dirty={dirty} saving={saving} onReset={() => setEdits({})} />}
      >
        <div className="mb-5">
          <Notice>
            Your choices are saved, but AutoFlow does not send these emails yet. Check Runs to see how your workflows did.
          </Notice>
        </div>
        <div className="divide-y divide-[#EFE8DF]">
          {OPTIONS.map(([key, label, description, icon]) => (
            <Switch
              key={key}
              icon={icon}
              label={label}
              description={description}
              checked={values[key]}
              onChange={(checked) => setEdits((previous) => ({ ...previous, [key]: checked }))}
            />
          ))}
        </div>
      </Panel>
    </div>
  )
}
