"use client";

/**
 * The list view of a workflow: the AI's draft before it is added, or the steps on the canvas
 * with what happened to each one in the last run. It shows only real results, never made-up progress.
 */

import React, { useMemo } from "react";
import { XMarkIcon, ArrowPathIcon, Squares2X2Icon } from "@heroicons/react/24/outline";
import { useFlowStore } from "../stores/flowStore";
import { nodeType, stepSummary } from "../lib/nodeTypes";
import { orderedSteps, stepName } from "../lib/draft";
import { resultState } from "./editor/runResult";

interface AgentStreamViewProps {
  nodes?: any[];
  edges?: any[];
  pendingWorkflow?: any;
  isGenerating?: boolean;
  isMobile?: boolean;
  onSwitchToCanvas?: () => void;
  onRemovePendingStep?: (stepId: string) => void;
}

const BACKDROP = {
  backgroundColor: "#F6F1EA",
  backgroundImage: "radial-gradient(#E5DCD0 1.5px, transparent 1.5px)",
  backgroundSize: "24px 24px",
};

const RESULT_STYLE: Record<string, { color: string; background: string }> = {
  done: { color: "#1F7A4D", background: "#E8F3EC" },
  error: { color: "#B42318", background: "#FDECEA" },
  skipped: { color: "#7A6A5E", background: "#F1EBE3" },
};

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function timeOf(at: number) {
  const date = new Date(at);
  const time = date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  return date.toDateString() === new Date().toDateString()
    ? time
    : `${date.toLocaleDateString([], { month: "short", day: "numeric" })}, ${time}`;
}

const GMAIL_CHECK_STATUS: Record<string, string> = {
  no_new: "No new matching email",
  found: "Found a matching email",
  disconnected: "Connect Google in Settings",
  error: "Couldn’t check Gmail",
};

function deliverySummary(type: string, text: string) {
  if (type === "google_sheets") {
    const appended = text.match(/\bAppended (\d+) row/i);
    if (appended) return `${plural(Number(appended[1]), "row")} added to Google Sheets`;
    if (/\bNo new rows\b/i.test(text)) return "No new rows to add";
  }
  if (type === "discord" && /message sent/i.test(text)) return "Message sent to Discord";
  return "";
}

