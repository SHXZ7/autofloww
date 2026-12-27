"use client";

import React from "react";
import { LayoutGrid, Bot } from "lucide-react";

interface ModeSwitcherProps {
  mode: "canvas" | "agent";
  onModeChange: (mode: "canvas" | "agent") => void;
  className?: string;
  isMobile?: boolean;
}

export function ModeSwitcher({ mode, onModeChange, className = "", isMobile = false }: ModeSwitcherProps) {
  return (
    <div
      className={`inline-flex items-center gap-1 p-1 rounded-full bg-white border border-[#E2E8F0] shadow-[0_8px_24px_rgba(36,24,18,0.08)] backdrop-blur-md z-30 select-none ${className}`}
    >
      <button
        type="button"
        onClick={() => onModeChange("canvas")}
        className={`w-8 h-8 flex items-center justify-center rounded-full transition-all duration-200 cursor-pointer ${
          mode === "canvas"
            ? "bg-[#18181B] text-white shadow-xs"
            : "text-[#64748B] hover:text-[#18181B] hover:bg-[#F1F5F9]"
        }`}
        title="Controller mode (canvas)"
        aria-label="Controller mode" aria-pressed={mode === "canvas"}
      >
        <LayoutGrid className="w-4 h-4" />
      </button>

      <button
        type="button"
        onClick={() => onModeChange("agent")}
        className={`w-8 h-8 flex items-center justify-center rounded-full transition-all duration-200 cursor-pointer ${
          mode === "agent"
            ? "bg-[#18181B] text-white shadow-xs"
            : "text-[#64748B] hover:text-[#18181B] hover:bg-[#F1F5F9]"
        }`}
        title="Agent mode"
        aria-label="Agent mode" aria-pressed={mode === "agent"}
      >
        <Bot className="w-4 h-4 stroke-[2]" />
      </button>
    </div>
  );
}

export default ModeSwitcher;
