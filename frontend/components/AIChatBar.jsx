"use client"
import { useState, useRef, useEffect, useMemo } from "react"
import {
  SparklesIcon,
  ArrowUpIcon,
  PlusIcon,
  ChevronDownIcon,
  Square3Stack3DIcon,
  CheckIcon,
  XMarkIcon,
  ArrowPathIcon,
  AdjustmentsHorizontalIcon,
  ChevronRightIcon,
} from "@heroicons/react/24/outline"
import { useEditorField, useFlowStore } from "../stores/flowStore"
import { nodeType } from "../lib/nodeTypes"
import { removeDraftStep, stepName } from "../lib/draft"
import VoiceInput from "./VoiceInput"
import Modal from "./shell/Modal"

function ComposerMenu({ mobile, title, onClose, className, children }) {
  if (mobile) return <Modal title={title} onClose={onClose} focusInput={false}>{children}</Modal>
  return <div className={className}>{children}</div>
}

const WORKFLOW_PRESETS = [
  {
    title: "Invoice email to Sheets and Discord",
    desc: "Gmail, AI, Google Sheets, Discord",
    prompt: "When a new email with \"invoice\" in the subject arrives in Gmail, have AI pull out the vendor, invoice number and total, add them as a row in Google Sheets, and post a short note to Discord."
  },
  {
    title: "Daily tip to Slack",
    desc: "Schedule, AI, Slack",
    prompt: "Every weekday at 9 AM, have AI write one short, practical productivity tip and post it to my Slack channel."
  },
  {
    title: "Feedback webhook with alert",
    desc: "Webhook, AI, Email",
    prompt: "When another app sends customer feedback to my webhook, have AI rate the sentiment as positive, neutral or negative, and email me the feedback if it is negative."
  },
  {
    title: "Weekly report to Drive",
    desc: "Schedule, AI, Report, Google Drive",
    prompt: "Every Friday at 5 PM, have AI write a short summary of the week, turn it into a PDF report, and save it to Google Drive."
  }
]

const EXAMPLE_PROMPTS = WORKFLOW_PRESETS.map((preset) => preset.prompt)

// Extract Google Spreadsheet ID from full URL or return ID string
function cleanSpreadsheetId(val) {
  if (!val) return ""
  const trimmed = val.trim()
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/)
  return match ? match[1] : trimmed
}


// Clean Notion database URL or ID
function cleanNotionDatabaseId(input) {
  if (!input) return ""
  const trimmed = input.trim()
  if (trimmed.includes("/")) {
    const lastPart = trimmed.split("/").pop().split("?")[0]
    return lastPart.includes("-") ? lastPart.split("-").pop() : lastPart
  }
  return trimmed
}

// Inspect workflow nodes to detect which services need required inputs
// Set of keys that are automatically handled by AutoFlow (Settings API keys, auto-discovery, auto-creation, or upstream data)
const AUTO_HANDLED_KEYS = new Set([
  "database_id",
  "spreadsheet_id",
  "base_id",
  "api_key",
  "token",
  "notion_token",
  "title",
  "content",
  "range",
  "values",
  "table_name",
  "fields",
  "channel"
])

// Inspect workflow nodes to detect which services need required inputs
function detectRequiredConfigs(workflow) {
  if (!workflow || !Array.isArray(workflow.nodes)) return []

  // If AI generator dynamically returned required_inputs, filter out auto-handled keys
  if (Array.isArray(workflow.requiredInputs) && workflow.requiredInputs.length > 0) {
    const filtered = []
    for (const req of workflow.requiredInputs) {
      const node = workflow.nodes.find((n) => n.id === req.nodeId)
      const data = node?.data || {}
      const manualFields = (req.fields || []).filter((f) => !AUTO_HANDLED_KEYS.has(f.key))
      if (manualFields.length > 0) {
        filtered.push({
          ...req,
          nodeType: node?.type || req.service,
          fields: manualFields.map((f) => ({
            ...f,
            defaultValue: data[f.key] || f.defaultValue || "",
            transform: f.key === "spreadsheet_id" ? cleanSpreadsheetId : f.key === "database_id" ? cleanNotionDatabaseId : undefined,
          })),
        })
      }
    }
    return filtered
  }

  return []
}

