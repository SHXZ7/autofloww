/** How a step's output from a run is shown: done, error or skipped. */
export function resultState(output) {
  if (output === undefined || output === null) return null
  const text = typeof output === "string" ? output : JSON.stringify(output, null, 2)
  if (/^error/i.test(text)) return { state: "error", label: "Error", text }
  if (/^(skipped|no new emails|gmail trigger armed)/i.test(text)) return { state: "skipped", label: "Skipped", text }
  return { state: "done", label: "Done", text }
}
