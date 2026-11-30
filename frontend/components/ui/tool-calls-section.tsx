"use client";

import type { ReactNode } from "react";
import { useMemo, useState } from "react";

import { Loader2, Check } from "lucide-react";

import {
  HugeiconsIcon,
  ArrowDown01Icon,
  ToolsIcon,
} from "@/components/ui/tool-calls-section-utils/icons";
import { cn } from "@/lib/utils";
import {
  formatToolName,
  getToolCategoryIcon,
} from "@/components/ui/tool-calls-section-utils/tool-icons";
import { CompactMarkdown } from "@/components/ui/tool-calls-section-utils/compact-markdown";

// ============================================================================
// Types
// ============================================================================

export interface ToolCallEntry {
  /** Name of the tool that was called */
  tool_name: string;
  /** Category/integration the tool belongs to (e.g., "gmail", "search", "memory") */
  tool_category: string;
  /** Human-readable message describing what the tool did */
  message?: string;
  /** Whether to show the category label (default: true) */
  show_category?: boolean;
  /** Unique ID for this tool call */
  tool_call_id?: string;
  /** Input parameters passed to the tool */
  inputs?: Record<string, unknown>;
  /** Output/result from the tool */
  output?: string;
  /** URL to custom icon for integrations */
  icon_url?: string;
  /** Friendly name for the integration (e.g., "Linear", "Slack") */
  integration_name?: string;
  /** Step execution status for live animation */
  status?: "idle" | "waiting" | "running" | "completed";
  /** Whether this is currently the active executing step */
  isCurrentStep?: boolean;
}

export interface IntegrationInfo {
  iconUrl?: string;
  name?: string;
}

export interface ToolCallsSectionProps {
  /** Array of tool call entries to display */
  toolCalls: ToolCallEntry[];
  /** Optional map of integration IDs to their info for icon/name lookup */
  integrations?: Map<string, IntegrationInfo>;
  /** Maximum number of icons to show in the stacked display (default: 10) */
  maxIconsToShow?: number;
  /** Whether to start with the accordion expanded (default: false) */
  defaultExpanded?: boolean;
  /** Custom class name for the container */
  className?: string;
  /** Custom icon size (default: 21) */
  iconSize?: number;
  /** Custom icon renderer override */
  renderIcon?: (call: ToolCallEntry, size: number) => ReactNode;
  /** Custom content renderer override for inputs/outputs */
  renderContent?: (content: unknown) => ReactNode;
}

// ============================================================================
// Helper Components
// ============================================================================

interface ChevronIconProps {
  isExpanded: boolean;
  size?: number;
  className?: string;
}

function ChevronIcon({
  isExpanded,
  size = 18,
  className = "",
}: ChevronIconProps) {
  return (
    <HugeiconsIcon
      icon={ArrowDown01Icon}
      size={size}
      className={cn(
        "transition-transform duration-200",
        isExpanded && "rotate-180",
        className,
      )}
    />
  );
}

// ============================================================================
// Main Component
// ============================================================================