export function AgentStreamView({
  nodes = [],
  edges = [],
  pendingWorkflow,
  isGenerating = false,
  isMobile = false,
  onSwitchToCanvas,
  onRemovePendingStep,
}: AgentStreamViewProps) {
  const workflowStatus = useFlowStore((s: any) => s.workflowStatus);
  const lastRun = useFlowStore((s: any) => s.lastRun);
  const gmailCheck = useFlowStore((s: any) => s.gmailCheck);

  const isDraft = Boolean(pendingWorkflow?.nodes?.length);
  const steps = useMemo(
    () => (isDraft ? orderedSteps(pendingWorkflow.nodes, pendingWorkflow.edges) : orderedSteps(nodes, edges)),
    [isDraft, pendingWorkflow, nodes, edges]
  );

  // Results belong to the canvas steps; a draft has not run
  const results = !isDraft && lastRun ? lastRun.results || {} : {};
  const states = steps.map((step: any) => resultState(results[step.id]));
  const failed = states.filter((s: any) => s?.state === "error").length;
  const finished = states.filter((s: any) => s?.state === "done").length;
  const showGmailCheck = !isDraft && steps.some((step: any) => step.type === "gmail_trigger");

  // Leave room for the chat bar docked over the bottom of this view
  const bottomRoom = isDraft ? (isMobile ? 420 : 340) : isMobile ? 300 : 220;

  if (!steps.length && !isGenerating) {
    return <div className="relative w-full h-full select-none" style={BACKDROP} />;
  }

  let title: string;
  let subtitle: string;
  if (!steps.length) {
    title = "Drafting your workflow";
    subtitle = "This usually takes a few seconds.";
  } else if (isDraft) {
    title = `Draft: ${plural(steps.length, "step")}`;
    subtitle = "Nothing has run yet. Check each step, then add the draft to the canvas.";
  } else if (lastRun) {
    title = `Your workflow: ${plural(steps.length, "step")}`;
    const label = lastRun.source === "gmail" ? "Last Gmail-triggered run" : "Last run";
    subtitle = failed
      ? `${label} at ${timeOf(lastRun.at)}. ${plural(failed, "step")} failed, ${finished} done.`
      : `${label} at ${timeOf(lastRun.at)}. ${finished} of ${steps.length} steps done.`;
  } else {
    title = `Your workflow: ${plural(steps.length, "step")}`;
    subtitle = workflowStatus === "active" ? "Live. It runs on its own when its trigger fires." : "Not run yet. Press Run to try it.";
  }

  return (
    <div
      className="relative w-full h-full overflow-y-auto px-3 sm:px-4 pt-14 sm:pt-16 select-none no-scrollbar"
      style={{ ...BACKDROP, paddingBottom: bottomRoom }}
    >
      <section
        className="relative mx-auto w-full max-w-xl rounded-2xl bg-white border border-[#E5DCD0] shadow-[0_1px_2px_rgba(36,24,18,0.04),0_8px_24px_rgba(36,24,18,0.06)]"
        aria-busy={isGenerating}
      >
        {/* Header */}
        <header className="flex items-start justify-between gap-3 px-5 sm:px-6 pt-5 pb-4 border-b border-[#EFE7DC]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-[15px] font-semibold text-[#241812] leading-snug">{title}</h2>
              {isDraft && (
                <span className="shrink-0 rounded-full bg-[#FBEDE7] px-2 py-0.5 text-[11px] font-semibold text-[#B5432A]">
                  Not added yet
                </span>
              )}
            </div>
            <p className="mt-1 text-[13px] leading-relaxed text-[#7A6A5E]">{subtitle}</p>
            {showGmailCheck && (gmailCheck || lastRun?.subject) && (
              <div className="mt-2 space-y-1 text-[12.5px] leading-relaxed text-[#69564B]" aria-live="polite">
                {lastRun?.subject && <p><span className="font-semibold">Email in last run</span> · {lastRun.subject}</p>}
                {gmailCheck && (
                  <p>
                    <span className="font-semibold">Gmail checked at {timeOf(gmailCheck.at)}</span>
                    {" · "}{GMAIL_CHECK_STATUS[gmailCheck.status]}
                    {gmailCheck.status === "found" && gmailCheck.subject !== lastRun?.subject ? ` · ${gmailCheck.subject}` : ""}
                  </p>
                )}
              </div>
            )}
          </div>
          {isGenerating && steps.length > 0 && (
            <span className="shrink-0 inline-flex items-center gap-1.5 text-[12px] font-medium text-[#7A6A5E]">
              <ArrowPathIcon className="w-3.5 h-3.5 animate-spin" />
              Updating
            </span>
          )}
        </header>

        {/* Steps */}
        <ol className="px-3 sm:px-4 py-3">
          {!steps.length &&
            [0, 1, 2].map((i) => (
              <li key={i} className="flex items-center gap-3 px-2 py-3">
                <span className="w-9 h-9 rounded-xl bg-[#F1EBE3] animate-pulse" />
                <span className="flex-1 space-y-2">
                  <span className="block h-3 w-2/5 rounded bg-[#F1EBE3] animate-pulse" />
                  <span className="block h-2.5 w-3/5 rounded bg-[#F6F1EA] animate-pulse" />
                </span>
              </li>
            ))}

          {steps.map((step: any, index: number) => {
            const kind = nodeType(step.type);
            const Icon = kind.icon;
            const name = stepName(step);
            const summary = stepSummary(step.type, step.data || {});
            const result = states[index];
            const delivered = result?.state === "done" ? deliverySummary(step.type, result.text) : "";
            const last = index === steps.length - 1;
            return (
              <li key={step.id || index} className="group relative flex gap-3 px-2 py-2.5 rounded-xl hover:bg-[#FBF8F4]">
                {/* The line joining one step to the next */}
                {!last && <span className="absolute left-[25px] top-[50px] bottom-[-6px] w-px bg-[#E5DCD0]" aria-hidden />}
                <span
                  className="relative shrink-0 w-9 h-9 rounded-xl flex items-center justify-center"
                  style={{ background: `${kind.colour}14`, color: kind.colour }}
                >
                  <Icon className="w-[18px] h-[18px]" strokeWidth={1.8} />
                </span>

                <div className="min-w-0 flex-1 pt-0.5">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[14px] font-semibold text-[#241812]">{name}</span>
                    {name !== kind.label && <span className="shrink-0 text-[12px] text-[#A4968A]">{kind.label}</span>}
                  </div>
                  {summary && <p className="truncate text-[12.5px] text-[#7A6A5E] mt-0.5">{summary}</p>}
                  {delivered && <p className="mt-1 text-[12.5px] font-medium text-[#1F7A4D]">{delivered}</p>}
                  {result?.state === "error" && (
                    <p className="mt-1.5 rounded-lg bg-[#FDECEA] px-2.5 py-1.5 text-[12px] leading-snug text-[#B42318] line-clamp-3 break-words">
                      {result.text.replace(/^error:?\s*/i, "")}
                    </p>
                  )}
                </div>

                {result && (
                  <span
                    className="self-start mt-1 shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                    style={RESULT_STYLE[result.state]}
                  >
                    {result.label}
                  </span>
                )}

                {isDraft && onRemovePendingStep && (
                  <button
                    type="button"
                    onClick={() => onRemovePendingStep(step.id)}
                    title={`Remove ${name} from the draft`}
                    aria-label={`Remove ${name} from the draft`}
                    className="self-start mt-0.5 shrink-0 w-8 h-8 rounded-lg flex items-center justify-center text-[#A4968A] hover:text-[#B42318] hover:bg-[#FDECEA] sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 transition cursor-pointer"
                  >
                    <XMarkIcon className="w-4 h-4" />
                  </button>
                )}
              </li>
            );
          })}
        </ol>

        {!isDraft && steps.length > 0 && onSwitchToCanvas && (
          <footer className="flex justify-end px-5 sm:px-6 py-3 border-t border-[#EFE7DC]">
            <button
              type="button"
              onClick={onSwitchToCanvas}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-[#E5DCD0] text-[13px] font-medium text-[#241812] hover:bg-[#F6F1EA] transition cursor-pointer"
            >
              <Squares2X2Icon className="w-4 h-4" />
              Edit on canvas
            </button>
          </footer>
        )}
      </section>
    </div>
  );
}

export default AgentStreamView;