export default function AIChatBar({
  agent = false,
  blocked = false,
  prompt,
  setPrompt,
  isGenerating,
  onGenerate,
  onModify,
  onRegenerate,
  hasNodes = false,
  isMobile = false,
  model,
  setModel,
  pendingWorkflow = null,
  pendingSummary = "",
  onApplyPending = () => {},
  onDiscardPending = () => {},
  onUpdatePendingWorkflow = () => {},
  generateError = "",
  showDraftSteps = true,
  dockCollapsed = false,
  setDockCollapsed = () => {},
}) {
  const [activeExampleIndex, setActiveExampleIndex] = useState(0)
  const [modelDropdownOpen, setModelDropdownOpen] = useState(false)
  const [presetsDropdownOpen, setPresetsDropdownOpen] = useState(false)
  const [contextMenuOpen, setContextMenuOpen] = useState(false)
  const [wandPulsing, setWandPulsing] = useState(false)
  const [serviceFormValues, setServiceFormValues] = useEditorField("serviceFormValues")
  const [isRefreshingModels, setIsRefreshingModels] = useState(false)

  const storeAvailableModels = useFlowStore((s) => s.availableModels)
  const fetchAvailableModels = useFlowStore((s) => s.fetchAvailableModels)
  const storeModel = useFlowStore((s) => s.model)
  const storeSetModel = useFlowStore((s) => s.setModel)

  const activeModel = model || storeModel
  const handleSetModel = setModel || storeSetModel

  useEffect(() => {
    if (fetchAvailableModels) {
      fetchAvailableModels()
    }
  }, [fetchAvailableModels])

  const handleRefreshModels = async (e) => {
    if (e) e.stopPropagation()
    setIsRefreshingModels(true)
    try {
      if (fetchAvailableModels) {
        await fetchAvailableModels()
      }
    } finally {
      setIsRefreshingModels(false)
    }
  }

  const textareaRef = useRef(null)
  const dropdownRef = useRef(null)

  const activeExample = EXAMPLE_PROMPTS[activeExampleIndex]
  const requiredConfigs = useMemo(() => detectRequiredConfigs(pendingWorkflow), [pendingWorkflow])
  const needsConfiguration = requiredConfigs.length > 0

  // When a new pending workflow arrives, initialize or preserve existing service form values
  useEffect(() => {
    if (pendingWorkflow && requiredConfigs.length > 0) {
      setServiceFormValues((prev) => {
        const nextValues = { ...prev }
        requiredConfigs.forEach((config) => {
          if (!nextValues[config.nodeId]) {
            nextValues[config.nodeId] = {}
            config.fields.forEach((field) => {
              nextValues[config.nodeId][field.key] = field.defaultValue || ""
            })
          }
        })
        return nextValues
      })
    }
  }, [pendingWorkflow, requiredConfigs, setServiceFormValues])

  // Close dropdowns when clicking outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setModelDropdownOpen(false)
        setPresetsDropdownOpen(false)
        setContextMenuOpen(false)
      }
    }
    document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [])

  // Auto-resize textarea based on content
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto"
      textareaRef.current.style.height = agent && hasNodes && !prompt ? "26px" : `${Math.min(textareaRef.current.scrollHeight, 180)}px`
    }
  }, [prompt, agent, hasNodes])

  // Unified submit handler: handles modifying pending workflow, modifying canvas, or generating new
  const handleSubmit = () => {
    const text = (prompt || "").trim()
    if (!text || blocked || isGenerating || !liveModels.length) return

    if (pendingWorkflow) {
      if (onModify) {
        onModify(text, pendingWorkflow)
      } else {
        onGenerate(text)
      }
    } else if (hasNodes && onModify) {
      onModify(text)
    } else {
      onGenerate(text)
    }
  }

  // Take one step out of the draft; with none left, the draft goes
  const handleRemovePendingNode = (stepId) => {
    const next = removeDraftStep(pendingWorkflow, stepId)
    if (next) onUpdatePendingWorkflow(next)
    else onDiscardPending()
  }

  const handleKeyDown = (e) => {
    // Submit on Enter without Shift
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault()
      handleSubmit()
    }
  }

  const handleEnhancePrompt = () => {
    setWandPulsing(true)
    setTimeout(() => setWandPulsing(false), 1200)

    if (!prompt.trim()) {
      setPrompt(activeExample)
      return
    }

    const current = prompt.trim()
    if (!current.toLowerCase().includes("error") && !current.toLowerCase().includes("fallback")) {
      setPrompt(`${current} Add error handling and verification to ensure each node completes successfully before continuing.`)
    } else {
      setPrompt(`${current} Ensure all credentials, triggers, and payload connections are cleanly linked.`)
    }
  }

  const handleFieldChange = (nodeId, fieldKey, val) => {
    setServiceFormValues((prev) => ({
      ...prev,
      [nodeId]: {
        ...(prev[nodeId] || {}),
        [fieldKey]: val,
      },
    }))
  }

  // Handle applying the pre-configured workflow
  const handleApplyConfiguredWorkflow = () => {
    if (!pendingWorkflow) return

    // Clone nodes and inject user inputs
    const updatedNodes = pendingWorkflow.nodes.map((node) => {
      const nodeInputs = serviceFormValues[node.id]
      if (!nodeInputs) return node

      const updatedData = { ...node.data }
      const configItem = requiredConfigs.find((c) => c.nodeId === node.id)

      if (configItem) {
        configItem.fields.forEach((field) => {
          let val = nodeInputs[field.key]
          if (val !== undefined) {
            if (field.transform) {
              val = field.transform(val)
            }
            updatedData[field.key] = val
          }
        })
      }

      return {
        ...node,
        data: updatedData,
      }
    })

    const configuredWorkflow = {
      ...pendingWorkflow,
      nodes: updatedNodes,
    }

    // Call apply with the pre-populated workflow
    onApplyPending(configuredWorkflow)
  }

  // Live available models list
  const liveModels = storeAvailableModels
  const currentModelOption = liveModels.find(m => m.id === activeModel) || { name: "Select model" }

  const isHero = !hasNodes && !agent
  const canCollapse = isMobile && !isHero && !isGenerating

  return (
    <div
      ref={dropdownRef}
      className={`w-full transition-all duration-300 ease-out flex flex-col items-center ${
        isMobile ? "max-w-[760px] px-2" : isHero
          ? "max-w-[740px] px-4"
          : "max-w-[760px] px-3 sm:px-4"
      }`}
      style={{
        fontFamily: "var(--font-ui)"
      }}
    >
      {/* ─── Hero Header (shown when canvas is empty and not configuring) ─── */}
      {isHero && !isMobile && !pendingWorkflow && (
        <div className="flex flex-col items-center text-center mb-5 sm:mb-6 select-none animate-fadeIn">
          {/* Robot / Chat Bubble Avatar Logo */}
          <div className="mb-3.5 relative group">
            <svg
              width="44"
              height="44"
              viewBox="0 0 36 36"
              fill="none"
              className="drop-shadow-sm transition-transform duration-200 group-hover:scale-105"
            >
              <path
                d="M7 6C4.79086 6 3 7.79086 3 10V20C3 22.2091 4.79086 24 7 24H21L27 29V24C29.2091 24 31 22.2091 31 20V10C31 7.79086 29.2091 6 27 6H7Z"
                fill="#18181B"
              />
              <rect x="9.5" y="12" width="3.5" height="5.5" rx="1.75" fill="white" />
              <rect x="20" y="12" width="3.5" height="5.5" rx="1.75" fill="white" />
            </svg>
          </div>

          {/* Heading */}
          <h1 className="text-2xl sm:text-[34px] font-bold text-[#18181B] tracking-tight leading-snug mb-2">
            What should we build?
          </h1>

          {/* Subtitle */}
          <p className="text-xs sm:text-[14px] text-[#64748B] max-w-[500px] leading-relaxed font-normal">
            Describe a workflow in plain language. AutoFlow drafts the steps, and you check them before they are added.
          </p>
        </div>
      )}

      {/* ─── Floating Collapsed Toggle (when workflow has nodes & dock is collapsed) ─── */}
      {!isHero && dockCollapsed && (
        <button
          onClick={() => setDockCollapsed(false)}
          title="Open AI Prompt Bar"
          className="pointer-events-auto h-11 px-4 rounded-full bg-white border border-[#E2E8F0] text-[#18181B] hover:text-[#EB5E3D] hover:border-[#EB5E3D] shadow-lg flex items-center gap-2 text-xs font-bold transition-all cursor-pointer"
        >
          <SparklesIcon className="w-4 h-4 text-[#EB5E3D]" />
          <span>Ask AutoFlow AI</span>
        </button>
      )}

      {/* ─── Main AI Chatbar & Service Config Container ─── */}
      {(isHero || !dockCollapsed) && (
        <div className="w-full relative pointer-events-auto">

          {/* ─── Review the AI's draft before it goes on the canvas ─── */}
          {pendingWorkflow && (
            <div className="mb-2 max-[900px]:max-h-[min(32dvh,max(64px,calc(100dvh-288px)))] max-[900px]:overflow-y-auto rounded-2xl bg-white border border-[#E5DCD0] shadow-[0_1px_2px_rgba(36,24,18,0.04),0_8px_24px_rgba(36,24,18,0.08)] text-left animate-fadeIn">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3.5 sm:px-4 py-3">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="text-[13px] font-semibold text-[#241812] leading-snug">
                    Review the draft
                    <span className="ml-1.5 font-normal text-[#7A6A5E]">
                      {pendingWorkflow.nodes.length} {pendingWorkflow.nodes.length === 1 ? "step" : "steps"}
                    </span>
                  </p>
                  <p className="text-[12px] text-[#7A6A5E] leading-snug mt-0.5">
                    {needsConfiguration
                      ? "Fill in the details below, then add it to the canvas. Nothing has run yet."
                      : "Nothing has run yet. Remove any step you don't want, or ask for changes below."}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                  <button
                    type="button"
                    onClick={onDiscardPending}
                    className="h-8 px-3 rounded-lg text-[13px] font-medium text-[#7A6A5E] hover:text-[#241812] hover:bg-[#F6F1EA] transition-colors cursor-pointer"
                  >
                    Discard
                  </button>
                  <button
                    type="button"
                    onClick={handleApplyConfiguredWorkflow}
                    className="h-8 px-3.5 rounded-lg bg-[#EB5E3D] hover:bg-[#D44F30] active:bg-[#BF4529] text-white text-[13px] font-semibold transition-colors cursor-pointer"
                  >
                    Add to canvas
                  </button>
                </div>
              </div>

              {showDraftSteps && (
                <div className="flex items-center gap-1 overflow-x-auto px-3.5 sm:px-4 pb-3 no-scrollbar [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {pendingWorkflow.nodes.map((node, i) => {
                    const kind = nodeType(node.type)
                    const Icon = kind.icon
                    const name = stepName(node)
                    return (
                      <div key={node.id || i} className="flex items-center gap-1 shrink-0">
                        <span className="inline-flex items-center gap-1.5 h-7 pl-2 pr-1 rounded-lg bg-[#FBF8F4] border border-[#E5DCD0] text-[12px] font-medium text-[#241812]">
                          <Icon className="w-3.5 h-3.5" style={{ color: kind.colour }} strokeWidth={2} />
                          <span className="max-w-[140px] truncate">{name}</span>
                          <button
                            type="button"
                            onClick={() => handleRemovePendingNode(node.id)}
                            title={`Remove ${name} from the draft`}
                            aria-label={`Remove ${name} from the draft`}
                            className="w-5 h-5 rounded-md inline-flex items-center justify-center text-[#A4968A] hover:text-[#B42318] hover:bg-[#FDECEA] transition-colors cursor-pointer"
                          >
                            <XMarkIcon className="w-3 h-3" strokeWidth={2.5} />
                          </button>
                        </span>
                        {i < pendingWorkflow.nodes.length - 1 && (
                          <ChevronRightIcon className="w-3.5 h-3.5 text-[#C9B8A6]" strokeWidth={2} aria-hidden />
                        )}
                      </div>
                    )
                  })}
                </div>
              )}

              {needsConfiguration && (
                <div className="grid gap-3 sm:grid-cols-2 px-3.5 sm:px-4 py-3 border-t border-[#EFE7DC]">
                  {requiredConfigs.flatMap((config) => {
                    const kind = nodeType(config.nodeType)
                    const Icon = kind.icon
                    return config.fields.map((field) => (
                      <label key={`${config.nodeId}_${field.key}`} className="flex flex-col gap-1 min-w-0">
                        <span className="flex items-center gap-1.5 text-[12px] font-semibold text-[#241812]">
                          <Icon className="w-3.5 h-3.5" style={{ color: kind.colour }} strokeWidth={2} />
                          <span className="truncate">{field.label || config.title}</span>
                        </span>
                        <input
                          type="text"
                          value={serviceFormValues[config.nodeId]?.[field.key] || ""}
                          onChange={(e) => handleFieldChange(config.nodeId, field.key, e.target.value)}
                          placeholder={field.placeholder}
                          className="h-9 px-3 rounded-lg bg-[#FBF8F4] border border-[#E5DCD0] text-[13px] text-[#241812] placeholder-[#A4968A] outline-none focus:border-[#EB5E3D] focus:bg-white transition-colors"
                        />
                      </label>
                    ))
                  })}
                </div>
              )}
            </div>
          )}

          {/* ─── Main Prompt Input Card ─── */}
          <div className="w-full bg-white rounded-[22px] border border-[#E2E8F0] shadow-[0_12px_36px_rgba(24,24,27,0.06)] hover:shadow-[0_16px_44px_rgba(24,24,27,0.09)] transition-all duration-200 focus-within:border-[#94A3B8] focus-within:ring-2 focus-within:ring-black/5 overflow-visible relative">

            {/* Input Textarea Area */}
            <div className={`relative ${isMobile ? "px-3 pb-0 pt-2" : "px-4 pb-2 pt-3.5 sm:px-5"}`}>
              <textarea
                ref={textareaRef}
                disabled={blocked}
                aria-label="Workflow instructions"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={
                  isGenerating
                    ? "Updating workflow pipeline..."
                    : pendingWorkflow
                    ? "Modify this pipeline (e.g. 'remove the schedule', 'send to Slack instead')..."
                    : blocked ? "Stop the active workflow before editing."
                    : agent ? (hasNodes ? "What should I change?" : "Describe what you want to automate…")
                    : activeExample
                }
                rows={isHero && !isMobile ? 2 : 1}
                className={`w-full resize-none overflow-y-auto bg-transparent font-normal leading-relaxed text-[#18181B] outline-none placeholder:font-normal placeholder:text-[#94A3B8] ${isMobile ? "text-base" : "text-[14px] sm:text-[15px]"} ${canCollapse ? "pr-11" : "pr-1"}`}
                style={{
                  minHeight: isMobile ? "36px" : isHero ? "64px" : agent && hasNodes ? "26px" : "44px",
                  maxHeight: isMobile ? "min(96px, 22dvh)" : "180px",
                }}
              />
              {canCollapse && (
                <button type="button" aria-label="Collapse AI prompt" onClick={() => setDockCollapsed(true)}
                  className="absolute right-0.5 top-0 grid size-11 place-items-center rounded-lg text-[#736357] hover:bg-[#F6F1EA]">
                  <ChevronDownIcon className="size-4" />
                </button>
              )}
            </div>

            {/* Bottom Controls Toolbar */}
            <div className={`flex items-center justify-between border-t border-transparent ${isMobile ? "gap-1 px-1.5 pb-1.5" : "gap-2 px-3.5 pb-3 pt-1 sm:px-4"}`}>

              {/* Left Actions: + button, Model Selector, Presets */}
              <div className="flex min-w-0 items-center gap-0 min-[901px]:gap-2">

                {/* Plus (+) Context Button */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setContextMenuOpen(prev => !prev)
                      setModelDropdownOpen(false)
                      setPresetsDropdownOpen(false)
                    }}
                    title="Add context, triggers, or integrations"
                    className="size-11 rounded-full border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-[#64748B] hover:text-[#18181B] flex items-center justify-center transition-colors cursor-pointer min-[901px]:size-7"
                  >
                    <PlusIcon className="w-3.5 h-3.5 stroke-[2.5]" />
                  </button>

                  {/* Context Popup */}
                  {contextMenuOpen && (
                    <ComposerMenu mobile={isMobile} title="Quick triggers" onClose={() => setContextMenuOpen(false)} className="absolute left-0 bottom-9 w-52 bg-white rounded-xl border border-[#E2E8F0] shadow-xl p-1.5 z-50 text-left animate-fadeIn">
                      {!isMobile && <div className="text-[11px] font-bold text-[#94A3B8] uppercase px-2 py-1">Quick Triggers</div>}
                      <button
                        onClick={() => {
                          setPrompt((p) => p ? `${p} Triggered by incoming webhook.` : "Listen for inbound webhook payload and process with AI.")
                          setContextMenuOpen(false)
                        }}
                        className="w-full text-left px-2 py-1.5 text-xs text-[#18181B] hover:bg-[#F1F5F9] rounded-lg transition-colors cursor-pointer"
                      >
                        ⚡ Webhook Trigger
                      </button>
                      <button
                        onClick={() => {
                          setPrompt((p) => p ? `${p} Triggered on new Gmail message.` : "When a new email arrives in Gmail, extract data and notify.")
                          setContextMenuOpen(false)
                        }}
                        className="w-full text-left px-2 py-1.5 text-xs text-[#18181B] hover:bg-[#F1F5F9] rounded-lg transition-colors cursor-pointer"
                      >
                        ✉️ Gmail Trigger
                      </button>
                      <button
                        onClick={() => {
                          setPrompt((p) => p ? `${p} Triggered on cron schedule.` : "Run on schedule every morning at 9 AM.")
                          setContextMenuOpen(false)
                        }}
                        className="w-full text-left px-2 py-1.5 text-xs text-[#18181B] hover:bg-[#F1F5F9] rounded-lg transition-colors cursor-pointer"
                      >
                        ⏰ Scheduled Cron
                      </button>
                    </ComposerMenu>
                  )}
                </div>

                {/* Model Selector Dropdown */}
                <div className="relative min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      setModelDropdownOpen(prev => !prev)
                      setPresetsDropdownOpen(false)
                      setContextMenuOpen(false)
                    }}
                    className="h-11 min-w-11 max-w-full px-1 rounded-full hover:bg-[#F1F5F9] text-xs font-semibold text-[#475569] hover:text-[#0F172A] flex items-center gap-0.5 transition-colors cursor-pointer border border-transparent hover:border-[#E2E8F0] min-[901px]:h-7 min-[901px]:gap-1.5 min-[901px]:px-2.5"
                    title={`Current Model: ${currentModelOption.name || currentModelOption.id}`}
                  >
                    <span className="truncate max-w-[62px] sm:max-w-[130px]">{currentModelOption.name || currentModelOption.id}</span>
                    <ChevronDownIcon className="w-3 h-3 text-[#94A3B8] shrink-0" />
                  </button>

                  {/* Dropdown Menu showing Live Available Models */}
                  {modelDropdownOpen && (
                    <ComposerMenu mobile={isMobile} title="Select AI model" onClose={() => setModelDropdownOpen(false)} className="absolute left-0 bottom-9 w-64 bg-white rounded-2xl border border-[#E2E8F0] shadow-xl p-1.5 z-50 text-left animate-fadeIn">
                      <div className="text-[11px] font-bold text-[#94A3B8] uppercase px-2 py-1.5 tracking-wider">
                        {!isMobile && "Select AI Model"}
                        <button type="button" className="float-right text-[#B43A20]" disabled={isRefreshingModels} onClick={handleRefreshModels}>Refresh</button>
                        {!liveModels.length && <p className="mt-3 normal-case">No models loaded. Check API keys or refresh.</p>}
                      </div>

                      {/* Live Models List without scrollbar */}
                      <div className="max-h-60 overflow-y-auto overflow-x-hidden space-y-0.5 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
                        {liveModels.map((opt) => {
                          const isSelected = activeModel === opt.id || activeModel === opt.name
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                if (handleSetModel) handleSetModel(opt.id)
                                setModelDropdownOpen(false)
                              }}
                              className={`w-full text-left px-2.5 py-2 rounded-xl flex items-center justify-between transition-colors cursor-pointer ${
                                isSelected
                                  ? "bg-[#F1F5F9] font-bold text-[#18181B]"
                                  : "text-[#475569] hover:bg-[#F8FAFC]"
                              }`}
                            >
                              <div className="flex flex-col min-w-0 pr-2">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-xs truncate">{opt.name || opt.id}</span>
                                  {opt.provider && (
                                    <span className="text-[11px] font-semibold px-1.5 py-0.2 rounded bg-[#E2E8F0] text-[#64748B] shrink-0">
                                      {opt.provider}
                                    </span>
                                  )}
                                </div>
                                <span className="text-[11px] text-[#94A3B8] font-mono truncate">
                                  {opt.id} {opt.context_label ? `• ${opt.context_label}` : ''}
                                </span>
                              </div>
                              {isSelected && (
                                <CheckIcon className="w-4 h-4 text-[#EB5E3D] stroke-[2.5] shrink-0" />
                              )}
                            </button>
                          )
                        })}
                      </div>
                    </ComposerMenu>
                  )}
                </div>


                {/* Templates / Presets Layer Button */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setPresetsDropdownOpen(prev => !prev)
                      setModelDropdownOpen(false)
                      setContextMenuOpen(false)
                    }}
                    title="Workflow Ideas & Presets"
                    className="size-11 rounded-lg hover:bg-[#F1F5F9] text-[#64748B] hover:text-[#0F172A] flex items-center justify-center transition-colors cursor-pointer min-[901px]:size-7"
                  >
                    <Square3Stack3DIcon className="w-4 h-4" />
                  </button>

                  {/* Presets Menu */}
                  {presetsDropdownOpen && (
                    <ComposerMenu mobile={isMobile} title="Workflow presets" onClose={() => setPresetsDropdownOpen(false)} className="absolute left-0 bottom-9 w-72 sm:w-80 bg-white rounded-xl border border-[#E2E8F0] shadow-xl p-2 z-50 text-left animate-fadeIn">
                      {!isMobile && <div className="text-[11px] font-bold text-[#94A3B8] uppercase px-2 py-1">Popular Automation Presets</div>}
                      <div className="flex flex-col gap-1 mt-1">
                        {WORKFLOW_PRESETS.map((preset, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => {
                              setPrompt(preset.prompt)
                              setPresetsDropdownOpen(false)
                              if (!isMobile) textareaRef.current?.focus()
                            }}
                            className="w-full text-left p-2 rounded-lg hover:bg-[#F8FAFC] transition-colors cursor-pointer group"
                          >
                            <div className="text-xs font-bold text-[#18181B] group-hover:text-[#EB5E3D]">
                              {preset.title}
                            </div>
                            <div className="text-[12px] text-[#64748B] line-clamp-1">
                              {preset.desc}
                            </div>
                          </button>
                        ))}
                      </div>
                    </ComposerMenu>
                  )}
                </div>

              </div>

              {/* Voice, enhance and submit */}
              <div className="flex shrink-0 items-center gap-0 min-[901px]:gap-2.5">

                <VoiceInput input={textareaRef} setPrompt={setPrompt} disabled={isGenerating} />
                <button
                  type="button"
                  onClick={handleEnhancePrompt}
                  title="Enhance prompt with AI"
                  className={`size-11 rounded-lg hover:bg-[#F1F5F9] text-[#94A3B8] hover:text-[#18181B] flex items-center justify-center transition-all cursor-pointer min-[901px]:size-7 ${
                    wandPulsing ? "scale-110 text-[#EB5E3D]" : ""
                  }`}
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
                    <path d="m15 4-2 2" />
                    <path d="m15 9-2-2" />
                    <path d="M17.8 11.8 19 13" />
                    <path d="m15 9 3 3" />
                    <path d="M17.8 6.2 19 5" />
                    <path d="m3 21 9-9" />
                    <path d="M12.2 6.2 11 5" />
                  </svg>
                </button>

                {/* Upward Arrow Submit Button */}
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={blocked || !prompt.trim() || isGenerating || !liveModels.length}
                  title={
                    pendingWorkflow
                      ? "Update current pipeline (Enter)"
                      : hasNodes
                      ? "Modify workflow (Enter)"
                      : "Generate workflow (Enter)"
                  }
                  className={`size-11 rounded-full flex items-center justify-center transition-all cursor-pointer min-[901px]:size-8 ${
                    prompt.trim() && !isGenerating
                      ? "bg-[#3F3F46] hover:bg-[#18181B] text-white active:scale-95 shadow-xs"
                      : "bg-[#E4E4E7] text-[#A1A1AA] cursor-not-allowed"
                  }`}
                >
                  {isGenerating ? (
                    <ArrowPathIcon className="w-4 h-4 animate-spin text-white" />
                  ) : (
                    <ArrowUpIcon className="w-4 h-4 stroke-[2.5]" />
                  )}
                </button>

              </div>

            </div>

          </div>

          {agent && !liveModels.length && (
            <p role="status" className="mt-2 text-center text-xs text-[#7a4737]">
              No AI model loaded. <a href="/settings?tab=api" target="_blank" rel="noopener noreferrer" className="underline">Check API keys</a>
              {" or "}<button type="button" onClick={handleRefreshModels} className="underline">refresh models</button>.
            </p>
          )}
          {/* Error Message */}
          {generateError && (
            <div className="mt-2 text-center text-xs text-[#EF4444] font-medium animate-fadeIn">
              {generateError}
            </div>
          )}

        </div>
      )}
    </div>
  )
}
