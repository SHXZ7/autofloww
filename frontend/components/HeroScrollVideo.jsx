"use client"

/**
 * The homepage opening: a video that plays as the visitor scrolls, with captions.
 *
 * The "video" is a sequence of frames in public/hero, drawn on a canvas. Choosing the frame
 * from the scroll position scrubs smoothly in both directions, which seeking an MP4 does not.
 * Frames are produced by scripts/render_hero_video.py; keep FRAME_COUNT and the chapter
 * timings in step with it.
 *
 * The stage is pinned with `position: sticky`, so no ancestor may use `overflow: hidden`.
 */

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react"
import { ArrowDownIcon, ArrowRightIcon } from "@heroicons/react/24/outline"

import { frameCount as FRAME_COUNT, readHeroFrames } from "../lib/heroFrames.mjs"

const TRACK_VH = 700
// Change this after re-rendering, so browsers do not keep showing cached frames
const FRAME_VERSION = 5
// Decoded frames are large, so only those around the current position are kept
const DECODE_AHEAD = 8
const DECODE_LIMIT = 28
// Which height of the frame stays put when it is cropped to fit the window (0 top, 1 bottom)
const FOCUS_Y = 0.68

// `from` and `to` are positions in the video, 0 to 1
const INTRO = { from: -1, to: 0.095 }
const STEPS = [
  { from: 0.115, to: 0.245, title: "Describe it.", text: "Say what you want to automate in plain language. No code, no wiring diagrams." },
  { from: 0.265, to: 0.43, title: "It builds itself.", text: "AutoFlow lays out each step and connects them in the right order." },
  { from: 0.45, to: 0.55, title: "A lead arrives.", text: "Your form calls the webhook, and the workflow starts on its own." },
  { from: 0.567, to: 0.67, title: "AI decides.", text: "The message is read, the lead is scored, and the reason is explained." },
  { from: 0.69, to: 0.875, title: "Your tools update.", text: "A new row in Sheets, an email to sales and an alert on Discord." },
]
const OUTRO = { from: 0.9, to: 2 }

const frameUrl = (set, index) => `/hero/${set}/${String(index).padStart(3, "0")}.webp?v=${FRAME_VERSION}`
const within = (progress, part) => progress >= part.from && progress <= part.to
/** The finished workflow, reused as the closing section's background. */
export const lastFrameUrl = (set) => frameUrl(set, FRAME_COUNT - 1)

/** Which captions belong on screen. A name, so the page re-renders only when it changes. */
function sceneAt(progress) {
  if (progress < 0.03) return "start"
  if (within(progress, INTRO)) return "intro"
  if (within(progress, OUTRO)) return "outro"
  return String(STEPS.findIndex((step) => within(progress, step))) // "-1" between two captions
}

/** Subscribes to a CSS media query. Returns false while rendering on the server. */
function useMediaQuery(query) {
  const subscribe = useCallback(
    (onChange) => {
      const list = window.matchMedia(query)
      list.addEventListener("change", onChange)
      return () => list.removeEventListener("change", onChange)
    },
    [query]
  )
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false
  )
}

/**
 * Draws the frame matching the scroll position and returns the scene being shown.
 *
 * Stream compressed frames in one request, decoding only near the current view.
 */
