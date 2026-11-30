"use client"
import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { Bars3Icon, XMarkIcon } from "@heroicons/react/24/outline"
import dynamic from "next/dynamic"
import { motion, AnimatePresence } from "framer-motion"
import { useAuthStore } from "../../stores/authStore"
import HeroScrollVideo from "../../components/HeroScrollVideo"
import Logo from "../../components/Logo"
import CapabilityMarquee from "../../components/home/CapabilityMarquee"
import ScrollStatement from "../../components/home/ScrollStatement"
import FeatureBento from "../../components/home/FeatureBento"
import UseCaseStack from "../../components/home/UseCaseStack"
import FinalCta from "../../components/home/FinalCta"
import SiteFooter from "../../components/home/SiteFooter"

const InteractiveWorkflowPlayground = dynamic(() => import("../../components/InteractiveWorkflowPlayground"), { ssr: false })

export default function Homepage() {
  const router = useRouter()
  const [isScrolled, setIsScrolled] = useState(false)
  const [overHero, setOverHero] = useState(true)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [showTimeout, setShowTimeout] = useState(false)
  const { isAuthenticated, loading, checkAuth } = useAuthStore()

  useEffect(() => { checkAuth() }, [checkAuth])

  useEffect(() => {
    const fn = () => {
      setIsScrolled(window.scrollY > 30)
      const hero = document.getElementById("hero")
      // The header is clear over the opening video and frosted over the sections below
      if (hero) setOverHero(hero.getBoundingClientRect().bottom > 80)
    }
    fn()
    window.addEventListener("scroll", fn, { passive: true })
    return () => window.removeEventListener("scroll", fn)
  }, [loading])

  useEffect(() => {
    if (isAuthenticated === true) router.push("/")
  }, [isAuthenticated, router])

  useEffect(() => {
    const id = setTimeout(() => { if (loading) setShowTimeout(true) }, 3000)
    return () => clearTimeout(id)
  }, [loading])

  // The homepage still scrolls, but without a scrollbar drawn over the opening video
  useEffect(() => {
    document.documentElement.classList.add("no-scrollbar")
    return () => document.documentElement.classList.remove("no-scrollbar")
  }, [])

  useEffect(() => {
    const orig = document.body.style.backgroundColor
    document.body.style.backgroundColor = "#0E0908"
    return () => {
      document.body.style.backgroundColor = orig
    }
  }, [])

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0E0908]">
        <div className="text-center">
          <Logo size={44} inverse textClassName="text-2xl" />
          {showTimeout && (
            <p className="mt-4 text-sm text-[#B9ABA0]">
              <button onClick={() => window.location.reload()} className="text-[#EB5E3D] underline">Refresh</button>
              {" or "}
              <button onClick={() => router.push("/auth/login")} className="text-[#EB5E3D] underline">go to login</button>
            </p>
          )}
        </div>
      </div>
    )
  }

  const navLinks = [
    { label: "Home", href: "#", active: true },
    { label: "Playground", href: "#playground" },
    { label: "Workflows", href: "#workflows" },
    { label: "How It Works", href: "#how-it-works" },
  ]

  return (
    <div
      // overflow-x-clip, not hidden: "hidden" would stop the scroll story from pinning
      className="min-h-screen bg-[#0E0908] text-[#F6F1EA] font-sans selection:bg-[#EB5E3D]/40 selection:text-white overflow-x-clip"
    >
      
      {/* ── Top Navigation Bar ── */}
      <header
        className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${isScrolled ? "py-3" : "py-5 sm:py-7"} ${
          overHero ? "bg-transparent" : "bg-[#0E0908]/80 backdrop-blur-md border-b border-white/[0.07]"
        }`}
      >
        <div className="max-w-[1340px] mx-auto px-5 sm:px-10 flex items-center justify-between">
          
          {/* Brand Logo */}
          <a href="#" className="flex items-center gap-3 group">
            <Logo size={34} inverse textClassName="text-xl sm:text-2xl" />
          </a>

          {/* Center & Right Navigation Container */}
          <div className="hidden md:flex items-center gap-3">
            {/* Pill Navigation Links */}
            <nav
              className="flex items-center rounded-full px-7 py-2.5 gap-7 border bg-white/[0.08] border-white/[0.14] backdrop-blur-md"
            >
              {navLinks.map((link) => (
                <a
                  key={link.label}
                  href={link.href}
                  className={`text-[15px] font-medium tracking-tight transition-colors ${
                    link.active
                      ? "text-[#EB5E3D] font-semibold"
                      : "text-[#F6F1EA] hover:text-[#EB5E3D]"
                  }`}
                >
                  {link.label}
                </a>
              ))}
            </nav>

            {/* Request / Start CTA Button */}
            <button
              onClick={() => router.push("/auth/signup")}
              className="bg-[#EB5E3D] hover:bg-[#D94F2F] text-white text-[15px] font-medium px-6 py-2.5 rounded-full transition-all duration-200 shadow-sm hover:shadow-md hover:scale-[1.02] active:scale-[0.98]"
            >
              Get Started
            </button>
          </div>

          {/* Mobile Hamburger & Quick CTA */}
          <div className="flex md:hidden items-center gap-2">
            <button
              onClick={() => router.push("/auth/signup")}
              className="bg-[#EB5E3D] hover:bg-[#D94F2F] text-white text-xs font-semibold px-3.5 py-2 rounded-full transition-all"
            >
              Get Started
            </button>
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-full bg-white/10 text-[#F6F1EA] border border-white/15 backdrop-blur-md"
              aria-label="Toggle menu"
            >
              {mobileMenuOpen ? <XMarkIcon className="w-5 h-5" /> : <Bars3Icon className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Menu */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="md:hidden mx-4 mt-3 p-4 bg-[#17100D] rounded-2xl border border-white/10 shadow-2xl flex flex-col gap-3"
            >
              {navLinks.map((link) => (
                <a
                  key={link.label}
                  href={link.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`text-base font-medium py-1.5 px-3 rounded-lg transition-colors ${
                    link.active ? "text-[#EB5E3D] bg-white/10" : "text-[#F6F1EA] hover:text-[#EB5E3D]"
                  }`}
                >
                  {link.label}
                </a>
              ))}
              <div className="pt-2 border-t border-white/10 flex gap-2">
                <button
                  onClick={() => router.push("/auth/login")}
                  className="flex-1 py-2.5 text-sm font-medium text-[#F6F1EA] bg-white/10 rounded-xl"
                >
                  Log In
                </button>
                <button
                  onClick={() => router.push("/auth/signup")}
                  className="flex-1 py-2.5 text-sm font-medium text-white bg-[#EB5E3D] rounded-xl"
                >
                  Sign Up
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* ── Opening: the workflow video, played by scrolling ── */}
      <HeroScrollVideo onStart={() => router.push("/auth/signup")} onLogin={() => router.push("/auth/login")} />

      <CapabilityMarquee />
      <ScrollStatement />
      <FeatureBento />

      {/* ── Interactive Live Workflow Playground ── */}
      <div id="playground">
        <InteractiveWorkflowPlayground />
      </div>

      <UseCaseStack />
      <FinalCta onStart={() => router.push("/auth/signup")} onLogin={() => router.push("/auth/login")} />
      <SiteFooter />
    </div>
  )
}
