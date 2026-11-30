"use client"

/** One large sentence that lights up word by word as the visitor scrolls. */

import { useRef } from "react"
import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion"
import { Backdrop } from "./shared"

const SENTENCE =
  "Describe the outcome. AutoFlow connects your AI models, apps and data into one flow, runs every step in the right order, and shows you exactly what happened."
const HIGHLIGHT = new Set(["AutoFlow"])

function Word({ progress, from, to, children, highlight }) {
  const opacity = useTransform(progress, [from, to], [0.12, 1])
  return (
    <motion.span style={{ opacity }} className={highlight ? "text-[#EB5E3D]" : undefined}>
      {children}{" "}
    </motion.span>
  )
}

export default function ScrollStatement() {
  const ref = useRef(null)
  const reduced = useReducedMotion()
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 70%", "end end"] })
  const words = SENTENCE.split(" ")

  return (
    <section ref={ref} className={reduced ? "relative py-28" : "relative h-[190vh]"}>
      <div className={reduced ? "" : "sticky top-0 flex h-[100svh] items-center"}>
        <Backdrop glow="50% 55%" />
        <p className="relative mx-auto max-w-[1100px] px-6 text-center font-display text-[2rem] font-bold leading-[1.18] tracking-[-0.03em] text-[#F6F1EA] sm:text-5xl lg:text-[3.7rem]">
          {reduced
            ? SENTENCE
            : words.map((word, i) => (
                <Word
                  key={`${word}-${i}`}
                  progress={scrollYProgress}
                  // Finish a little before the section ends, so the whole sentence can be read
                  from={(i / words.length) * 0.82}
                  to={((i + 2) / words.length) * 0.82}
                  highlight={HIGHLIGHT.has(word)}
                >
                  {word}
                </Word>
              ))}
        </p>
      </div>
    </section>
  )
}
