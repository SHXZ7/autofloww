"use client"

import {
  ClockIcon,
  CircleStackIcon,
  DocumentChartBarIcon,
  DocumentTextIcon,
  EnvelopeIcon,
  LinkIcon,
  MegaphoneIcon,
  PencilSquareIcon,
} from "@heroicons/react/24/outline"
import LogoSlider from "../LogoSlider"

const CAPABILITIES = [
  ["Document Intelligence", DocumentTextIcon, "#EB5E3D"],
  ["Content Creation", PencilSquareIcon, "#DDA449"],
  ["Data Pipelines", CircleStackIcon, "#2EA38D"],
  ["AI Report Generation", DocumentChartBarIcon, "#5B9EB5"],
  ["Social Media Automation", MegaphoneIcon, "#8B93F8"],
  ["Email Campaigns", EnvelopeIcon, "#EB5E3D"],
  ["Webhook Triggers", LinkIcon, "#2EA38D"],
  ["Scheduled AI Tasks", ClockIcon, "#DDA449"],
]

function chips(list) {
  return list.map(([label, Icon, colour]) => (
    <div
      key={label}
      className="flex items-center gap-3 whitespace-nowrap rounded-full border border-white/10 bg-white/[0.04] px-6 py-3.5 transition-colors hover:border-[#EB5E3D]/60 hover:bg-white/[0.08]"
    >
      <Icon className="h-5 w-5 shrink-0" style={{ color: colour }} />
      <span className="text-[15px] font-semibold text-[#F6F1EA]">{label}</span>
    </div>
  ))
}

/** Two bands of capabilities drifting in opposite directions. */
export default function CapabilityMarquee() {
  const second = [...CAPABILITIES.slice(4), ...CAPABILITIES.slice(0, 4)]
  const size = "[&_.logo-slider__item]:w-[290px] [&_.logo-slider__item]:h-[68px]"

  return (
    <section id="use-cases" aria-label="Things we can do" className="relative border-y border-white/[0.07] py-10 sm:py-14">
      <p className="mb-6 text-center font-mono text-xs font-bold uppercase tracking-[0.22em] text-[#8A7C72]">
        Things we can do
      </p>
      <LogoSlider speed={40} pauseOnHover showBlur={false} className={size} logos={chips(CAPABILITIES)} />
      <LogoSlider speed={48} direction="right" pauseOnHover showBlur={false} className={size} logos={chips(second)} />
    </section>
  )
}
