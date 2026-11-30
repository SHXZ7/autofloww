import React from "react";
import { ChevronDown, Wrench } from "lucide-react";

export const ArrowDown01Icon = ChevronDown;
export const ToolsIcon = Wrench;

export interface HugeiconsIconProps {
  icon: React.ComponentType<{ className?: string; size?: number | string; style?: React.CSSProperties }>;
  size?: number | string;
  className?: string;
  style?: React.CSSProperties;
}

export function HugeiconsIcon({ icon: Icon, size = 18, className, style }: HugeiconsIconProps) {
  if (!Icon) return null;
  return <Icon size={size} className={className} style={style} />;
}