function useScrubbedFrames(trackRef, canvasRef, barRef, set) {
  const [scene, setScene] = useState("start")

  useEffect(() => {
    const canvas = canvasRef.current
    const track = trackRef.current
    if (!canvas || !track) return
    const context = canvas.getContext("2d")
    const files = new Array(FRAME_COUNT)
    const decoded = new Map()
    const decoding = new Set()
    const abort = new AbortController()
    let cancelled = false
    let current = null
    let drawn = ""
    let animation = 0

    // Where the visitor is, and which way they are scrolling
    let focus = 0
    let direction = 1
    const requested = new Set()
    const wake = () => {
      if (!cancelled && !animation) animation = requestAnimationFrame(tick)
    }
    const storeFrame = (index, blob) => {
      files[index] = blob
      wake()
    }

    // Older deployments and interrupted streams can still use individual WebPs.
    const fallback = async () => {
      while (!cancelled) {
        let best = -1
        let bestCost = Infinity
        for (let i = 0; i < FRAME_COUNT; i++) {
          if (files[i] || requested.has(i)) continue
          const ahead = (i - focus) * direction
          const cost = ahead >= 0 ? ahead : -ahead * 3
          if (cost < bestCost) {
            best = i
            bestCost = cost
          }
        }
        if (best < 0) return
        requested.add(best)
        try {
          const response = await fetch(frameUrl(set, best), { signal: abort.signal })
          if (response.ok) storeFrame(best, await response.blob())
        } catch {
          // A missing frame is covered by its neighbours.
        }
      }
    }

    /** The closest index to `wanted` for which `has` is true, or -1. */
    const nearest = (wanted, has) => {
      for (let distance = 0; distance < FRAME_COUNT; distance++) {
        if (has(wanted - distance)) return wanted - distance
        if (has(wanted + distance)) return wanted + distance
      }
      return -1
    }

    const decode = (index) => {
      if (!files[index] || decoded.has(index) || decoding.has(index) || decoding.size >= 4) return
      decoding.add(index)
      createImageBitmap(files[index])
        .then((bitmap) => {
          if (cancelled) return bitmap.close()
          decoded.set(index, bitmap)
          // Release whatever is now furthest from view
          while (decoded.size > DECODE_LIMIT) {
            let furthest = index
            for (const key of decoded.keys()) {
              if (Math.abs(key - focus) > Math.abs(furthest - focus)) furthest = key
            }
            decoded.get(furthest).close()
            decoded.delete(furthest)
          }
        })
        .catch(() => { files[index] = null })
        .finally(() => {
          decoding.delete(index)
          wake()
        })
    }

    let previous = performance.now()
    const tick = (now) => {
      animation = 0
      // The same easing speed whatever the device's frame rate
      const easing = 1 - Math.pow(0.86, Math.min(50, Math.max(0, now - previous)) / 16.7)
      previous = now
      const box = track.getBoundingClientRect()
      const distance = box.height - window.innerHeight
      const target = Math.min(1, Math.max(0, distance > 0 ? -box.top / distance : 0))
      // Glide towards the scroll position so wheel steps do not look like jumps
      const heading = Math.sign(target - (current ?? target)) || direction
      current = current === null || Math.abs(target - current) < 0.0004 ? target : current + (target - current) * easing

      // Nothing to draw once the video has been scrolled well past
      if (box.bottom < -window.innerHeight) return

      if (current !== target) wake()
      const wanted = Math.round(current * (FRAME_COUNT - 1))
      focus = wanted
      direction = heading
      const available = nearest(wanted, (i) => Boolean(files[i]))
      if (available >= 0) {
        decode(available)
        // Prepare the frames in the direction of travel first
        for (let step = 1; step <= DECODE_AHEAD; step++) {
          decode(wanted + step * heading)
          if (step <= 2) decode(wanted - step * heading)
        }
      }

      const index = nearest(wanted, (i) => decoded.has(i))
      const image = decoded.get(index)
      // No more canvas pixels than the frame can fill: the browser stretches it far more cheaply
      const ratio = image
        ? Math.min(window.devicePixelRatio || 1, 2, image.width / canvas.clientWidth, image.height / canvas.clientHeight)
        : 1
      const width = Math.round(canvas.clientWidth * ratio)
      const height = Math.round(canvas.clientHeight * ratio)
      const key = `${index}:${width}x${height}`
      if (image && key !== drawn) {
        drawn = key
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width
          canvas.height = height
        }
        const scale = Math.max(width / image.width, height / image.height)
        const w = Math.round(image.width * scale)
        const h = Math.round(image.height * scale)
        context.imageSmoothingQuality = "high"
        // Whole-pixel offsets keep an unscaled frame perfectly sharp. When the frame has to be
        // cropped top and bottom, take more from the top: the action sits in the lower part.
        context.drawImage(image, Math.round((width - w) / 2), Math.round((height - h) * FOCUS_Y), w, h)
        canvas.dataset.frame = String(index)
      }
      if (barRef.current) barRef.current.style.transform = `scaleX(${current})`
      setScene(sceneAt(current))
    }
    window.addEventListener("scroll", wake, { passive: true })
    window.addEventListener("resize", wake)
    const observer = new ResizeObserver(wake)
    observer.observe(canvas)
    wake()
    // Wait for the media query snapshot on hydration before choosing the file.
    const start = requestAnimationFrame(() => {
      fetch(`/hero/${set}/frames.bin?v=${FRAME_VERSION}`, { signal: abort.signal })
        .then(response => readHeroFrames(response, storeFrame))
        .catch(() => {
          if (!cancelled) for (let i = 0; i < 6; i++) fallback()
        })
    })

    return () => {
      window.removeEventListener("scroll", wake)
      window.removeEventListener("resize", wake)
      observer.disconnect()
      cancelAnimationFrame(start)
      cancelled = true
      abort.abort()
      cancelAnimationFrame(animation)
      decoded.forEach((bitmap) => bitmap.close())
    }
  }, [trackRef, canvasRef, barRef, set])

  return scene
}

