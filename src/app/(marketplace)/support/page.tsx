"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowLeft, LifeBuoy, Send } from "lucide-react";
import { GlassPanel } from "@/components/ui/liquid-glass";

export default function SupportPage() {
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<string | null>(null);

  const submitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(null);
    const res = await fetch("/api/support", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subject, description }),
    });
    if (res.ok) {
      setSubject("");
      setDescription("");
      setStatus("Support ticket submitted. Our Jaipur grievance desk will respond shortly.");
    } else {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setStatus(data.error || "Sign in to submit a support ticket.");
    }
  };

  return (
    <div className="min-h-screen px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-2xl space-y-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to ZELVO
        </Link>

        <GlassPanel radius="xl" className="p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-3">
            <LifeBuoy className="h-6 w-6 text-[#5795FF]" />
            <div>
              <h1 className="text-xl font-bold">Customer Support & Grievance Desk</h1>
              <p className="text-xs text-[var(--text-secondary)]">
                Consumer Protection (E-Commerce) Rules compliant ticket tracking
              </p>
            </div>
          </div>

          {status && (
            <div className="rounded-xl border border-[#64DDB2]/40 bg-[#64DDB2]/10 p-3 text-xs text-[#64DDB2]">
              {status}
            </div>
          )}

          <form onSubmit={submitTicket} className="space-y-4">
            <input
              type="text"
              required
              minLength={4}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Subject (e.g., Missing item or refund status)"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)]/50 px-3.5 py-2.5 text-sm focus:outline-none"
            />
            <textarea
              required
              minLength={10}
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe your issue or include your NRL order number..."
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)]/50 px-3.5 py-2.5 text-sm focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-xl bg-[#5795FF] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#4785EE]"
            >
              <Send className="h-3.5 w-3.5" />
              Submit Ticket
            </button>
          </form>
        </GlassPanel>
      </div>
    </div>
  );
}