export function ToolCallsSection({
  toolCalls,
  integrations,
  maxIconsToShow = 10,
  defaultExpanded = false,
  className,
  iconSize = 21,
  renderIcon,
  renderContent,
}: ToolCallsSectionProps) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const [expandedCalls, setExpandedCalls] = useState<Set<number>>(new Set());

  // Create a lookup map for custom integrations by id
  const integrationLookup = useMemo(() => {
    if (integrations) return integrations;
    return new Map<string, IntegrationInfo>();
  }, [integrations]);

  // Helper to get icon_url with fallback to integrations lookup
  const getIconUrl = (call: ToolCallEntry): string | undefined => {
    if (call.icon_url) return call.icon_url;
    const integration = integrationLookup.get(call.tool_category);
    return integration?.iconUrl;
  };

  // Helper to get integration_name with fallback to integrations lookup
  const getIntegrationName = (call: ToolCallEntry): string | undefined => {
    if (call.integration_name) return call.integration_name;
    const integration = integrationLookup.get(call.tool_category);
    return integration?.name;
  };

  const toggleCallExpansion = (index: number) => {
    setExpandedCalls((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  if (toolCalls.length === 0) return null;

  // Default icon renderer
  const defaultRenderIcon = (call: ToolCallEntry, size: number) => {
    const icon = getToolCategoryIcon(
      call.tool_category || "general",
      { width: size, height: size },
      getIconUrl(call),
    );
    return (
      icon || (
        <div className="p-1 min-w-8 min-h-8 bg-[#F1F5F9] border border-[#E2E8F0] rounded-lg text-[#475569]">
          <HugeiconsIcon icon={ToolsIcon} size={size} />
        </div>
      )
    );
  };

  const iconRenderer = renderIcon || defaultRenderIcon;

  // Default content renderer
  const defaultRenderContent = (content: unknown) => (
    <CompactMarkdown content={content} />
  );

  const contentRenderer = renderContent || defaultRenderContent;

  // Render stacked rotated icons (deduplicated by category for cleaner display)
  const renderStackedIcons = () => {
    const seenCategories = new Set<string>();
    const uniqueIcons = toolCalls.filter((call) => {
      const category = call.tool_category || "general";
      if (seenCategories.has(category)) return false;
      seenCategories.add(category);
      return true;
    });
    const displayIcons = uniqueIcons.slice(0, maxIconsToShow);

    return (
      <div className="flex min-h-8 items-center -space-x-2">
        {displayIcons.map((call, index) => (
          <div
            key={`${call.tool_name}-${index}`}
            className="relative flex min-w-8 items-center justify-center"
            style={{
              rotate:
                displayIcons.length > 1
                  ? index % 2 === 0
                    ? "8deg"
                    : "-8deg"
                  : "0deg",
              zIndex: index,
            }}
          >
            {iconRenderer(call, iconSize)}
          </div>
        ))}
        {uniqueIcons.length > maxIconsToShow && (
          <div className="z-0 flex size-7 min-h-7 min-w-7 items-center justify-center rounded-lg bg-[#F1F5F9] border border-[#E2E8F0] text-xs text-[#334155] font-semibold">
            +{uniqueIcons.length - maxIconsToShow}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className={cn("w-full max-w-full", className)}>
      {/* Collapsible Header */}
      <button
        type="button"
        onClick={() => setIsExpanded(!isExpanded)}
        className="flex items-center gap-2 text-[#0F172A] hover:text-[#2563EB] cursor-pointer py-2 transition-colors font-semibold"
      >
        {renderStackedIcons()}
        <span className="text-xs font-bold transition-all duration-200 text-[#0F172A]">
          Used {toolCalls.length} tool
          {toolCalls.length > 1 ? "s" : ""}
        </span>
        <ChevronIcon isExpanded={isExpanded} className="text-[#64748B]" />
      </button>

      {/* Collapsible Content */}
      <div
        className={cn(
          "overflow-hidden transition-all duration-200",
          isExpanded ? "max-h-[2000px] opacity-100" : "max-h-0 opacity-0",
        )}
      >
        <div className="space-y-1.5 pt-1">
          {toolCalls.map((call, index) => {
            const hasCategoryText =
              call.show_category !== false &&
              call.tool_category &&
              call.tool_category !== "unknown";
            const hasDetails = call.inputs || call.output;
            const isCallExpanded = expandedCalls.has(index);
            const status = call.status || "idle";
            const isRunning = status === "running" || Boolean(call.isCurrentStep);
            const isCompleted = status === "completed";
            const isWaiting = status === "waiting";
            const nextCall = toolCalls[index + 1];

            return (
              <div
                key={`${call.tool_name}-step-${index}`}
                className="flex items-stretch gap-3"
              >
                {/* Icon column with dynamic connector line */}
                <div className="flex flex-col items-center self-stretch">
                  <div className="relative min-h-8 min-w-8 flex items-center justify-center shrink-0">
                    <div
                      className={cn(
                        "transition-all duration-300 rounded-xl",
                        isRunning && "ring-4 ring-[#2EA38D]/25 shadow-[0_0_14px_rgba(46,163,141,0.45)] scale-105",
                        isWaiting && "opacity-50 grayscale-[30%]",
                      )}
                    >
                      {iconRenderer(call, iconSize)}
                    </div>

                    {/* Small badge overlay on icon */}
                    {isCompleted && (
                      <div className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-[#16A34A] border-2 border-white flex items-center justify-center text-white shadow-xs">
                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                      </div>
                    )}
                    {isRunning && (
                      <div className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-[#2EA38D] border-2 border-white flex items-center justify-center text-white shadow-xs">
                        <Loader2 className="w-2.5 h-2.5 animate-spin stroke-[3]" />
                      </div>
                    )}
                  </div>

                  {index < toolCalls.length - 1 && (
                    <div className="relative w-0.5 flex-1 min-h-5 my-1 overflow-hidden rounded-full">
                      {/* Track */}
                      <div
                        className={cn(
                          "w-full h-full transition-colors duration-300",
                          isCompleted ? "bg-[#2EA38D]" : "bg-[#E2E8F0]"
                        )}
                      />
                      {/* Animated gradient beam traveling down to next step */}
                      {(isRunning || (isCompleted && nextCall?.status === "running")) && (
                        <div className="absolute inset-x-0 top-0 h-full w-full bg-gradient-to-b from-transparent via-[#2EA38D] to-transparent animate-pulse" />
                      )}
                    </div>
                  )}
                </div>

                {/* Content column */}
                <div
                  className={cn(
                    "flex-1 min-w-0 pb-3 transition-all duration-300 rounded-xl",
                    isRunning && "bg-[#2EA38D]/[0.05] p-2.5 -m-1 border border-[#2EA38D]/25 shadow-xs",
                    isWaiting && "opacity-60",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      className={cn(
                        "flex items-center gap-1.5 group/parent text-left flex-1 min-w-0",
                        hasDetails ? "cursor-pointer" : "",
                        !hasCategoryText ? "pt-0.5" : "",
                      )}
                      onClick={() => hasDetails && toggleCallExpansion(index)}
                    >
                      <p
                        className={cn(
                          "text-[13px] font-bold leading-snug break-words transition-colors",
                          isRunning ? "text-[#0F172A]" : isCompleted ? "text-[#0F172A]" : isWaiting ? "text-[#64748B]" : "text-[#0F172A]",
                          hasDetails && "group-hover/parent:text-[#2563EB]",
                        )}
                      >
                        {call.message || formatToolName(call.tool_name)}
                      </p>
                      {hasDetails && (
                        <ChevronIcon isExpanded={isCallExpanded} size={14} className="text-[#64748B] shrink-0" />
                      )}
                    </button>

                    {/* Step Status Pill */}
                    {isRunning && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold tracking-wide uppercase bg-[#2EA38D]/15 text-[#1B7764] border border-[#2EA38D]/30 shadow-xs shrink-0 animate-pulse">
                        <Loader2 className="w-2.5 h-2.5 animate-spin" />
                        <span>Running</span>
                      </span>
                    )}
                    {isCompleted && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold tracking-wide uppercase bg-[#DCFCE7] text-[#15803D] border border-[#BBF7D0] shrink-0">
                        <span>✓ Done</span>
                      </span>
                    )}
                    {isWaiting && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium tracking-wide text-[#94A3B8] bg-[#F1F5F9] shrink-0">
                        Queued
                      </span>
                    )}
                  </div>

                  {hasCategoryText && (
                    <p className="text-[12px] text-[#475569] capitalize font-semibold mt-0.5">
                      {getIntegrationName(call) ||
                        call.tool_category
                          .replace(/_/g, " ")
                          .split(" ")
                          .map(
                            (word) =>
                              word.charAt(0).toUpperCase() +
                              word.slice(1).toLowerCase(),
                          )
                          .join(" ")}
                    </p>
                  )}

                  {isCallExpanded && hasDetails && (
                    <div className="mt-2.5 space-y-3 text-[12px] bg-[#F8FAFC] rounded-xl p-3.5 mb-2 w-full border border-[#E2E8F0] shadow-xs">
                      {call.inputs && Object.keys(call.inputs).length > 0 && (
                        <div className="flex flex-col">
                          <span className="text-[10.5px] uppercase tracking-wider text-[#64748B] font-bold mb-1.5 select-none">
                            Input
                          </span>
                          {contentRenderer(call.inputs)}
                        </div>
                      )}
                      {call.output && (
                        <div className="flex flex-col">
                          <span className="text-[10.5px] uppercase tracking-wider text-[#64748B] font-bold mb-1.5 select-none">
                            Output
                          </span>
                          {contentRenderer(call.output)}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default ToolCallsSection;
