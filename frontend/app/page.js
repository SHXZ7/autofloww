"use client"
import { useCallback, useEffect, useState, useRef } from "react"
import { Maximize, Plus } from "lucide-react"
import ReactFlow, {
  addEdge,
  useNodesState,
  useEdgesState,
  Controls,
  Background,
  Panel,
  applyNodeChanges,
  applyEdgeChanges,
} from "reactflow"
import "reactflow/dist/style.css"
import { useEditorField, useFlowStore } from "../stores/flowStore"
import { useAuthStore } from "../stores/authStore"
import CustomNode from "../components/CustomNode"
import NodeSidebar, { STEP_DRAG_TYPE } from "../components/NodeSidebar"
import WorkflowControls from "../components/WorkflowControls"
import StepPanel from "../components/editor/StepPanel"
import AIChatBar from "../components/AIChatBar"
import AppShell from "../components/shell/AppShell"
import Modal from "../components/shell/Modal"
import AgentSetup, { useAgentSetup } from "../components/AgentSetup"
import { signature } from "../components/editor/workflowState"
import AgentStreamView, { BACKDROP } from "../components/AgentStreamView"
import WorkflowLinks from "../components/WorkflowLinks"
import { removeDraftStep } from "../lib/draft"
import ModeSwitcher from "../components/ModeSwitcher"
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic'
import GettingStarted, { SetupBar } from "../components/GettingStarted"
import { TEMPLATES } from "../lib/templates"

const nodeTypes = {
  default: CustomNode,
  gpt: CustomNode,
  llama: CustomNode,
  gemini: CustomNode,
  claude: CustomNode,
  mistral: CustomNode,
  email: CustomNode,
  webhook: CustomNode,
  google_sheets: CustomNode,
  schedule: CustomNode,
  gmail_trigger: CustomNode,
  delay: CustomNode,
  file_upload: CustomNode,
  whatsapp: CustomNode,
  image_generation: CustomNode,
  document_parser: CustomNode,
  discord: CustomNode,
  report_generator: CustomNode,
  social_media: CustomNode,
  slack: CustomNode,
  notion: CustomNode,
  airtable: CustomNode,
  api_action: CustomNode,
  integration: CustomNode,
}

export default function Home() {
  return (
    <AppShell>
      <Editor />
    </AppShell>
  )
}

