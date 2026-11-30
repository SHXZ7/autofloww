"use client"

/** Building blocks shared by the homepage sections below the opening video. */

import { useEffect, useState } from "react"
import { motion, useReducedMotion } from "framer-motion"

/** Fades and lifts its children into place the first time they scroll into view. */
export function Reveal({ children, delay = 0, className = "" }) {
  const reduced = useReducedMotion()
  return (
    <motion.div
      className={className}
      initial={reduced ? false : { opacity: 0, y: 36 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -60px 0px" }}
      transition={{ duration: 0.75, delay, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </motion.div>
  )
}

export function SectionHeading({ eyebrow, title, text }) {
  return (
    <Reveal className="mx-auto mb-12 max-w-3xl px-5 text-center sm:mb-16">
      <p className="mb-4 font-mono text-xs font-bold uppercase tracking-[0.22em] text-[#EB5E3D]">{eyebrow}</p>
      <h2 className="text-4xl font-bold leading-[1.04] tracking-[-0.035em] text-[#F6F1EA] sm:text-6xl">{title}</h2>
      {text && <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-[#B9ABA0] sm:text-lg">{text}</p>}
    </Reveal>
  )
}

/** The faint floor grid and warm glow carried over from the opening video. */
export function Backdrop({ glow = "50% 0%", colour = "rgba(235,94,61,0.14)" }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <div
        className="absolute inset-0 opacity-60"
        style={{
          backgroundImage:
            "linear-gradient(rgba(214,180,160,0.07) 1px, transparent 1px), linear-gradient(90deg, rgba(214,180,160,0.07) 1px, transparent 1px)",
          backgroundSize: "64px 64px",
          maskImage: `radial-gradient(ellipse 75% 65% at ${glow}, black, transparent)`,
          WebkitMaskImage: `radial-gradient(ellipse 75% 65% at ${glow}, black, transparent)`,
        }}
      />
      <div
        className="absolute inset-0"
        style={{ background: `radial-gradient(ellipse 55% 45% at ${glow}, ${colour}, transparent 70%)` }}
      />
    </div>
  )
}

/**
 * Steps through 0 … count-1 while `active`. With reduced motion it stays on the last
 * step, so demonstrations show their finished state.
 */
export function useSteps(active, count, interval) {
  const reduced = useReducedMotion()
  const [step, setStep] = useState(0)

  useEffect(() => {
    if (!active || reduced) return
    const timer = setInterval(() => setStep((value) => (value + 1) % count), interval)
    return () => clearInterval(timer)
  }, [active, reduced, count, interval])

  return reduced ? count - 1 : step
}
