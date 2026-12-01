"use client";

import React from "react";
import { cn } from "@/lib/utils";

interface GlassPanelProps extends React.HTMLAttributes<HTMLDivElement> {
  radius?: "md" | "lg" | "xl";
}

export function GlassPanel({
  children,
  className,
  radius = "lg",
  ...props
}: GlassPanelProps) {
  const radiusClass =
    radius === "xl"
      ? "rounded-[24px]"
      : radius === "lg"
        ? "rounded-[20px]"
        : "rounded-[16px]";

  return (
    <div className={cn("glass-panel", radiusClass, className)} {...props}>
      {children}
    </div>
  );
}

export function GlassBadge({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "glass-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium",
        className
      )}
    >
      {children}
    </span>
  );
}
