"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowRightIcon, ExclamationTriangleIcon, MagnifyingGlassIcon } from "@heroicons/react/24/outline"
import AppShell, { PageBody, PageHeader } from "../../components/shell/AppShell"
import Hero, { HeroText } from "../../components/shell/Hero"
import FlowPreview from "../../components/shell/FlowPreview"
import { Empty, SearchBox, Segmented, Toolbar } from "../../components/shell/Toolbar"
import { primary, secondary, surface } from "../../components/shell/ui"
import { nodeType, stepWarnings } from "../../lib/nodeTypes"
import { TEMPLATES } from "../../lib/templates"

const CATEGORIES = ["All", ...new Set(TEMPLATES.map((template) => template.category))]
const LEVELS = ["Any level", "Starter", "Intermediate", "Advanced"]

const LEVEL_COLOURS = {
  Starter: "bg-[#E4F4EF] text-[#1F7A69]",
  Intermediate: "bg-[#FBF0DA] text-[#8A5A0B]",
  Advanced: "bg-[#FCEAE6] text-[#B33A18]",
}

const FEATURED = TEMPLATES.find((template) => template.title === "Inbound Lead Qualification") || TEMPLATES[0]

export default function TemplatesPage() {
  return (
    <AppShell>
      <Templates />
    </AppShell>
  )
}

function Templates() {
  const router = useRouter()
  const [category, setCategory] = useState("All")
  const [level, setLevel] = useState("Any level")
  const [query, setQuery] = useState("")

  const search = query.trim().toLowerCase()
  const shown = TEMPLATES.filter(
    (template) =>
      (category === "All" || template.category === category) &&
      (level === "Any level" || template.level === level) &&
      [template.title, template.desc, template.useCase, ...template.tags].join(" ").toLowerCase().includes(search),
  )

  // The editor picks the template up from here when it opens
  const use = (template) => {
    try {
      localStorage.setItem("af_pending_template", JSON.stringify({ nodes: template.nodes, edges: template.edges }))
    } catch { /* storage unavailable: the editor opens empty */ }
    router.push("/")
  }

  const clear = () => {
    setCategory("All")
    setLevel("Any level")
    setQuery("")
  }

  return (
    <PageBody>
      <PageHeader title="Templates" description="Start from a ready-made workflow and make it yours." />

      <Hero label="Featured template">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <HeroText title={FEATURED.title} text={FEATURED.desc}>
            <button type="button" onClick={() => use(FEATURED)} className={primary}>
              Use this template
              <ArrowRightIcon aria-hidden="true" className="h-4 w-4" />
            </button>
            <span className="rounded-lg bg-white/[0.08] px-2.5 py-1.5 text-xs font-medium text-[#E5D9CC]">Featured</span>
          </HeroText>
          <ol className="w-full space-y-1.5 lg:w-[360px] lg:shrink-0">
            {FEATURED.nodes.map((node, i) => {
              const { icon: Icon, label } = nodeType(node.type)
              return (
                <li key={node.id} className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#30221B] px-3 py-2">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/[0.08] text-[#F29B83]">
                    <Icon aria-hidden="true" className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{node.data.label}</span>
                  <span className="hidden text-[11px] text-[#A8998E] min-[400px]:block">{label}</span>
                  <span className="w-4 text-right font-mono text-[11px] text-[#A8998E]">{i + 1}</span>
                </li>
              )
            })}
          </ol>
        </div>
      </Hero>

      <Toolbar>
        <Segmented label="Category" options={CATEGORIES} value={category} onChange={setCategory} />
        <SearchBox label="Search templates" value={query} onChange={setQuery} />
      </Toolbar>
      <div className="-mt-2.5 mb-5 flex flex-wrap items-center justify-between gap-3">
        <Segmented label="Level" options={LEVELS} value={level} onChange={setLevel} />
        <p role="status" className="text-xs font-semibold text-[#736357]">
          {shown.length} {shown.length === 1 ? "template" : "templates"}
        </p>
      </div>

      {shown.length > 0 ? (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((template) => (
            <TemplateCard key={template.id} template={template} onUse={() => use(template)} />
          ))}
        </ul>
      ) : (
        <Empty icon={MagnifyingGlassIcon} title="No template matches that" text="Try another word, or clear the filters.">
          <button type="button" onClick={clear} className={secondary}>Clear filters</button>
        </Empty>
      )}
    </PageBody>
  )
}

function TemplateCard({ template, onUse }) {
  const warnings = stepWarnings(template.nodes)
  return (
    <li className={`group flex flex-col overflow-hidden transition-all hover:-translate-y-0.5 hover:border-[#CDBBA6] ${surface}`}>
      <FlowPreview nodes={template.nodes} />
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-[15px] font-bold leading-snug text-[#241812]">{template.title}</h2>
          <span className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${LEVEL_COLOURS[template.level]}`}>
            {template.level}
          </span>
        </div>
        <p className="mt-1.5 text-[13px] leading-relaxed text-[#736357]">{template.desc}</p>
        <p className="mt-2 text-xs leading-relaxed text-[#8A7C72]">
          <span className="font-semibold text-[#5F5047]">Good for:</span> {template.useCase}
        </p>
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {template.tags.map((tag) => (
            <li key={tag} className="rounded-md border border-[#E5DCD0] px-2 py-0.5 text-[11px] font-medium text-[#5F5047]">{tag}</li>
          ))}
        </ul>
        {warnings.map((warning) => (
          <p key={warning} className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-[#8A5A0B]">
            <ExclamationTriangleIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
            {warning}
          </p>
        ))}
        <div className="mt-auto flex items-center justify-between gap-3 pt-4">
          <span className="text-xs font-semibold text-[#8A7C72]">
            {template.nodes.length} steps · {template.category}
          </span>
          <button
            type="button"
            onClick={onUse}
            aria-label={`Use the ${template.title} template`}
            className={`${secondary} !px-3 !py-1.5 group-hover:!border-[#EB5E3D] group-hover:!bg-[#EB5E3D] group-hover:!text-white`}
          >
            Use template
            <ArrowRightIcon aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </li>
  )
}