// Parts of a caption slide in one after another
const REVEAL =
  "transition-[opacity,translate] duration-700 ease-out group-data-[active=false]:translate-y-8 group-data-[active=false]:opacity-0"

function Layer({ active, className, children }) {
  return (
    <div
      inert={!active}
      data-active={active}
      className={`group absolute inset-0 transition-opacity duration-500 ease-out ${
        active ? "opacity-100" : "pointer-events-none opacity-0"
      } ${className}`}
    >
      {children}
    </div>
  )
}

function Buttons({ primary, onStart, onLogin }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-3">
      <button
        type="button"
        onClick={onStart}
        className="inline-flex items-center gap-2 rounded-full bg-[#EB5E3D] px-7 py-3.5 text-[15px] font-semibold text-white shadow-[0_8px_30px_rgba(235,94,61,0.35)] transition-colors hover:bg-[#D94F2F]"
      >
        {primary}
        <ArrowRightIcon className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={onLogin}
        className="rounded-full border border-white/25 bg-white/10 px-6 py-3.5 text-[15px] font-semibold text-[#F6F1EA] transition-colors hover:bg-white/20"
      >
        Log In
      </button>
    </div>
  )
}

function Headline() {
  return (
    <>
      <h1 className="text-[2.5rem] font-bold leading-[1.04] tracking-[-0.035em] text-[#F6F1EA] [text-shadow:0_2px_30px_rgba(20,10,5,0.45)] sm:text-6xl lg:text-[5rem]">
        Visual, smart, fast.
        <br />
        Workflows for everyone.
      </h1>
      <p className="mx-auto mb-7 mt-5 max-w-xl text-base leading-relaxed text-[#F6F1EA]/85 sm:text-lg">
        Visual, intelligent automation that connects AI, APIs, and workflows in real time. Build and run powerful automations without code.
      </p>
    </>
  )
}

