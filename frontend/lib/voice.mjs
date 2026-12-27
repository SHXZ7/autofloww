export const shortcutKey = "autoflow-voice-shortcut"

// Each recording learns its own background level. Ignore brief clicks before speech.
export function createSilenceDetector() {
  let noise = 0.004
  let startedAt = null
  let lastSpeech = null
  return (samples, now) => {
    let power = 0
    for (const sample of samples) power += sample * sample
    const rms = Math.sqrt(power / samples.length)
    const threshold = Math.max(0.012, noise * 3)
    if (rms > threshold) {
      startedAt ??= now
      if (now - startedAt >= 100) lastSpeech = now
    } else {
      startedAt = null
      noise += (rms - noise) * 0.05
    }
    return lastSpeech !== null && startedAt === null && now - lastSpeech >= 3000
  }
}
export const shortcuts = {
  windows: "Ctrl + Windows",
  shift: "Ctrl + Shift + Space",
  alt: "Alt + Shift + V",
  off: "Microphone button only",
}

export function matchesShortcut(event, mode) {
  if (event.repeat || event.isComposing) return false
  const { ctrlKey, shiftKey, metaKey, altKey, code } = event
  if (mode === "windows") return ctrlKey && metaKey && !shiftKey && !altKey && /^(Meta|Control)(Left|Right)$/.test(code)
  if (mode === "shift") return ctrlKey && shiftKey && !metaKey && !altKey && code === "Space"
  return mode === "alt" && altKey && shiftKey && !metaKey && !ctrlKey && code === "KeyV"
}

export function insertTranscript(value, text, start, end) {
  const before = value.slice(0, start)
  const after = value.slice(end)
  const left = before && !/\s$/.test(before) ? " " : ""
  const right = after && !/^[\s.,!?]/.test(after) ? " " : ""
  const prefix = before + left + text.trim()
  return { value: prefix + right + after, cursor: prefix.length }
}

// Mono PCM at 16 kHz lets the backend validate duration without native codecs.
export function wav(samples) {
  const bytes = new ArrayBuffer(44 + samples.length * 2)
  const view = new DataView(bytes)
  const tag = (offset, name) => [...name].forEach((ch, i) => view.setUint8(offset + i, ch.charCodeAt(0)))
  tag(0, "RIFF")
  view.setUint32(4, bytes.byteLength - 8, true)
  tag(8, "WAVE")
  tag(12, "fmt ")
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, 16000, true)
  view.setUint32(28, 32000, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  tag(36, "data")
  view.setUint32(40, samples.length * 2, true)
  samples.forEach((v, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true))
  return bytes
}
