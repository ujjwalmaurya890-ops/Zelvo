"use client";

import React from "react";
import { CheckCircle2, Circle } from "lucide-react";
import { motion } from "motion/react";
import type { OrderStatus } from "@/lib/orders/state-machine";

const STAGES: Array<{ key: OrderStatus; label: string }> = [
  { key: "pending", label: "Pending" },
  { key: "confirmed", label: "Confirmed" },
  { key: "preparing", label: "Preparing" },
  { key: "ready_for_pickup", label: "Ready for Pickup" },
  { key: "picked_up", label: "Picked Up" },
  { key: "out_for_delivery", label: "Out for Delivery" },
  { key: "delivered", label: "Delivered" },
];

export function OrderTimeline({ status }: { status: OrderStatus }) {
  const activeIdx = STAGES.findIndex((s) => s.key === status);

  if (activeIdx === -1) {
    return (
      <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-300 capitalize">
        Status: {status.replace(/_/g, " ")}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-7 gap-2 pt-2">
      {STAGES.map((stage, idx) => {
        const done = idx <= activeIdx;
        return (
          <motion.div
            key={stage.key}
            initial={{ opacity: 0.6 }}
            animate={{ opacity: 1 }}
            className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-[11px] font-medium ${
              done
                ? "border-[#64DDB2]/50 bg-[#64DDB2]/10 text-[#64DDB2]"
                : "border-[var(--border-subtle)] text-[var(--text-secondary)]"
            }`}
          >
            {done ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <Circle className="h-3.5 w-3.5 shrink-0 opacity-50" />
            )}
            <span className="truncate">{stage.label}</span>
          </motion.div>
        );
      })}
    </div>
  );
}
