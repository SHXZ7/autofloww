"use client"

/** Who is signed in, and how set up the account is. Each figure opens its section. */

import Hero, { Meter } from "../shell/Hero"

export default function SettingsBanner({ user, keys, onOpen }) {
  const ready = keys.status === "ready"
  const pending = keys.status === "loading" ? "…" : "–"
  const workspace = user.profile?.workspace || "My Workspace"

  return (
    <Hero
      label="Account overview"
      figures={[
        {
          label: "Google",
          value: ready ? (keys.google ? "Linked" : "Not yet") : pending,
          bar: <Meter share={ready && keys.google ? 1 : 0} />,
          onClick: () => onOpen("api"),
        },
        {
          label: "Services",
          value: ready ? `${keys.connected} of ${keys.available}` : pending,
          bar: <Meter share={ready ? keys.connected / keys.available : 0} />,
          onClick: () => onOpen("api"),
        },
        { label: "Plan", value: "Free", bar: <Meter share={1} colour="#EB5E3D" />, onClick: () => onOpen("plan") },
      ]}
    >
      <div className="flex min-w-0 items-center gap-4">
        <span aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#EB5E3D] font-display text-2xl font-bold text-white sm:h-16 sm:w-16">
          {(user.name?.trim()[0] || "U").toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="truncate font-display text-xl font-bold tracking-tight sm:text-2xl">{user.name}</p>
          <p className="truncate text-[13px] text-[#B9ABA0]">{user.email}</p>
          <p className="mt-1.5 inline-block max-w-full truncate rounded-md bg-white/[0.08] px-2 py-0.5 align-top text-xs font-medium text-[#E5D9CC]">
            {workspace}
          </p>
        </div>
      </div>
    </Hero>
  )
}
