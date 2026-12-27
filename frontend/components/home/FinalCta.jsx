"use client"

/** Closing call to action, set against the finished workflow from the opening video. */

import { useRef } from "react"
import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion"
import { ArrowRightIcon } from "@heroicons/react/24/outline"
import { lastFrameUrl } from "../HeroScrollVideo"
import { Reveal } from "./shared"

export default function FinalCta({ onStart, onLogin }) {
  const ref = useRef(null)
  const reduced = useReducedMotion()
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end end"] })
  const scale = useTransform(scrollYProgress, [0, 1], [1.25, 1])
  const y = useTransform(scrollYProgress, [0, 1], ["-8%", "0%"])

  return (
    // Tall, with the text near the top, so the workflow in the picture stays clear below it
    <section ref={ref} className="relative flex h-[118vh] min-h-[860px] items-start justify-center overflow-hidden px-5 pt-[13vh] text-center">
      <motion.div aria-hidden="true" className="absolute inset-0" style={reduced ? undefined : { scale, y }}>
        <picture>
          <source media="(max-aspect-ratio: 23/20)" srcSet={lastFrameUrl("mobile")} />
          <img src={lastFrameUrl("desktop")} alt="" loading="lazy" className="h-full w-full object-cover object-[50%_70%]" />
        </picture>
      </motion.div>
      <div
        aria-hidden="true"
        className="absolute inset-0"
        style={{ background: "linear-gradient(180deg, #0E0908 0%, rgba(14,9,8,0.55) 35%, rgba(14,9,8,0.35) 62%, #0E0908 100%)" }}
      />

      <Reveal className="relative max-w-3xl">
        <p className="mb-5 font-mono text-xs font-bold uppercase tracking-[0.22em] text-[#EB5E3D]">Next-gen automation</p>
        <h2 className="text-4xl font-bold leading-[1.02] tracking-[-0.04em] text-[#F6F1EA] [text-shadow:0_4px_40px_rgba(0,0,0,0.6)] sm:text-7xl">
          {onLogin ? "Ready to build your first workflow?" : "Ready to keep building?"}
        </h2>
        <p className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-[#E3D9D0] sm:text-lg">
          {onLogin ? "Join developers, creators, and teams automating their systems with modern AI nodes." : "Return to your workspace to edit workflows and check recent runs."}
        </p>
        <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onStart}
            className="inline-flex items-center gap-2 rounded-full bg-[#EB5E3D] px-8 py-4 text-base font-semibold text-white shadow-[0_10px_45px_rgba(235,94,61,0.45)] transition-all hover:scale-[1.03] hover:bg-[#D94F2F] active:scale-[0.98]"
          >
            {onLogin ? "Start Building Now" : "My Workspace"}
            <ArrowRightIcon className="h-4 w-4" />
          </button>
          {onLogin && (
            <button
              type="button"
              onClick={onLogin}
              className="rounded-full border border-white/25 bg-white/10 px-7 py-4 text-base font-semibold text-[#F6F1EA] backdrop-blur-md transition-colors hover:bg-white/20"
            >
              Log In to Workspace
            </button>
          )}
        </div>
        {onLogin && <p className="mt-5 text-xs text-[#A8998E]">Free plan · No credit card required</p>}
      </Reveal>
    </section>
  )
}
