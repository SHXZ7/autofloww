const canvasFields = ["nodes", "edges", "currentWorkflowId", "canvasActivityId", "editingStepId", "activeWorkflowKey", "model"]
const editorFields = ["viewMode", "prompt", "draftName", "pendingWorkflow", "pendingSummary", "requirements", "answer", "serviceFormValues"]

function pick(source, fields) {
  return Object.fromEntries(fields.filter(key => Object.hasOwn(source, key)).map(key => [key, source[key]]))
}

function readDraft(key) {
  try {
    const draft = JSON.parse(sessionStorage.getItem(key))
    if (!draft?.canvasActivityId || !Array.isArray(draft.nodes) || !Array.isArray(draft.edges) ||
        !draft.nodes.every(n => n?.id && n.data && n.position) ||
        !draft.edges.every(e => e?.source && e.target) ||
        !["canvas", "agent"].includes(draft.editor?.viewMode)) return null
    return { ...pick(draft, canvasFields), editor: pick(draft.editor, editorFields) }
  } catch {
    return null
  }
}

// A tab owns one working copy. Never replay requests, cache results or serialize auth state.
export function bindDraftSession(flow, auth) {
  let key = null
  let timer
  const save = () => {
    clearTimeout(timer)
    if (!key) return
    const state = flow.getState()
    const editor = pick(state.editor, editorFields)
    if (state.editor.isGenerating && !editor.prompt) editor.prompt = state.editor.requestText || ""
    try {
      const json = JSON.stringify({ ...pick(state, canvasFields), editor }, (field, value) => {
        // Keep credential-bearing configurations in memory only, even for pending forms.
        if (/^(password|secret|api[_-]?key|authorization|token|access_token|webhook_url|headers)$/i.test(field)
            && value && (typeof value !== "object" || Object.keys(value).length)) throw new Error("Private configuration")
        return value
      })
      sessionStorage.setItem(key, json)
    } catch {
      try { sessionStorage.removeItem(key) } catch { /* Storage unavailable */ }
    }
  }
  const switchAccount = ({ user, isAuthenticated }) => {
    const owner = isAuthenticated && (user?.id || user?._id || user?.email)
    const next = owner ? "af:editor:v1:" + owner : null
    if (next === key) return
    clearTimeout(timer)
    if (key) {
      try { sessionStorage.removeItem(key) } catch { /* Storage unavailable */ }
    }
    key = null
    const initial = flow.getInitialState()
    const draft = next && readDraft(next)
    flow.setState({ ...initial, ...draft, editor: { ...initial.editor, ...draft?.editor } })
    if (!draft) flow.getState().newWorkflow()
    key = next
  }
  switchAccount(auth.getState())
  auth.subscribe(switchAccount)
  flow.subscribe((state, previous) => {
    if (!key || (state.editor === previous.editor && canvasFields.every(k => state[k] === previous[k]))) return
    clearTimeout(timer)
    if (state.canvasActivityId !== previous.canvasActivityId) save()
    else timer = setTimeout(save, 200)
  })
  window.addEventListener("pagehide", save)
}