function Editor() {
  const { nodes, edges, setNodes, setEdges, model, setModel, availableModels, loadTemplate, addNode } = useFlowStore()
  const currentWorkflowId = useFlowStore((state) => state.currentWorkflowId)
  const editingStepId = useFlowStore((state) => state.editingStepId)
  const setEditingStep = useFlowStore((state) => state.setEditingStep)
  const { isAuthenticated, user } = useAuthStore()
  const router = useRouter()
  const [prompt, setPrompt] = useEditorField("prompt")
  const [, setRequestText] = useEditorField("requestText")
  const [isGenerating, setIsGenerating] = useEditorField("isGenerating")
  const [generateError, setGenerateError] = useEditorField("generateError")
  const [dockCollapsed, setDockCollapsed] = useState(false)
  const [nodeSidebarCollapsed, setNodeSidebarCollapsed] = useState(false)
  const [pendingWorkflow, setPendingWorkflow] = useEditorField("pendingWorkflow")
  const [pendingSummary, setPendingSummary] = useEditorField("pendingSummary")
  const [lastAction, setLastAction] = useEditorField("lastAction")
  const [onboardingDismissed, setOnboardingDismissed] = useState(false)
  const [guideMinimized, setGuideMinimized] = useState(false)
  const flowRef = useRef(null)
  const [onboardingStatus, setOnboardingStatus] = useState({
    loaded: false,
    checking: false,
    hasGoogleToken: false,
    hasRunWorkflow: false,
  })
  const [isMobile, setIsMobile] = useState(false)
  const [mobilePaletteOpen, setMobilePaletteOpen] = useState(false)
  const [viewMode, setViewMode] = useEditorField("viewMode") // "canvas" | "agent"
  const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "https://autoflow-f6hga9djg0a5b4fj.uaenorth-01.azurewebsites.net"

  const [requirements, setRequirements] = useEditorField("requirements")
  const [running, setRunning] = useState(false)
  const live = useFlowStore(state => state.workflowStatus === "active")
  const agent = viewMode === "agent"
  const setup = useAgentSetup(agent && !pendingWorkflow, requirements, API_BASE_URL)

  // Keyboard shortcut Ctrl+B / Cmd+B to toggle node palette
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        const target = e.target
        const isInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
        if (!isInput) {
          e.preventDefault()
          setNodeSidebarCollapsed((prev) => !prev)
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const dismissKey = `af_onboarding_dismissed:${user?.id || user?._id || user?.email || ''}`

  useEffect(() => {
    try {
      setOnboardingDismissed(localStorage.getItem(dismissKey) === '1')
    } catch (_) {
      setOnboardingDismissed(false)
    }
  }, [dismissKey])

  const refreshOnboardingStatus = useCallback(async () => {
    const token = localStorage.getItem('token')
    if (!token) return

    setOnboardingStatus((prev) => ({ ...prev, checking: true }))
    try {
      const [keysRes, runsRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/user/api-keys`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${API_BASE_URL}/executions`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ])

      const keysData = keysRes.ok ? await keysRes.json() : { apiKeys: {} }
      const runsData = runsRes.ok ? await runsRes.json() : []

      const keys = keysData?.apiKeys || {}
      const hasGoogleToken = Boolean(
        keys.google_token_json?.isActive ||
        keys.gmail_token_json?.isActive ||
        keys.google?.isActive
      )

      const executionList = Array.isArray(runsData) ? runsData : (runsData?.executions || [])
      const hasRunWorkflow = executionList.length > 0

      setOnboardingStatus({ loaded: true, checking: false, hasGoogleToken, hasRunWorkflow })
    } catch (_) {
      setOnboardingStatus((prev) => ({ ...prev, loaded: true, checking: false }))
    }
  }, [API_BASE_URL])

  useEffect(() => {
    if (!isAuthenticated || onboardingDismissed) return
    refreshOnboardingStatus()
  }, [isAuthenticated, onboardingDismissed, refreshOnboardingStatus])

  useEffect(() => {
    const updateViewport = () => setIsMobile(window.innerWidth <= 900)
    updateViewport()
    window.addEventListener('resize', updateViewport)
    return () => window.removeEventListener('resize', updateViewport)
  }, [])

  useEffect(() => {
    if (!isMobile) {
      setMobilePaletteOpen(false)
    }
  }, [isMobile])

  const dismissOnboarding = () => {
    setOnboardingDismissed(true)
    try {
      localStorage.setItem(dismissKey, '1')
    } catch (_) {
      // ignore storage write errors
    }
  }

  const onNodesChange = useCallback(
    (changes) => {
      const updatedNodes = applyNodeChanges(changes, nodes)
      setNodes(updatedNodes)
    },
    [nodes, setNodes]
  )

  const onEdgesChange = useCallback(
    (changes) => {
      const updatedEdges = applyEdgeChanges(changes, edges)
      setEdges(updatedEdges)
    },
    [edges, setEdges]
  )

  const onConnect = useCallback(
    (connection) => {
      const newEdge = {
        ...connection,
        id: `${connection.source}-${connection.target}`,
        type: "smoothstep",
        style: { stroke: "#C9B8A6", strokeWidth: 2 },
        animated: false,
        markerEnd: {
          type: 'arrowclosed',
          color: '#C9B8A6',
          width: 20,
          height: 20
        }
      }
      setEdges(addEdge(newEdge, edges))
    },
    [edges, setEdges]
  )

  // Bring a newly opened workflow fully into view, once its steps are drawn
  useEffect(() => {
    if (!currentWorkflowId) return
    const timer = setTimeout(() => flowRef.current?.fitView({ padding: 0.2, duration: 300 }), 120)
    return () => clearTimeout(timer)
  }, [currentWorkflowId])

  const hasSteps = nodes.length > 0
  useEffect(() => {
    if (isMobile && hasSteps) setDockCollapsed(true)
  }, [isMobile, hasSteps])

  // When a step is added, keep every step in view (without zooming in past full size)
  const stepCount = useRef(nodes.length)
  useEffect(() => {
    const added = nodes.length === stepCount.current + 1
    stepCount.current = nodes.length
    if (!added) return
    // Only once the new block has been measured; until then the canvas leaves it out of the fit
    const fit = () => flowRef.current?.fitView({ padding: 0.25, duration: 300, maxZoom: 1 })
    const timers = [setTimeout(fit, 150), setTimeout(fit, 500)]
    return () => timers.forEach(clearTimeout)
  }, [nodes.length])

  const onDragOver = useCallback((event) => {
    if (!event.dataTransfer.types.includes(STEP_DRAG_TYPE)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = "move"
  }, [])

  const onDrop = useCallback((event) => {
    const type = event.dataTransfer.getData(STEP_DRAG_TYPE)
    if (!type || !flowRef.current) return
    event.preventDefault()
    // Centre the step's block (248 x ~90) under the pointer
    const point = flowRef.current.screenToFlowPosition({ x: event.clientX, y: event.clientY })
    addNode(type, { x: point.x - 124, y: point.y - 40 })
  }, [addNode])

  const loadGeneratedWorkflow = useCallback((workflow) => {
    const mappedNodes = (workflow.nodes || []).map((n) => ({
      id: n.id,
      type: n.type,
      position: n.position || { x: 100, y: 100 },
      data: n.data || {},
    }))

    const mappedEdges = (workflow.edges || []).map((e) => ({
      id: e.id || `e_${e.source}_${e.target}`,
      source: e.source,
      target: e.target,
    }))

    setNodes(mappedNodes)
    setEdges(mappedEdges)
  }, [setNodes, setEdges])

  const summarizeWorkflow = useCallback((workflow) => {
    const labels = (workflow?.nodes || []).map((n) => n?.data?.label || n?.type || "Node")
    return labels.length ? labels.join(" -> ") : "Empty workflow"
  }, [])

  const requestWorkflow = useCallback(async (endpoint, payload, actionMeta) => {
    const before = useFlowStore.getState()
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 90000)
    setRequestText(actionMeta.instruction || actionMeta.request || "")
    setIsGenerating(true)
    setGenerateError("")

    try {
      const token = localStorage.getItem("token")
      if (!token) {
        throw new Error("Authentication required")
      }

      const res = await fetch(`${API_BASE_URL}${endpoint}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data?.detail || data?.error || "Failed to generate workflow")
      }

      if (!Array.isArray(data.nodes) || !data.nodes.length || data.nodes.some(n => !n?.id || !Object.hasOwn(nodeTypes, n.type) || !n.data || Array.isArray(n.data) || typeof n.data !== "object") ||
          !Array.isArray(data.edges) || data.edges.some(e => !e?.source || !e.target)) {
        throw new Error("I couldn’t build a usable workflow. Try describing the steps again.")
      }
      const draft = {
        fresh: actionMeta.kind === "generate" || actionMeta.fresh,
        nodes: data.nodes,
        edges: data.edges,
        requiredInputs: Array.isArray(data.required_inputs) ? data.required_inputs : [],
      }
      if (useFlowStore.getState().canvasActivityId !== before.canvasActivityId) return
      if (agent) {
        const current = useFlowStore.getState()
        if (current.canvasActivityId !== before.canvasActivityId || signature(current.nodes, current.edges) !== signature(before.nodes, before.edges)) {
          throw new Error("Your workflow changed while I was working. Please try again.")
        }
        if (draft.fresh) current.newWorkflow({ viewMode: "agent" })
        current.setLastRun(null)
        loadGeneratedWorkflow(draft)
        setRequirements({ id: useFlowStore.getState().canvasActivityId, inputs: draft.requiredInputs })
        setPendingWorkflow(null)
        setPendingSummary("")
        setLastAction(actionMeta)
        return
      }
      setPendingWorkflow(draft)
      setPendingSummary(summarizeWorkflow(data))
      setLastAction(actionMeta)
    } catch (err) {
      if (useFlowStore.getState().canvasActivityId !== before.canvasActivityId) return
      // Shown in the chat bar
      setGenerateError(err?.name === "AbortError" ? "The workflow request timed out. Please try again." : err?.message || "Failed to generate workflow. Try again.")
      setPrompt(previous => previous || actionMeta.instruction || actionMeta.request || "")
    } finally {
      clearTimeout(timeout)
      if (useFlowStore.getState().canvasActivityId === before.canvasActivityId) setIsGenerating(false)
    }
  }, [API_BASE_URL, summarizeWorkflow, agent, loadGeneratedWorkflow, setRequestText, setGenerateError, setIsGenerating, setLastAction, setPendingSummary, setPendingWorkflow, setPrompt, setRequirements])

  const handleGenerate = useCallback(async (customPrompt) => {
    const userPrompt = (typeof customPrompt === "string" ? customPrompt : prompt).trim()
    if (!userPrompt || isGenerating) return

    setPrompt("")
    await requestWorkflow(
      "/workflows/generate",
      { request: userPrompt, model },
      { kind: "generate", request: userPrompt }
    )
  }, [prompt, isGenerating, model, requestWorkflow, setPrompt])

  const handleModify = useCallback(async (customInstruction, targetWorkflow) => {
    const instruction = (typeof customInstruction === "string" ? customInstruction : prompt).trim()
    if (!instruction || isGenerating) return

    const activeWorkflow = targetWorkflow || pendingWorkflow || (nodes.length ? { nodes, edges } : null)
    if (!activeWorkflow || !activeWorkflow.nodes || activeWorkflow.nodes.length === 0) {
      return handleGenerate(instruction)
    }

    setPrompt("")
    await requestWorkflow(
      "/workflows/modify",
      {
        instruction,
        model,
        workflow: {
          nodes: activeWorkflow.nodes,
          edges: activeWorkflow.edges || [],
        },
      },
      { kind: "modify", instruction, fresh: pendingWorkflow?.fresh ?? false, source: activeWorkflow }
    )
  }, [prompt, isGenerating, pendingWorkflow, nodes, edges, model, requestWorkflow, handleGenerate, setPrompt])

  const handleUpdatePendingWorkflow = useCallback((updatedWorkflow) => {
    if (!updatedWorkflow) {
      setPendingWorkflow(null)
      setPendingSummary("")
      return
    }
    setPendingWorkflow(previous => ({ ...updatedWorkflow, fresh: previous?.fresh }))
    setPendingSummary(summarizeWorkflow(updatedWorkflow))
  }, [summarizeWorkflow, setPendingSummary, setPendingWorkflow])

  const handleRegenerate = useCallback(async () => {
    if (!lastAction || isGenerating) return

    if (lastAction.kind === "modify") {
      await requestWorkflow(
        "/workflows/modify",
        {
          instruction: lastAction.instruction,
          model,
          workflow: { nodes: lastAction.source.nodes, edges: lastAction.source.edges },
        },
        lastAction
      )
      return
    }

    await requestWorkflow(
      "/workflows/generate",
      { request: lastAction.request, model },
      lastAction
    )
  }, [lastAction, isGenerating, model, requestWorkflow])

  const handleConfirmPreview = useCallback((customWorkflow) => {
    const targetWf = (customWorkflow && customWorkflow.nodes) ? customWorkflow : pendingWorkflow
    if (!targetWf) return
    if (pendingWorkflow?.fresh) useFlowStore.getState().newWorkflow()
    loadGeneratedWorkflow(targetWf)
    setRequirements({ id: useFlowStore.getState().canvasActivityId, inputs: targetWf.requiredInputs || [] })
    setPendingWorkflow(null)
    setPendingSummary("")
    setGenerateError("")
  }, [pendingWorkflow, loadGeneratedWorkflow, setGenerateError, setPendingSummary, setPendingWorkflow, setRequirements])

  const handleDiscardPreview = useCallback(() => {
    setPendingWorkflow(null)
    setPendingSummary("")
    setGenerateError("")
  }, [setGenerateError, setPendingSummary, setPendingWorkflow])

  const hasWorkflowNodes = nodes.length > 0
  const reviewing = agent && hasWorkflowNodes && !pendingWorkflow?.nodes?.length
  // Wait for the first status check, so finished accounts do not see the guide flash past
  const setupIncomplete = !onboardingDismissed && onboardingStatus.loaded &&
    (!onboardingStatus.hasGoogleToken || !onboardingStatus.hasRunWorkflow)
  const showGuide = setupIncomplete && !onboardingStatus.hasRunWorkflow && !hasWorkflowNodes &&
    !guideMinimized && viewMode === "canvas" && !pendingWorkflow && !isGenerating
  const showSetupBar = !agent && setupIncomplete && !showGuide
  const switchMode = (mode) => {
    if (isGenerating) return
    setDockCollapsed(isMobile && hasWorkflowNodes)
    setMobilePaletteOpen(false)
    setViewMode(mode)
  }
  const starterTemplates = ["Inbound Lead Qualification", "Daily Report Bot", "Gmail Ticket Digest"]
    .map((title) => TEMPLATES.find((template) => template.title === title))
    .filter(Boolean)
  const connectGoogle = () => router.push('/settings?tab=api')
  const loadStarterTemplate = (template) => {
    loadTemplate(template.nodes, template.edges)
    // The canvas is already open, so bring the new steps into view once they are drawn
    setTimeout(() => flowRef.current?.fitView({ padding: 0.2, duration: 400 }), 120)
  }

  // Show main app
  return (
    <div style={{ display: 'flex', height: '100%', background: '#F6F1EA', fontFamily: "var(--font-ui)", overflow: 'hidden' }}>
      <style jsx global>{`
        *, *::before, *::after { box-sizing: border-box; }

        body {
          font-family: var(--font-ui);
          background: #F6F1EA;
          margin: 0;
          -webkit-font-smoothing: antialiased;
          -moz-osx-font-smoothing: grayscale;
        }

        /* Utility classes */
        .gradient-text {
          background: linear-gradient(135deg, #00D4FF 0%, #FF6B35 100%);
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
          background-clip: text;
        }

        .glass {
          background: rgba(30, 41, 59, 0.5);
          backdrop-filter: blur(16px);
          -webkit-backdrop-filter: blur(16px);
          border: 1px solid #334155;
        }
        html.light .glass {
          background: #ffffff;
          backdrop-filter: none;
          -webkit-backdrop-filter: none;
          border: 1px solid #e2e8f0;
        }

        .glow { box-shadow: 0 0 20px rgba(59, 130, 246, 0.25); }

        .react-flow__background { background: #F6F1EA !important; }
        .react-flow__selection {
          background: rgba(235, 94, 61, 0.06) !important;
          border: 1px dashed rgba(235, 94, 61, 0.4) !important;
        }

        /* ── Light mode ── */
        body { background: #F6F1EA !important; }
        .rf-canvas-bg { background: #F6F1EA !important; }
        .react-flow__background { background: #F6F1EA !important; }
        .react-flow { background: #F6F1EA !important; }
        .react-flow__pane { background: #F6F1EA !important; }
        @media (max-width: 900px) {
          .react-flow__controls { display: none !important; }
        }
      `}</style>

      {/* ── Content Area ── */}
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden', background: '#F6F1EA' }}>
        {/* ── Canvas Toolbar ── */}
        <div style={{
          height: '60px',
          minHeight: '60px',
          background: '#FFFFFF',
          borderBottom: '1px solid #E5DCD0',
          display: 'flex',
          alignItems: 'center',
          padding: isMobile ? '0 10px' : '0 14px',
          flexShrink: 0,
          zIndex: 39,
        }}>
          <WorkflowControls
            agent={agent}
            mobile={isMobile}
            runBlocked={isGenerating || (agent && Boolean(pendingWorkflow || !nodes.length || setup?.blocked))}
            onRunningChange={setRunning}
            nodeSidebarCollapsed={nodeSidebarCollapsed}
            onToggleNodeSidebar={() => setNodeSidebarCollapsed((prev) => !prev)}
          />
        </div>

        {/* ── Main Content ── */}
        <div className={`relative flex min-h-0 flex-1 overflow-hidden ${isMobile ? 'flex-col' : ''}`}>
          {showGuide && (
            <div
              className="absolute inset-0 z-[42] overflow-y-auto bg-[#F6F1EA]/92 px-3 py-3 sm:px-6"
            >
              <div className="flex min-h-full items-start justify-center lg:items-center">
                <GettingStarted
                  name={user?.name?.trim().split(/\s+/)[0]}
                  status={onboardingStatus}
                  hasNodes={hasWorkflowNodes}
                  templates={starterTemplates}
                  onUseTemplate={loadStarterTemplate}
                  onBrowseTemplates={() => router.push('/templates')}
                  onUsePrompt={(text) => {
                    setPrompt(text)
                    setGuideMinimized(true)
                  }}
                  onConnectGoogle={connectGoogle}
                  onOpenRuns={() => router.push('/runs')}
                  onRefresh={refreshOnboardingStatus}
                  onDismiss={dismissOnboarding}
                />
              </div>
            </div>
          )}

          {showSetupBar && (
            <div className={isMobile ? 'mx-2 mt-2 shrink-0' : 'absolute left-1/2 top-3 z-[33] w-[calc(100%-20px)] max-w-[520px] -translate-x-1/2'}>
              <SetupBar
                status={onboardingStatus}
                hasNodes={hasWorkflowNodes}
                onConnectGoogle={connectGoogle}
                onExpand={!hasWorkflowNodes && !onboardingStatus.hasRunWorkflow ? () => setGuideMinimized(false) : undefined}
                onDismiss={dismissOnboarding}
              />
            </div>
          )}

          {isMobile && (
            <div className="flex shrink-0 items-center justify-between gap-1.5 px-2 py-1.5">
              <div className="flex items-center gap-1">
                {!agent && <>
                  <button type="button" onClick={() => setMobilePaletteOpen(true)} aria-haspopup="dialog"
                    className="flex min-h-11 items-center gap-1 rounded-lg bg-[#30241E] px-2.5 text-xs font-semibold text-white">
                    <Plus size={15} aria-hidden /> Add step
                  </button>
                  {hasWorkflowNodes && (
                    <button type="button" aria-label="Fit canvas" onClick={() => flowRef.current?.fitView({ padding: 0.2, duration: 250 })}
                      className="grid size-11 shrink-0 place-items-center rounded-lg border border-[#E5DCD0] bg-white">
                      <Maximize size={16} aria-hidden />
                    </button>
                  )}
                </>}
                {reviewing && <WorkflowLinks api={API_BASE_URL} mobile />}
              </div>
              <ModeSwitcher mode={viewMode} onModeChange={switchMode} isMobile />
            </div>
          )}

          {isMobile && !agent && mobilePaletteOpen && (
            <Modal title="Add a step" onClose={() => setMobilePaletteOpen(false)} focusInput={false}>
              <NodeSidebar onAdded={() => setMobilePaletteOpen(false)} />
            </Modal>
          )}

          {/* Left Sidebar – node palette (desktop, canvas mode only) */}
          {!isMobile && viewMode === "canvas" && (
            <div inert={nodeSidebarCollapsed} style={{
              width: nodeSidebarCollapsed ? '0px' : '256px',
              minWidth: nodeSidebarCollapsed ? '0px' : '256px',
              borderRight: nodeSidebarCollapsed ? 'none' : '1px solid #E5DCD0',
              background: '#FFFFFF',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              flexShrink: 0,
              transition: 'width 0.22s cubic-bezier(0.4, 0, 0.2, 1), min-width 0.22s cubic-bezier(0.4, 0, 0.2, 1)',
              opacity: nodeSidebarCollapsed ? 0 : 1,
              pointerEvents: nodeSidebarCollapsed ? 'none' : 'auto',
            }}>
              <div style={{ width: '256px', height: '100%', display: 'flex', flexDirection: 'column' }}>
                <NodeSidebar />
              </div>
            </div>
          )}

          {/* Canvas */}
          <div style={{ flex: 1, minHeight: 0, minWidth: 0, position: 'relative', overflow: 'hidden',
            ...((isMobile || reviewing) && { ...BACKDROP, display: 'grid', gridTemplateRows: 'minmax(0, 1fr) auto', gridTemplateColumns: 'minmax(0, 1fr)' }),
          }} className="rf-canvas-bg">
            {viewMode === "canvas" ? (
              <ReactFlow
                nodes={nodes}
                edges={edges}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                onConnect={onConnect}
                onNodeClick={(_, node) => setEditingStep(node.id)}
                onPaneClick={() => setEditingStep(null)}
                nodeTypes={nodeTypes}
                fitView
                onInit={(instance) => { flowRef.current = instance }}
                onDragOver={onDragOver}
                onDrop={onDrop}
                deleteKeyCode={["Backspace", "Delete"]}
                proOptions={{ hideAttribution: true }}
                style={{ width: '100%', height: '100%', background: '#F6F1EA' }}
                connectionLineStyle={{ stroke: '#EB5E3D', strokeWidth: 2 }}
                defaultEdgeOptions={{
                  style: { stroke: '#C9B8A6', strokeWidth: 2 },
                  type: 'smoothstep',
                  animated: false,
                  markerEnd: {
                    type: 'arrowclosed',
                    color: '#C9B8A6',
                    width: 16,
                    height: 16,
                  }
                }}
              >
                <Background
                  color="#E5DCD0"
                  gap={24}
                  size={1.5}
                  variant="dots"
                />
                <Controls position="top-right" showInteractive={false} />
                {isMobile && !hasWorkflowNodes && !pendingWorkflow && !isGenerating && (
                  <Panel position="top-center" className="pointer-events-none !top-1/2 !m-0 w-[calc(100%-32px)] !-translate-y-1/2 px-3 text-center">
                    <h1 className="text-xl font-bold tracking-tight text-[#241812]">Build a workflow</h1>
                    <p className="mt-1 text-sm text-[#736357]">Add a step or describe what you want to automate.</p>
                  </Panel>
                )}
              </ReactFlow>
            ) : (
              <AgentStreamView
                running={running}
                onExample={(example) => { setPrompt(example); setDockCollapsed(false) }}
                ready={Boolean(setup && !setup.blocked && !isGenerating && !running)}
                setup={setup && !isGenerating && !running ? <AgentSetup setup={setup} /> : null}
                nodes={nodes}
                edges={edges}
                pendingWorkflow={pendingWorkflow}
                isGenerating={isGenerating}
                isMobile={isMobile}
                onSwitchToCanvas={() => { if (!isGenerating) setViewMode("canvas") }}
                onRemovePendingStep={(stepId) => handleUpdatePendingWorkflow(removeDraftStep(pendingWorkflow, stepId))}
              />
            )}

            {/* Bottom-Left View Mode Switcher */}
            {!isMobile && <div className="absolute bottom-5 left-5 z-[26]">
              <ModeSwitcher mode={viewMode} onModeChange={switchMode} />
            </div>}

            {/* AI ChatBar - Centered when canvas is empty in canvas mode, docked to bottom in agent mode or when workflow has nodes */}
            <div
              style={{
                position: 'absolute',
                left: '50%',
                ...(isMobile ? {
                  position: 'relative', left: 'auto', justifySelf: 'center',
                  width: '100%', margin: '4px 0 8px',
                } : reviewing ? {
                  position: 'relative', left: 'auto', justifySelf: 'center',
                  width: 'min(760px, calc(100% - 24px))',
                  margin: '10px 0 20px',
                } : nodes.length === 0 && viewMode === "canvas"
                  ? {
                    top: '50%',
                    transform: 'translate(-50%, -50%)',
                    width: 'min(760px, calc(100% - 32px))',
                  }
                  : {
                    bottom: '20px',
                    transform: 'translateX(-50%)',
                    width: 'min(760px, calc(100% - 24px))',
                  }),
                zIndex: 25,
                pointerEvents: 'none',
                display: 'flex',
                justifyContent: 'center',
              }}
            >
              <AIChatBar
                blocked={running || (agent && live)}
                prompt={prompt}
                setPrompt={setPrompt}
                isGenerating={isGenerating}
                onGenerate={handleGenerate}
                onModify={handleModify}
                onRegenerate={handleRegenerate}
                agent={agent}
                hasNodes={nodes.length > 0}
                isMobile={isMobile}
                model={model}
                setModel={setModel}
                pendingWorkflow={pendingWorkflow}
                pendingSummary={pendingSummary}
                onApplyPending={handleConfirmPreview}
                onDiscardPending={handleDiscardPreview}
                onUpdatePendingWorkflow={handleUpdatePendingWorkflow}
                showDraftSteps={viewMode !== "agent"}
                generateError={generateError}
                dockCollapsed={dockCollapsed}
                setDockCollapsed={setDockCollapsed}
              />
            </div>

            {isMobile && viewMode === "canvas" && editingStepId && <StepPanel isMobile />}
          </div>

          {!isMobile && viewMode === "canvas" && editingStepId && <StepPanel />}
          {reviewing && !isMobile && <WorkflowLinks api={API_BASE_URL} />}

        </div>
      </div>
    </div>
  )
}
