"use client"

import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { createSilenceDetector } from "../lib/voice.mjs"
import { MicrophoneIcon, StopIcon, XMarkIcon } from "@heroicons/react/24/outline"
import { shortcutKey, shortcuts, matchesShortcut, insertTranscript, wav } from "../lib/voice.mjs"

const API = process.env.NEXT_PUBLIC_API_URL || "https://autoflow-f6hga9djg0a5b4fj.uaenorth-01.azurewebsites.net"
const readMode = () => localStorage.getItem(shortcutKey) || "windows"

export function VoiceSettings() {
  const [mode, setMode] = useState(() => typeof window === "undefined" ? "windows" : readMode())
  return (
    <section className="max-w-xl rounded-2xl border border-[#E5DCD0] bg-white p-6 text-[#241812]">
      <h2 className="text-lg font-semibold">Voice input</h2>
      <p className="mt-2 text-sm text-[#736357]">Press once to dictate. After 3 seconds of silence, AutoFlow sends the recording to Google Gemini for transcription. Press again to finish early or Escape to cancel. Recordings stop after 60 seconds. Review the text before sending.</p>
      <label className="mt-5 block text-sm font-semibold">Workspace shortcut
        <select value={mode} onChange={e => {
          localStorage.setItem(shortcutKey, e.target.value)
          setMode(e.target.value)
        }} className="mt-2 block w-full rounded-xl border border-[#E5DCD0] bg-white p-3">
          {Object.entries(shortcuts).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      <p className="mt-3 text-xs text-[#736357]">Saved in this browser. If Windows intercepts the keys, choose another shortcut or click the microphone.</p>
    </section>
  )
}

function release(session) {
  clearTimeout(session.timer)
  cancelAnimationFrame(session.frame)
  session.stream?.getTracks().forEach(track => track.stop())
  if (session.context?.state !== "closed") session.context?.close()
}

export default function VoiceInput({ input, setPrompt, disabled }) {
  const reduced = useReducedMotion()
  const active = useRef(null)
  const meter = useRef(null)
  const [phase, setPhase] = useState("")
  const [error, setError] = useState("")

  function cancel(message = "") {
    const session = active.current
    active.current = null
    if (session) {
      session.controller.abort()
      release(session)
    }
    setPhase("")
    setError(message)
  }

  async function transcribe(session) {
    if (active.current !== session) return
    release(session)
    setPhase("Transcribing")
    try {
      const clip = new Blob(session.chunks, { type: session.recorder.mimeType })
      const decoder = new OfflineAudioContext(1, 1, 16000)
      const audio = await decoder.decodeAudioData(await clip.arrayBuffer())
      const body = wav(audio.getChannelData(0).subarray(0, 960000))
      const response = await fetch(API + "/api/voice/transcribe", {
        method: "POST", body, signal: session.controller.signal,
        headers: { "Content-Type": "audio/wav", Authorization: "Bearer " + session.token },
      })
      const result = await response.json()
      if (active.current !== session) return
      if (!response.ok || !result.text) return cancel(result.detail || "No speech detected.")
      const field = input.current
      if (!field) return cancel()
      const unchanged = field.value === session.value
      const start = unchanged ? session.start : field.value.length
      const end = unchanged ? session.end : start
      const next = insertTranscript(field.value, result.text, start, end)
      setPrompt(next.value)
      cancel()
      requestAnimationFrame(() => {
        field.focus()
        field.setSelectionRange(next.cursor, next.cursor)
      })
    } catch {
      if (active.current === session) cancel("Could not transcribe the recording. Please try again.")
    }
  }

  async function toggle() {
    const current = active.current
    if (current) {
      if (current.recorder?.state === "recording") current.recorder.stop()
      return
    }
    if (disabled || !input.current) return
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      return setError("Microphone access requires a supported browser on HTTPS or localhost.")
    }
    const field = input.current
    const session = {
      value: field.value, start: field.selectionStart, end: field.selectionEnd,
      token: localStorage.getItem("token"), chunks: [], controller: new AbortController(),
    }
    active.current = session
    setError("")
    setPhase("Connecting")
    try {
      const context = session.context = new AudioContext()
      const stream = session.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } })
      if (active.current !== session) return release(session)
      const analyser = context.createAnalyser()
      analyser.fftSize = 2048
      context.createMediaStreamSource(stream).connect(analyser)
      const levels = new Uint8Array(analyser.frequencyBinCount)
      const samples = new Float32Array(analyser.fftSize)
      const silenceDetected = createSilenceDetector()
      function draw() {
        if (session.recorder.state !== "recording") return
        analyser.getFloatTimeDomainData(samples)
        if (silenceDetected(samples, performance.now())) {
          session.recorder.stop()
          return
        }
        analyser.getByteFrequencyData(levels)
        Array.from(meter.current?.children || []).forEach((bar, i) => {
          bar.style.height = (3 + levels[4 + i * 3] / 12) + "px"
        })
        session.frame = requestAnimationFrame(draw)
      }
      const recorder = session.recorder = new MediaRecorder(stream)
      recorder.ondataavailable = e => session.chunks.push(e.data)
      recorder.onstop = () => transcribe(session)
      recorder.onerror = () => { if (active.current === session) cancel("Recording failed.") }
      recorder.start()
      session.timer = setTimeout(() => { if (recorder.state === "recording") recorder.stop() }, 60000)
      draw()
      setPhase("Listening")
    } catch {
      if (active.current === session) cancel("Check your microphone and allow access in browser settings.")
    }
  }

  useEffect(() => {
    function handleKey(event) {
      if (event.key === "Escape" && active.current) {
        event.preventDefault()
        event.stopPropagation()
        cancel()
      } else if (matchesShortcut(event, readMode())) {
        if (!active.current && event.target !== input.current && event.target.closest?.("input,textarea,select,[contenteditable=true]")) return
        event.preventDefault()
        event.stopPropagation()
        toggle()
      }
    }
    window.addEventListener("keydown", handleKey, true)
    return () => window.removeEventListener("keydown", handleKey, true)
  })

  useEffect(() => {
    function hide() { if (document.hidden && active.current) cancel() }
    document.addEventListener("visibilitychange", hide)
    return () => {
      document.removeEventListener("visibilitychange", hide)
      const session = active.current
      active.current = null
      if (session) {
        session.controller.abort()
        release(session)
      }
    }
  }, [])

  const listening = phase === "Listening"
  return (
    <div className="relative flex">
      <button type="button" disabled={disabled && !phase} onMouseDown={e => e.preventDefault()} onClick={toggle}
        title="Dictate with Gemini · Configure in Settings → Voice"
        aria-label={listening ? "Finish dictation" : "Dictate with Gemini"}
        className="grid size-11 place-items-center rounded-full text-[#736357] hover:bg-[#F0E8DF] min-[901px]:size-7">
        {listening ? <StopIcon className="h-5 w-5 text-[#EB5E3D]" /> : <MicrophoneIcon className="h-5 w-5" />}
      </button>
      {typeof document !== "undefined" && createPortal(
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(20px+env(safe-area-inset-bottom))] z-[9999] flex justify-center">
          <AnimatePresence>
            {(phase || error) && (
              <motion.div
                key="dictation"
                initial={{ opacity: 0, y: reduced ? 0 : 14, scale: reduced ? 1 : 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: reduced ? 0 : 8, scale: reduced ? 1 : 0.97, transition: { duration: 0.16 } }}
                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                className="flex min-h-11 min-w-40 max-w-[90vw] items-center justify-center gap-3 rounded-3xl border border-white/10 bg-[#241812] px-4 py-2 text-xs text-white shadow-xl"
              >
                {listening && <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} aria-hidden ref={meter} className="flex h-6 items-center gap-0.5">
                  {Array.from({ length: 12 }, (_, i) => <span key={i} className="w-0.5 rounded-full bg-[#FF805F] motion-safe:transition-[height] motion-safe:duration-75" />)}
                </motion.div>}
                <span role="status">
                  <motion.span key={error || phase} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }}>{error || phase}</motion.span>
                </span>
                {error && <button type="button" className="pointer-events-auto rounded-full p-2 hover:bg-white/10" onClick={() => cancel()} aria-label="Dismiss"><XMarkIcon className="h-4 w-4" /></button>}
              </motion.div>
            )}
          </AnimatePresence>
        </div>,
        document.body
      )}
    </div>
  )
}
