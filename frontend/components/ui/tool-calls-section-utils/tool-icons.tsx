import Image from "next/image";
import React from "react";

export function formatToolName(name: string): string {
  if (!name) return "";
  return name
    .replace(/[_-]/g, " ")
    .split(" ")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

export function getToolCategoryIcon(
  category: string,
  dimensions: { width?: number; height?: number } = { width: 20, height: 20 },
  iconUrl?: string,
): React.ReactNode {
  const w = dimensions.width || 20;
  const h = dimensions.height || 20;

  if (iconUrl) {
    return (
      <Image
        unoptimized
        width={w}
        height={h}
        src={iconUrl}
        alt={category}
        style={{ width: w, height: h }}
        className="rounded-lg object-contain shadow-xs"
      />
    );
  }

  const cat = (category || "").toLowerCase();

  switch (cat) {
    case "gmail":
    case "gmail_trigger":
    case "email":
      return (
        <div className="flex items-center justify-center rounded-lg bg-[#202124] p-1.5 shadow-md border border-white/10" style={{ width: w + 8, height: h + 8 }}>
          <svg viewBox="0 0 24 24" width={w} height={h} fill="none">
            <path d="M1.5 5.25v13.5a1.5 1.5 0 001.5 1.5h3v-7.5l6 4.5 6-4.5v7.5h3a1.5 1.5 0 001.5-1.5V5.25a1.5 1.5 0 00-2.4-1.2L12 10.05 3.9 4.05a1.5 1.5 0 00-2.4 1.2z" fill="#EA4335" />
            <path d="M18 12.75l3-2.25v9.75h-3v-7.5z" fill="#C5221F" />
            <path d="M6 12.75v7.5H3v-9.75l3 2.25z" fill="#FBBC04" />
            <path d="M18 5.25l-6 4.5-6-4.5A1.5 1.5 0 018.4 4.05L12 6.75l3.6-2.7a1.5 1.5 0 012.4 1.2z" fill="#4285F4" />
          </svg>
        </div>
      );

    case "google_calendar":
    case "calendar":
      return (
        <div className="flex items-center justify-center rounded-lg bg-[#1a73e8] p-1.5 shadow-md border border-white/10" style={{ width: w + 8, height: h + 8 }}>
          <svg viewBox="0 0 24 24" width={w} height={h} fill="white">
            <rect x="3" y="4" width="18" height="18" rx="2" fill="white" />
            <path d="M3 4h18v4H3z" fill="#1967d2" />
            <text x="12" y="18" fill="#1967d2" fontSize="9" fontWeight="bold" textAnchor="middle" fontFamily="sans-serif">31</text>
          </svg>
        </div>
      );

    case "google_sheets":
    case "sheets":
      return (
        <div className="flex items-center justify-center rounded-lg bg-[#0F9D58] p-1.5 shadow-md border border-white/10" style={{ width: w + 8, height: h + 8 }}>
          <svg viewBox="0 0 24 24" width={w} height={h} fill="white">
            <path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V5h14v14z" />
            <path d="M7 7h10v2H7zm0 4h10v2H7zm0 4h7v2H7z" fill="white" />
          </svg>
        </div>
      );

    case "executor":
    case "code":
    case "gpt":
    case "ai":
      return (
        <div className="flex items-center justify-center rounded-lg bg-[#0F292F] text-[#00E599] border border-[#00E599]/30 p-1.5 shadow-md" style={{ width: w + 8, height: h + 8 }}>
          <svg viewBox="0 0 24 24" width={w} height={h} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="16 18 22 12 16 6" />
            <polyline points="8 6 2 12 8 18" />
          </svg>
        </div>
      );

    case "handoff":
    case "delegate":
      return (
        <div className="flex items-center justify-center rounded-lg bg-[#0C2444] text-[#38BDF8] border border-[#38BDF8]/30 p-1.5 shadow-md" style={{ width: w + 8, height: h + 8 }}>
          <svg viewBox="0 0 24 24" width={w} height={h} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="7" y1="17" x2="17" y2="7" />
            <polyline points="7 7 17 7 17 17" />
          </svg>
        </div>
      );

    case "schedule":
      return (
        <div className="flex items-center justify-center rounded-lg bg-[#271E38] text-[#A855F7] border border-[#A855F7]/30 p-1.5 shadow-md" style={{ width: w + 8, height: h + 8 }}>
          <svg viewBox="0 0 24 24" width={w} height={h} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <polyline points="12 6 12 12 16 14" />
          </svg>
        </div>
      );

    case "slack":
      return (
        <div className="flex items-center justify-center rounded-lg bg-[#4A154B] text-white p-1.5 shadow-md" style={{ width: w + 8, height: h + 8 }}>
          <span className="font-bold text-xs">#</span>
        </div>
      );

    case "discord":
      return (
        <div className="flex items-center justify-center rounded-lg bg-[#5865F2] text-white p-1.5 shadow-md" style={{ width: w + 8, height: h + 8 }}>
          <svg viewBox="0 0 24 24" width={w} height={h} fill="currentColor">
            <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.929 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.893.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028z" />
          </svg>
        </div>
      );

    default:
      return (
        <div className="flex items-center justify-center rounded-lg bg-zinc-800 text-zinc-300 p-1.5 shadow-md border border-zinc-700" style={{ width: w + 8, height: h + 8 }}>
          <span className="text-xs">⚡</span>
        </div>
      );
  }
}
