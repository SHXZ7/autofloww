"use client";

/**
 * The list view of a workflow: the AI's draft before it is added, or the steps on the canvas
 * with what happened to each one in the last run. It shows only real results, never made-up progress.
 */

import React, { useMemo } from "react";
import { Bot, ArrowUpRight, Workflow, CircleCheck, ClipboardList } from "lucide-react";
import { XMarkIcon, ArrowPathIcon, Squares2X2Icon } from "@heroicons/react/24/outline";
import { useFlowStore } from "../stores/flowStore";
import { nodeType, stepSummary } from "../lib/nodeTypes";
import { orderedSteps, stepName } from "../lib/draft";
import { resultState } from "./editor/runResult";
import StepForm from "./editor/stepForms";

interface AgentStreamViewProps {
  ready?: boolean;
  setup?: React.ReactNode;
  running?: boolean;
  onExample?: (text: string) => void;
  nodes?: any[];
  edges?: any[];
  pendingWorkflow?: any;
  isGenerating?: boolean;
  isMobile?: boolean;
  onSwitchToCanvas?: () => void;
  onRemovePendingStep?: (stepId: string) => void;
}

export const BACKDROP = {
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
  ready = false,
  setup,
  running,
  onExample,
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
  const [formEditorId, setFormEditorId] = React.useState<string | null>(null);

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
  const formStep = !isDraft ? nodes.find((step: any) => step.type === "webhook" && step.id === formEditorId) : null;

  // Leave room for the chat bar docked over the bottom of this view
  const bottomRoom = isDraft ? (isMobile ? 420 : 340) : steps.length ? 0 : isMobile ? 300 : 220;

  if (!steps.length && !isGenerating) {
    return (
      <div className="h-full overflow-y-auto px-5 pt-20" style={bottomRoom ? { ...BACKDROP, paddingBottom: bottomRoom } : undefined}>
        <section className="mx-auto max-w-lg text-center sm:mt-[6vh]">
          <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-[#30241e] text-[#ff926d]"><Bot size={26} /></div>
          <h2 className="text-2xl font-bold tracking-tight text-[#241812] sm:text-3xl">What should I automate?</h2>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-[#726359]">I’ll set up the steps and ask for any missing details. You decide when to run.</p>
          <div className="mt-6 grid gap-2">
            {[
              ["Save an image to Drive", "Create a square product image with Cloudflare Workers AI (FLUX) and upload it to Google Drive. Ask me what to draw."],
              ["Track invoices in Sheets", "When a new invoice arrives in Gmail, extract the vendor, amount and due date with AI and append a row to Google Sheets."],
              ["Test an API request", "Make a GET request to a URL I will provide, then wait two seconds."],
            ].map(([title, text]) => <button key={title} type="button" onClick={() => onExample?.(text)}
              className="flex items-center justify-between rounded-xl border border-[#e5dcd0] bg-white px-4 py-3 text-left text-sm font-medium text-[#30241e] hover:border-[#eb5e3d]">
              {title}<ArrowUpRight size={16} color="#be4829" />
            </button>)}
          </div>
        </section>
      </div>
    );
  }

  let title: string;
  let subtitle: string;
  if (running) {
    title = "Running your workflow";
    subtitle = "Waiting for the workflow result…";
  } else if (!steps.length) {
    title = "Setting up your workflow";
    subtitle = "This usually takes a few seconds.";
  } else if (isDraft) {
    title = `Draft: ${plural(steps.length, "step")}`;
    subtitle = "Nothing has run yet. Check each step, then add the draft to the canvas.";
  } else if (lastRun) {
    title = "Workflow review";
    const label = lastRun.source === "gmail" ? "Last Gmail-triggered run" : "Last run";
    subtitle = failed
      ? `${label} at ${timeOf(lastRun.at)}. ${plural(failed, "step")} failed, ${finished} done.`
      : `${label} at ${timeOf(lastRun.at)}. ${finished} of ${steps.length} steps done.`;
  } else {
    title = "Workflow review";
    subtitle = workflowStatus === "active" ? "Live. It runs on its own when its trigger fires." : "";
  }

  return (
    <div
      className={`relative w-full h-full overflow-y-auto px-3 sm:px-4 ${isMobile ? "pt-14" : "pt-3"}`}
      style={bottomRoom ? { ...BACKDROP, paddingBottom: bottomRoom } : undefined}
    >
      <section
        className="relative mx-auto w-full max-w-[640px] rounded-[18px] bg-white border border-[#E5DCD0] shadow-[0_1px_2px_rgba(36,24,18,0.04),0_12px_32px_rgba(56,34,21,0.10)]"
        aria-busy={isGenerating}
      >
        {/* Header */}
        <header className="flex items-center gap-2 rounded-t-[17px] bg-gradient-to-r from-[#281D19] to-[#463027] px-3 py-2.5 sm:gap-3 sm:px-4">
          <span className="hidden size-8 shrink-0 items-center justify-center rounded-[10px] bg-[#F46B46] text-white sm:flex">
            <Workflow size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h2 className="text-[15px] font-semibold tracking-tight text-white leading-snug">{title}</h2>
              {!!steps.length && !isDraft && (
                <span className="shrink-0 rounded-md bg-white/10 px-1.5 py-0.5 text-[11px] font-medium text-[#FFE3D5]">
                  {plural(steps.length, "step")}
                </span>
              )}
              {isDraft && (
                <span className="shrink-0 rounded-full bg-[#FBEDE7] px-2 py-0.5 text-[11px] font-semibold text-[#B5432A]">
                  Not added yet
                </span>
              )}
            </div>
            {subtitle && <p className="mt-1 text-[13px] leading-snug text-[#F2DFD4]">{subtitle}</p>}
            {showGmailCheck && (gmailCheck || lastRun?.subject) && (
              <div className="mt-2 space-y-1 text-[12.5px] leading-relaxed text-[#F2DFD4]" aria-live="polite">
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
            <span className="shrink-0 inline-flex items-center gap-1.5 text-[12px] font-medium text-[#F2DFD4]">
              <ArrowPathIcon className="w-3.5 h-3.5 animate-spin" />
              Updating
            </span>
          )}
          {ready && !lastRun && workflowStatus !== "active" && (
            <span role="status" title="Select Run above to start" className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#78E7AE]/15 px-2 py-1 text-xs font-semibold text-[#9AF3C1]">
              <CircleCheck size={14} />Ready<span className="sr-only"> to run</span>
            </span>
          )}
          {!isDraft && !isGenerating && steps.length > 0 && (
            <div className="flex shrink-0 items-center gap-1.5">
              {steps.some((step: any) => step.type === "webhook") && (
                <button type="button" aria-label="Edit customer form" title="Edit customer form"
                  onClick={() => setFormEditorId(steps.find((step: any) => step.type === "webhook")?.id || null)}
                  className="inline-flex shrink-0 items-center gap-1.5 h-8 px-2.5 rounded-lg border border-white/20 bg-white/10 text-xs font-medium text-white hover:bg-white/20 transition cursor-pointer">
                  <ClipboardList className="w-4 h-4 text-[#FFAD90]" />
                  <span className="hidden sm:inline">Edit form</span>
                </button>
              )}
              {onSwitchToCanvas && <button type="button" aria-label="Edit in Controller" title="Edit in Controller"
                onClick={onSwitchToCanvas}
                className="inline-flex shrink-0 items-center gap-1.5 h-8 px-2.5 rounded-lg border border-white/20 bg-white/10 text-xs font-medium text-white hover:bg-white/20 transition cursor-pointer">
                <Squares2X2Icon className="w-4 h-4 text-[#FFAD90]" />
                <span className="hidden sm:inline">Edit in Controller</span>
              </button>}
            </div>
          )}
        </header>

        {workflowStatus !== "active" && setup}
        {/* Steps */}
        <ol className="px-2 sm:px-3 py-1 divide-y divide-[#F0EAE4]">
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

            return (
              <li key={step.id || index} className="group relative flex gap-2.5 px-2 py-1.5 hover:bg-[#FCFAF8]">
                <span aria-hidden className="hidden w-5 shrink-0 self-center font-mono text-[11px] font-medium text-[#89786B] sm:block">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span
                  className="relative shrink-0 w-8 h-8 rounded-[10px] flex items-center justify-center"
                  style={{ background: `${kind.colour}17`, color: kind.colour, border: `1px solid ${kind.colour}20` }}
                >
                  <Icon className="w-[18px] h-[18px]" strokeWidth={1.8} />
                </span>

                <div className="min-w-0 flex-1 leading-4">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[13px] leading-[18px] font-semibold text-[#241812]">{name}</span>

                  </div>
                  {summary && <p title={summary} className="truncate text-xs leading-4 text-[#75665B]">{summary}</p>}
                  {delivered && <p className="mt-1 text-[12.5px] font-medium text-[#1F7A4D]">{delivered}</p>}
                  {result?.state === "error" && (
                    <p className="mt-1.5 rounded-lg bg-[#FDECEA] px-2.5 py-1.5 text-[12px] leading-snug text-[#B42318] line-clamp-3 break-words">
                      {result.text.replace(/^error:?\s*/i, "")}
                    </p>
                  )}
                  {step.type === "image_generation" && (step.data?.provider || "stability") === "stability" &&
                    result?.state === "error" && /Stability AI.*(429|insufficient credits)/i.test(result.text) &&
                    !running && !isGenerating && workflowStatus !== "active" && (
                    <div className="flex flex-wrap gap-2">
                    {["Cloudflare", "Gemini"].map(provider => (
                    <button key={provider} type="button" className="mt-2 rounded-lg border border-[#e5dcd0] px-3 py-2 text-xs font-semibold text-[#92391f]"
                      onClick={() => {
                        const store = useFlowStore.getState()
                        store.updateNodeData(step.id, provider === "Cloudflare" ? { provider: "cloudflare", size: "1024x1024" } : { provider: "gemini" })
                        store.setLastRun(null)
                      }}>
                      Switch to {provider} for the next run
                    </button>
                    ))}
                    </div>
                  )}
                </div>

                {name !== kind.label && !result && (
                  <span className="hidden shrink-0 items-center gap-1.5 self-center rounded-full px-2.5 py-1 text-[11px] font-semibold sm:flex"
                    style={{ backgroundColor: `${kind.colour}10`, color: `color-mix(in srgb, ${kind.colour} 72%, black)` }}>
                    <span className="size-1.5 rounded-full" style={{ backgroundColor: kind.colour }} />
                    {kind.label}
                  </span>
                )}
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

      </section>
      {formStep && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#24181266] p-3 sm:items-center sm:p-6" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setFormEditorId(null) }}>
          <section role="dialog" aria-label="Edit customer form" aria-modal="true" className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#E5DCD0] bg-[#FFFDF9] p-4 shadow-2xl sm:p-6">
            <header className="mb-4 flex items-start gap-3">
              <div className="flex-1">
                <h2 className="text-lg font-semibold text-[#241812]">Edit customer form</h2>
                <p className="mt-1 text-sm leading-5 text-[#75665B]">Configure the fields people see when they open this workflow’s form.</p>
              </div>
              <button type="button" aria-label="Close form editor" onClick={() => setFormEditorId(null)} className="rounded-lg p-2 text-[#75665B] hover:bg-[#F1EBE3]"><XMarkIcon className="h-5 w-5" /></button>
            </header>
            <StepForm step={formStep} set={(changes: any) => useFlowStore.getState().updateNodeData(formStep.id, changes)} />
            <div className="mt-5 flex justify-end border-t border-[#EFE7DC] pt-4">
              <button type="button" onClick={() => setFormEditorId(null)} className="rounded-lg bg-[#30241E] px-4 py-2 text-sm font-semibold text-white">Done</button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

export default AgentStreamView;
