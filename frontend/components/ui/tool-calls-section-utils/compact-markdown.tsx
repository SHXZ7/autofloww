import React from "react";

interface CompactMarkdownProps {
  content: unknown;
}

export function CompactMarkdown({ content }: CompactMarkdownProps) {
  if (content === null || content === undefined) return null;

  if (typeof content === "object") {
    return (
      <div className="space-y-1.5 text-[12px]">
        {Object.entries(content as Record<string, unknown>).map(([key, val]) => (
          <div key={key} className="grid grid-cols-[75px_1fr] sm:grid-cols-[85px_1fr] gap-2 items-baseline">
            <span className="text-[12px] font-semibold text-[#64748B] uppercase tracking-wide select-none">
              {key}:
            </span>
            <span className="font-mono text-[11.5px] text-[#0F172A] font-medium break-words bg-white/90 px-2 py-1 rounded-md border border-[#E2E8F0] leading-relaxed">
              {typeof val === "object" ? JSON.stringify(val) : String(val)}
            </span>
          </div>
        ))}
      </div>
    );
  }

  const str = String(content);

  return (
    <div className="text-[12px] text-[#0F172A] font-medium leading-relaxed bg-white/90 px-2.5 py-1.5 rounded-md border border-[#E2E8F0] whitespace-pre-wrap break-words">
      {str}
    </div>
  );
}
