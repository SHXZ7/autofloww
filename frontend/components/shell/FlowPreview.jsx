/** A workflow's steps drawn as a row of connected tiles. */

import { nodeType } from "../../lib/nodeTypes"

const SHOWN = 6

export default function FlowPreview({ nodes = [] }) {
  const shown = nodes.length > SHOWN ? nodes.slice(0, SHOWN - 1) : nodes
  const hidden = nodes.length - shown.length

  return (
    <div
      role="img"
      aria-label={nodes.length ? `Steps: ${nodes.map((n) => n.data?.label || nodeType(n.type).label).join(", ")}` : "No steps yet"}
      className="flex h-24 items-center justify-center overflow-hidden border-b border-[#EFE8DF] bg-[#FCFAF7] px-4"
      style={{ backgroundImage: "radial-gradient(#E3D8CA 1px, transparent 1px)", backgroundSize: "16px 16px" }}
    >
      {nodes.length === 0 && <span className="text-xs font-medium text-[#8A7C72]">No steps yet</span>}
      {shown.map((node, i) => {
        const { icon: Icon, colour, label } = nodeType(node.type)
        return (
          <span key={node.id || i} className="contents">
            {i > 0 && <span className="h-0.5 min-w-1.5 max-w-7 flex-1 bg-[#D9CCBD]" />}
            <span
              title={node.data?.label || label}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E5DCD0] bg-white shadow-sm transition-transform group-hover:-translate-y-0.5"
              style={{ color: colour, transitionDelay: `${i * 35}ms` }}
            >
              <Icon className="h-[18px] w-[18px]" />
            </span>
          </span>
        )
      })}
      {hidden > 0 && (
        <>
          <span className="h-0.5 min-w-1.5 max-w-7 flex-1 bg-[#D9CCBD]" />
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E5DCD0] bg-white text-xs font-bold text-[#736357] shadow-sm">
            +{hidden}
          </span>
        </>
      )}
    </div>
  )
}
