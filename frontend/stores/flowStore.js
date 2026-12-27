import { useCallback } from "react"
import { useAuthStore } from "./authStore"
import { bindDraftSession } from "./draftSession"
// stores/flowStore.js
import { create } from "zustand"
import { nanoid } from "nanoid"
import { nodeType } from "../lib/nodeTypes"

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'https://autoflow-f6hga9djg0a5b4fj.uaenorth-01.azurewebsites.net'

const emptyEditor = {
  viewMode: "canvas", prompt: "", pendingWorkflow: null, pendingSummary: "",
  requirements: null, answer: null, serviceFormValues: {}, draftName: "",
  lastAction: null, requestText: "", generateError: "", isGenerating: false, running: false,
}

// Keep editor work alive while Next unmounts the page, including outstanding requests.
export function useEditorField(key) {
  const value = useFlowStore(state => state.editor[key])
  const update = useCallback(next => useFlowStore.setState(({ editor }) => ({
    editor: {
      ...editor,
      ...(key === "pendingWorkflow" && !next ? { serviceFormValues: {} } : {}),
      ...(key === "requirements" ? { answer: null } : {}),
      [key]: typeof next === "function" ? next(editor[key]) : next,
    },
  })), [key])
  return [value, update]
}

export const useFlowStore = create((set, get) => ({
  editor: emptyEditor,
  nodes: [],
  edges: [],
  model: "openai/gpt-oss-120b",
  currentWorkflowId: null,
  activeWorkflowKey: null,
  canvasActivityId: nanoid(),
  workflowStatus: 'idle',
  gmailCheck: null,
  savedWorkflows: [],
  // The step whose settings panel is open
  editingStepId: null,
  // What each step reported in the latest run started from this canvas: { at, results: { [stepId]: output } }
  lastRun: null,
  availableModels: [],

  setNodes: (nodes) =>
    set({
      nodes: nodes.map((node) => ({
        ...node,
        type: node.type === "twilio" || node.type === "sms" ? "whatsapp" : node.type,
        position: node.position || { x: 0, y: 0 },
        data: node.data || {},
      })),
    }),
  setEdges: (edges) => set({
    edges: edges.map((edge, index) => ({
      ...edge,
      id: edge.id || `edge_${index}_${edge.source}_${edge.target}`, // Ensure ID exists
      markerEnd: {
        type: 'arrowclosed',
        color: '#C9B8A6',
        width: 20,
        height: 20
      },
      style: { stroke: "#C9B8A6", strokeWidth: 2 },
      animated: false
    }))
  }),

  setModel: (model) => set({ model }),

  setEditingStep: (id) => set({ editingStepId: id }),

  setLastRun: (results) => set({ lastRun: results ? { at: Date.now(), results } : null }),

  applyWorkflowActivity: ({ last_run: lastRun, gmail_check: gmailCheck }) => set((state) => ({
    lastRun: lastRun && (!state.lastRun || lastRun.at >= state.lastRun.at) ? lastRun : state.lastRun,
    gmailCheck: gmailCheck && (!state.gmailCheck || gmailCheck.at >= state.gmailCheck.at) ? gmailCheck : state.gmailCheck,
  })),

  setActiveWorkflowKey: (key) => set({ activeWorkflowKey: key }),

  /** Remove a step and every connection to it. */
  removeNode: (id) =>
    set((state) => ({
      nodes: state.nodes.filter((node) => node.id !== id),
      edges: state.edges.filter((edge) => edge.source !== id && edge.target !== id),
      editingStepId: state.editingStepId === id ? null : state.editingStepId,
    })),

  /** Copy a step beside the original, without its connections. Returns the copy's id. */
  duplicateNode: (id) => {
    const original = get().nodes.find((node) => node.id === id)
    if (!original) return null
    const copy = {
      id: nanoid(6),
      type: original.type,
      data: JSON.parse(JSON.stringify({ ...original.data, label: `${original.data?.label || "Step"} (copy)` })),
      position: { x: (original.position?.x || 0) + 40, y: (original.position?.y || 0) + 120 },
    }
    set((state) => ({ nodes: [...state.nodes.map((node) => ({ ...node, selected: false })), { ...copy, selected: true }] }))
    return copy.id
  },

  updateNodeData: (id, newData) =>
    set((state) => ({
      nodes: state.nodes.map((node) => (node.id === id ? { ...node, data: { ...node.data, ...newData } } : node)),
    })),

  /** Add a step by type (or a whole node). `at` places it, as when dropped on the canvas. */
  addNode: (typeOrNodeObject, at) => {
    const id = nanoid(6)
    const currentNodes = get().nodes

    // A new step goes below the lowest one, so steps read top to bottom and never overlap
    // (a step block is 248 wide and about 100 tall)
    const lowest = currentNodes.reduce((found, node) => (!found || (node.position?.y ?? 0) > (found.position?.y ?? 0) ? node : found), null)
    const baseX = lowest ? (lowest.position?.x ?? 100) : 100
    const baseY = lowest ? (lowest.position?.y ?? 100) + 160 : 100
    const randomOffsetX = 0
    const randomOffsetY = 0

    let newNode

    // Handle object passed directly (like Google Sheets node)
    if (typeof typeOrNodeObject === "object") {
      newNode = {
        ...typeOrNodeObject,
        id: typeOrNodeObject.id || id,
        position: typeOrNodeObject.position || {
          x: baseX + randomOffsetX,
          y: baseY + randomOffsetY
        }
      }
    } else {
      // Handle string type
      const type = typeOrNodeObject
      let nodeData

      if (type === "email") {
        nodeData = {
          label: "Send email",
          to: "",
          subject: "AutoFlow Notification",
          body: "This is an automated email from AutoFlow.",
          from: "",
        }
      } else if (type === "webhook") {
        nodeData = {
          label: "Webhook",
          method: "POST",
          description: "Webhook trigger point",
        }
      } else if (type === "google_sheets") {
        nodeData = {
          label: "Google Sheets",
          spreadsheet_id: "",
          range: "",
          values: [],
        }
      } else if (type === "schedule") {
        nodeData = {
          label: "Schedule",
          cron: "0 9 * * *",
        }
      } else if (type === "gmail_trigger") {
        nodeData = {
          label: "New email",
          query: "",
          label_filter: "INBOX",
          poll_interval: 1,
        }
      } else if (type === "file_upload") {
        nodeData = {
          label: "Save to Drive",
          path: "",
          name: "",
          mime_type: "",
          service: "google_drive",
          uploading: false,
          error: null
        }
      } else if (type === "whatsapp") {
        nodeData = {
          label: "WhatsApp message",
          to: "",
          message: "",
        }
      } else if (type === "image_generation") {
        nodeData = {
          label: "Create image",
          prompt: "",
          provider: "stability",
          size: "1024x1024",
          quality: "standard",
        }
      } else if (type === "document_parser") {
        nodeData = {
          label: "Read document",
          file_path: "",
          supported_types: "PDF, Word, Excel, Text",
        }
      } else if (type === "discord") {
        nodeData = {
          label: "Discord message",
          webhook_url: "",
          message: "",
          username: "AutoFlow Bot",
        }
      } else if (type === "report_generator") {
        nodeData = {
          label: "Report",
          title: "AutoFlow Report",
          content:
            "# Workflow Report\n\nThis report was generated automatically by AutoFlow.\n\n## Summary\n\nWorkflow executed successfully.",
          format: "pdf",
        }
      } else if (type === "social_media") {
        nodeData = {
          label: "Social post",
          platform: "twitter",
          content: "🚀 Posted automatically by AutoFlow!",
          image_path: "",
          webhook_url: "",
        }
      } else if (type === "notion") {
        nodeData = {
          label: "Notion page",
          database_id: "",
          title: "AutoFlow Entry",
          content: "",
        }
      } else if (type === "slack") {
        nodeData = {
          label: "Slack message",
          webhook_url: "",
          channel: "",
          message: "",
        }
      } else if (type === "airtable") {
        nodeData = {
          label: "Airtable record",
          base_id: "",
          table_name: "Table 1",
          fields: {},
        }
      } else if (type === "api_action" || type === "integration") {
        nodeData = {
          label: "API request",
          service: "Custom API",
          url: "",
          method: "POST",
          headers: {},
          body: {},
        }
      } else if (type === "delay") {
        nodeData = {
          label: "Wait",
          duration: 5,
          unit: "seconds",
        }
      }
      else {
        nodeData = {
          label: type === "gpt" ? "AI step" : nodeType(type).label,
          model: get().model,
          prompt: "", // Add prompt field for AI nodes
        }
      }

      newNode = {
        id,
        type,
        data: nodeData,
        position: at || {
          x: baseX + randomOffsetX,
          y: baseY + randomOffsetY,
        },
      }
    }

    set({ nodes: [...currentNodes, newNode] })
  },

  // Save current workflow
  saveWorkflow: async (name) => {
    try {
      const { nodes, edges, canvasActivityId } = get()
      const token = localStorage.getItem("token")

      if (!token) {
        throw new Error("Authentication required")
      }

      const response = await fetch(`${API_BASE_URL}/workflows/save`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          canvas_activity_id: get().currentWorkflowId ? undefined : get().canvasActivityId,
          name: name || `Workflow_${new Date().toISOString().slice(0, 16)}`,
          nodes,
          edges
        })
      })

      const result = await response.json()

      if (response.ok && result.workflow_id) {
        if (get().canvasActivityId === canvasActivityId) set({ currentWorkflowId: result.workflow_id })
        await get().loadWorkflows() // Refresh workflow list
        return { success: true, workflowId: result.workflow_id }
      } else {
        return { success: false, error: result.error || result.detail || "Could not save the workflow" }
      }
    } catch (error) {
      return { success: false, error: error.message }
    }
  },

  /**
   * Save changes to the open workflow in place. Without `nodes`/`edges` the canvas is saved;
   * pass the stored ones to only rename it.
   */
  updateWorkflow: async ({ name, nodes, edges } = {}) => {
    const { currentWorkflowId } = get()
    if (!currentWorkflowId) return { success: false, error: "This workflow has not been saved yet" }
    try {
      const token = localStorage.getItem("token")
      if (!token) throw new Error("Please sign in again")
      const response = await fetch(`${API_BASE_URL}/workflows/${currentWorkflowId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({ name, nodes: nodes || get().nodes, edges: edges || get().edges }),
      })
      const result = await response.json()
      // The server answers 200 with { error } when the update did not happen
      if (!response.ok || result.error) {
        return { success: false, error: result.error || result.detail || "Could not save the workflow" }
      }
      await get().loadWorkflows()
      return { success: true }
    } catch (error) {
      return { success: false, error: error.message }
    }
  },

  // Load all user workflows
  loadWorkflows: async () => {
    try {
      const token = localStorage.getItem("token")

      if (!token) {
        return { success: false }
      }

      const response = await fetch(`${API_BASE_URL}/workflows`, {
        headers: {
          "Authorization": `Bearer ${token}`
        }
      })

      const result = await response.json()

      if (response.ok && Array.isArray(result.workflows)) {
        set({ savedWorkflows: result.workflows })
        return { success: true }
      }
      return { success: false }
    } catch (error) {
      console.error("Failed to load workflows:", error)
      return { success: false }
    }
  },

  setWorkflowStatus: (status) => set({ workflowStatus: status }),

  checkWorkflowStatus: async (workflowId, signal) => {
    try {
      const token = localStorage.getItem("token")
      if (!token) return { is_active: false, status: 'idle' }
      const wfId = workflowId || get().activeWorkflowKey || get().currentWorkflowId || "current_canvas"
      const res = await fetch(`${API_BASE_URL}/workflows/${wfId}/status`, {
        headers: { "Authorization": `Bearer ${token}` },
        signal,
        cache: "no-store",
      })
      if (res.ok) {
        const data = await res.json()
        const status = data.status || (data.is_active ? 'active' : 'idle')
        const selected = get().activeWorkflowKey || get().currentWorkflowId || "current_canvas"
        if (signal?.aborted || wfId !== selected) return data
        set({ workflowStatus: status, activeWorkflowKey: status === 'active' ? wfId : null })
        get().applyWorkflowActivity(data)
        return data
      }
    } catch (e) {
      if (!signal?.aborted) console.warn("Failed to check workflow status", e)
    }
    return { is_active: false, status: 'idle' }
  },

  cancelWorkflowRun: async (workflowId) => {
    try {
      const token = localStorage.getItem("token")
      if (!token) return { success: false, error: "Authentication required" }
      const wfId = get().activeWorkflowKey || workflowId || get().currentWorkflowId || "current_canvas"
      const res = await fetch(`${API_BASE_URL}/workflows/${wfId}/cancel`, {
        method: "POST",
        headers: { "Authorization": `Bearer ${token}` }
      })
      const data = await res.json()
      if (res.ok) {
        set({ workflowStatus: 'idle', activeWorkflowKey: null })
        get().loadWorkflows()
        return { success: true, message: data.message }
      } else {
        return { success: false, error: data.error || data.detail || "Failed to cancel workflow" }
      }
    } catch (e) {
      return { success: false, error: e.message }
    }
  },

  // Load a specific workflow
  loadWorkflow: async (workflowId) => {
    try {
      if (workflowId === get().currentWorkflowId) return { success: true }
      const { savedWorkflows } = get()
      const workflow = savedWorkflows.find(w => w._id === workflowId)

      if (workflow) {
        set({
          editor: emptyEditor,
          editingStepId: null,
          lastRun: null,
          gmailCheck: null,
          activeWorkflowKey: null,
          canvasActivityId: nanoid(),
          nodes: workflow.nodes || [],
          edges: workflow.edges || [],
          currentWorkflowId: workflowId,
          workflowStatus: workflow.status || (workflow.is_active ? 'active' : 'idle'),
        })
        // Check live backend status as well
        get().checkWorkflowStatus(workflowId)
        return { success: true }
      } else {
        return { success: false, error: "Workflow not found" }
      }
    } catch (error) {
      return { success: false, error: error.message }
    }
  },

  // Delete a workflow
  deleteWorkflow: async (workflowId) => {
    try {
      const token = localStorage.getItem("token")

      if (!token) {
        throw new Error("Authentication required")
      }

      const response = await fetch(`${API_BASE_URL}/workflows/${workflowId}`, {
        method: "DELETE",
        headers: {
          "Authorization": `Bearer ${token}`
        }
      })

      const result = await response.json()

      // The server answers 200 with { error } when nothing was deleted
      if (response.ok && !result.error) {
        // If the deleted workflow was currently loaded, clear it
        const { currentWorkflowId } = get()
        if (currentWorkflowId === workflowId) {
          get().newWorkflow()
        }

        // Refresh workflow list
        await get().loadWorkflows()
        return { success: true }
      } else {
        return { success: false, error: result.error || result.detail || "Could not delete the workflow" }
      }
    } catch (error) {
      return { success: false, error: error.message }
    }
  },

  // Create new workflow
  newWorkflow: ({ viewMode = "canvas" } = {}) => {
    set({
      editor: { ...emptyEditor, viewMode },
      editingStepId: null,
      lastRun: null,
      gmailCheck: null,
      activeWorkflowKey: null,
      canvasActivityId: nanoid(),
      nodes: [],
      edges: [],
      currentWorkflowId: null,
      workflowStatus: 'idle',
    })
  },

  loadTemplate: (nodes, edges) => {
    // Assign clean positions if not provided
    const positioned = nodes.map((n, i) => ({
      ...n,
      position: n.position || { x: 160 + (i % 3) * 220, y: 120 + Math.floor(i / 3) * 200 },
    }))
    const styledEdges = (edges || []).map((e, i) => ({
      ...e,
      id: e.id || `te_${i}_${e.source}_${e.target}`,
      markerEnd: { type: 'arrowclosed', color: '#C9B8A6', width: 20, height: 20 },
      style: { stroke: '#C9B8A6', strokeWidth: 2 },
      animated: false,
    }))
    set({
      editor: emptyEditor,
      nodes: positioned, edges: styledEdges, currentWorkflowId: null, editingStepId: null, lastRun: null,
      gmailCheck: null, activeWorkflowKey: null, canvasActivityId: nanoid(), workflowStatus: 'idle',
    })
  },

  fetchAvailableModels: async () => {
    try {
      const token = localStorage.getItem("token")
      const res = await fetch(API_BASE_URL + (token ? "/api/user/models" : "/api/models"), {
        headers: token ? { Authorization: "Bearer " + token } : {},
        cache: "no-store",
      })
      if (res.ok) {
        const data = await res.json()
        const models = data.models || []
        if (models.length > 0) {
          const currentChosen = get().model
          const isStillValid = models.some(m => m.id === currentChosen)
          set({
            availableModels: models,
            model: isStillValid ? currentChosen : (data.current_model || models[0].id)
          })
          return models
        }
      }
    } catch (err) {
      console.warn("Notice fetching live models:", err)
    }
    set({ availableModels: [], model: "openai/gpt-oss-120b" })
  },
}))

if (typeof window !== "undefined") bindDraftSession(useFlowStore, useAuthStore)