function ScrollingHero({ onStart, onLogin }) {
  // Tall or square windows get the portrait render, with captions above the picture
  const portrait = useMediaQuery("(max-aspect-ratio: 23/20)")
  const trackRef = useRef(null)
  const canvasRef = useRef(null)
  const barRef = useRef(null)
  const set = portrait ? "mobile" : "desktop"
  const scene = useScrubbedFrames(trackRef, canvasRef, barRef, set)

  const intro = scene === "start" || scene === "intro"
  const outro = scene === "outro"
  const middle = !intro && !outro

  const skip = () => {
    const track = trackRef.current
    if (!track) return
    const top = track.getBoundingClientRect().bottom + window.scrollY
    window.scrollTo({ top, behavior: "smooth" })
  }

  return (
    <div ref={trackRef} id="hero" className="relative bg-[#0E0908]" style={{ height: `${TRACK_VH}vh` }}>
      {/* Target of the "How It Works" menu link */}
      <div id="how-it-works" aria-hidden="true" className="absolute" style={{ top: `${(TRACK_VH - 100) * 0.17}vh` }} />

      <div className="sticky top-0 h-[100svh] overflow-hidden">
        {/* First frame, painted before any script has run */}
        <picture>
          <source media="(max-aspect-ratio: 23/20)" srcSet={frameUrl("mobile", 0)} />
          <img src={frameUrl("desktop", 0)} alt="" fetchPriority="high" className="absolute inset-0 h-full w-full object-cover object-[50%_68%]" />
        </picture>
        <canvas
          ref={canvasRef}
          role="img"
          aria-label="Animation: a plain-language request becomes a five-step workflow that scores a new sales lead, logs it to Google Sheets, emails sales and posts to Discord."
          className="absolute inset-0 h-full w-full"
        />

        {/* Keeps the captions readable over the picture */}
        <div
          aria-hidden="true"
          className={`absolute inset-0 transition-opacity duration-500 ${middle ? "opacity-100" : "opacity-0"}`}
          style={{
            background: portrait
              ? "linear-gradient(180deg, rgba(10,7,6,0.88) 0%, rgba(10,7,6,0.6) 26%, transparent 46%)"
              : "linear-gradient(90deg, rgba(10,7,6,0.9) 0%, rgba(10,7,6,0.62) 28%, transparent 50%)",
          }}
        />

        <Layer active={intro} className="flex flex-col items-center px-5 pt-[104px] text-center sm:pt-[17vh]">
          <Headline />
        </Layer>

        {STEPS.map((step, i) => (
          <Layer
            key={step.title}
            active={scene === String(i)}
            className={`flex flex-col px-6 sm:px-10 ${portrait ? "items-center pt-[104px] text-center" : "justify-center"}`}
          >
            <div className={portrait ? "max-w-md" : "mx-auto w-full max-w-[1340px]"}>
              <div className={portrait ? "" : "max-w-[420px]"}>
                <p className={`mb-3 font-mono text-sm font-bold tracking-[0.2em] text-[#EB5E3D] ${REVEAL}`}>
                  0{i + 1} <span className="text-[#F6F1EA]/40">/ 0{STEPS.length}</span>
                </p>
                <h2 className={`text-4xl font-bold leading-[1.05] tracking-tight text-[#F6F1EA] delay-100 sm:text-5xl lg:text-6xl ${REVEAL}`}>
                  {step.title}
                </h2>
                <p className={`mt-4 text-base leading-relaxed text-[#D5CDC5] delay-200 sm:text-lg ${REVEAL}`}>{step.text}</p>
              </div>
            </div>
          </Layer>
        ))}

        <Layer active={outro} className="flex flex-col items-center px-5 pt-[112px] text-center sm:pt-[17vh]">
          <h2 className="text-4xl font-bold leading-[1.05] tracking-tight text-[#F6F1EA] sm:text-6xl">
            Done. Every step tracked.
          </h2>
          <p className="mx-auto mb-7 mt-4 max-w-lg text-base leading-relaxed text-[#F6F1EA]/85 sm:text-lg">
            One request became a working automation. Now build yours.
          </p>
          <Buttons primary="Build your first workflow" onStart={onStart} onLogin={onLogin} />
        </Layer>

        <div
          className={`pointer-events-none absolute bottom-6 flex flex-col items-center gap-2 whitespace-nowrap text-xs font-semibold uppercase tracking-[0.18em] text-[#F6F1EA]/70 transition-opacity duration-500 ${
            // On wide screens the prompt card fills the middle, so the hint sits to the side
            portrait ? "left-1/2 -translate-x-1/2" : "right-8"
          } ${scene === "start" ? "opacity-100" : "opacity-0"}`}
        >
          Scroll to see it work
          <ArrowDownIcon className="w-4 h-4 animate-bounce" />
        </div>

        <p
          className={`absolute bottom-5 left-5 text-[12px] text-[#F6F1EA]/55 transition-opacity duration-500 sm:left-10 ${
            middle ? "opacity-100" : "opacity-0"
          }`}
        >
          Example run with sample data
        </p>
        <button
          type="button"
          onClick={skip}
          className={`absolute bottom-3.5 right-4 rounded-full border border-white/20 bg-black/55 px-4 py-2 text-xs font-semibold text-[#F6F1EA]/85 transition-opacity duration-500 hover:bg-white/15 sm:right-8 ${
            middle ? "opacity-100" : "pointer-events-none opacity-0"
          }`}
          tabIndex={middle ? 0 : -1}
        >
          Skip intro
        </button>
        <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[3px] bg-white/10">
          <div ref={barRef} className="h-full origin-left bg-[#EB5E3D]" style={{ transform: "scaleX(0)" }} />
        </div>
      </div>
    </div>
  )
}

/** For visitors who turn animations off: one still picture and the steps as a list. */
function StillHero() {
  return (
    <div id="hero" className="bg-[#0E0908] px-5 pb-20 pt-32 text-center sm:pt-40">
      <Headline />
      <picture>
        <source media="(max-aspect-ratio: 23/20)" srcSet={frameUrl("mobile", FRAME_COUNT - 1)} />
        <img
          src={frameUrl("desktop", FRAME_COUNT - 1)}
          alt="A finished five-step workflow: webhook, AI scoring, Google Sheets, email and Discord."
          className="mx-auto mt-12 w-full max-w-[1100px] rounded-3xl border border-white/10"
        />
      </picture>
      <ol id="how-it-works" className="mx-auto mt-10 grid max-w-[1100px] gap-4 text-left sm:grid-cols-2 lg:grid-cols-3">
        {STEPS.map((step, i) => (
          <li key={step.title} className="rounded-2xl border border-white/10 bg-white/5 p-5">
            <h2 className="text-lg font-bold text-[#F6F1EA]">
              {i + 1}. {step.title}
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-[#D5CDC5]">{step.text}</p>
          </li>
        ))}
      </ol>
    </div>
  )
}

export default function HeroScrollVideo(props) {
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)")
  const shortScreen = useMediaQuery("(max-height: 539px)")
  const Hero = reducedMotion || shortScreen ? StillHero : ScrollingHero
  return <Hero {...props} />
}
