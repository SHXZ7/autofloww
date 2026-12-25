import { readFileSync, writeFileSync } from "node:fs"
import { frameCount } from "../lib/heroFrames.mjs"

// Send the opening first, then cover the entire track for fast scrolling.
// Each record has a 1-byte frame number and a 4-byte little-endian length.
const indices = Array.from({ length: frameCount }, (_, i) => i)
const order = new Set([
  ...indices.slice(0, 10),
  ...indices.filter(i => i % 4 === 0),
  frameCount - 1,
  ...indices,
])

for (const layout of ["desktop", "mobile"]) {
  const root = new URL(`../public/hero/${layout}/`, import.meta.url)
  const records = []
  for (const index of order) {
    const frame = readFileSync(new URL(`${String(index).padStart(3, "0")}.webp`, root))
    const header = Buffer.alloc(5)
    header.writeUInt8(index)
    header.writeUInt32LE(frame.length, 1)
    records.push(header, frame)
  }
  writeFileSync(new URL("frames.bin", root), Buffer.concat(records))
}
