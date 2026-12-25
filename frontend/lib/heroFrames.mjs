export const frameCount = 120

// A network chunk can contain multiple frames or split a header or image.
export async function readHeroFrames(response, onFrame) {
  if (!response.ok || !response.body) throw new Error("Animation stream unavailable")
  const reader = response.body.getReader()
  let pending = new Uint8Array()
  const seen = new Set()
  try {
    while (seen.size < frameCount) {
      const { value, done } = await reader.read()
      if (done) throw new Error("Animation stream incomplete")
      const bytes = new Uint8Array(pending.length + value.length)
      bytes.set(pending)
      bytes.set(value, pending.length)
      const view = new DataView(bytes.buffer)
      let offset = 0
      while (bytes.length - offset >= 5) {
        const index = bytes[offset]
        const size = view.getUint32(offset + 1, true)
        if (index >= frameCount || seen.has(index) || !size || size > 2 ** 20) {
          throw new Error("Invalid animation frame")
        }
        const end = offset + 5 + size
        if (end > bytes.length) break
        onFrame(index, new Blob([bytes.subarray(offset + 5, end)], { type: "image/webp" }))
        seen.add(index)
        offset = end
      }
      pending = bytes.subarray(offset)
    }
  } finally {
    reader.releaseLock()
  }
}
