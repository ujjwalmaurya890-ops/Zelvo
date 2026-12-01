"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Bike, MapPin, Navigation, Shield } from "lucide-react";
import { GlassPanel } from "@/components/ui/liquid-glass";

export default function DeliveryPartnerDashboard() {
  const [isOnline, setIsOnline] = useState(false);
  const [locationConsent, setLocationConsent] = useState(false);
  const [pingStatus, setPingStatus] = useState<string | null>(null);

  const sendLocationPing = async () => {
    if (!locationConsent || !isOnline) {
      setPingStatus("Enable duty mode and location consent first.");
      return;
    }

    if (!("geolocation" in navigator)) {
      setPingStatus("Browser geolocation unavailable.");
      return;
    }

    navigator.geolocation.getCurrentPosition(async (pos) => {
      const res = await fetch("/api/delivery/location", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          headingDeg: pos.coords.heading ?? 0,
        }),
      });
      setPingStatus(
        res.ok
          ? "Live location synced to Supabase."
          : "Sign in as a verified delivery partner to sync coordinates."
      );
    });
  };

  return (
    <div className="min-h-screen px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-4xl space-y-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to ZELVO
        </Link>

        <GlassPanel radius="xl" className="p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#64DDB2]/15 text-[#64DDB2]">
                <Bike className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-xl font-bold">Delivery Partner Portal</h1>
                <p className="text-xs text-[var(--text-secondary)]">
                  Jaipur Hyperlocal Fleet • 7-day location retention policy
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsOnline((v) => !v)}
              className={`rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
                isOnline
                  ? "bg-[#64DDB2] text-[#10131C]"
                  : "border border-[var(--border-subtle)] text-[var(--text-secondary)]"
              }`}
            >
              {isOnline ? "On Duty (Online)" : "Off Duty (Offline)"}
            </button>
          </div>

          <label className="flex items-start gap-3 rounded-2xl border border-[var(--border-subtle)] p-4 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={locationConsent}
              onChange={(e) => setLocationConsent(e.target.checked)}
              className="mt-0.5"
            />
            <span className="text-[var(--text-secondary)] leading-relaxed">
              <strong className="text-[var(--text-primary)] inline-flex items-center gap-1">
                <Shield className="h-3.5 w-3.5 text-[#5795FF]" />
                On-Duty Location Sharing Consent:
              </strong>{" "}
              I consent to share my live GPS coordinates while on duty for customer order tracking. Records expire automatically after 7 days.
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={sendLocationPing}
              className="inline-flex items-center gap-2 rounded-xl bg-[#5795FF] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#4785EE] transition-colors"
            >
              <Navigation className="h-4 w-4" />
              Sync Live GPS Ping
            </button>
            {pingStatus && (
              <span className="text-xs text-[#64DDB2]">{pingStatus}</span>
            )}
          </div>

          <div className="rounded-2xl border border-[var(--border-subtle)] p-6 text-center space-y-2">
            <MapPin className="mx-auto h-7 w-7 text-[#A99BFF]" />
            <p className="text-sm font-medium">No Active Deliveries Assigned</p>
            <p className="text-xs text-[var(--text-secondary)]">
              Assigned Jaipur pickups, landmark notes, and OTP verification cards appear here via Supabase Realtime.
            </p>
          </div>
        </GlassPanel>
      </div>
    </div>
  );
}
