"use client";

import React, { useState } from "react";

interface ZoneRow {
  id: string;
  name: string;
  city: string;
  is_serviceable: boolean;
}

interface PendingMerchantRow {
  id: string;
  business_name: string;
  status: string;
}

export function AdminConsoleClient({
  initialZones,
  initialMerchants,
}: {
  initialZones: ZoneRow[];
  initialMerchants: PendingMerchantRow[];
}) {
  const [zones, setZones] = useState(initialZones);
  const [merchants, setMerchants] = useState(initialMerchants);

  const toggleZone = async (zone: ZoneRow) => {
    const res = await fetch("/api/admin/zones", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        zoneId: zone.id,
        isServiceable: !zone.is_serviceable,
      }),
    });
    if (res.ok) {
      setZones((prev) =>
        prev.map((z) =>
          z.id === zone.id ? { ...z, is_serviceable: !z.is_serviceable } : z
        )
      );
    }
  };

  const verifyMerchant = async (id: string, status: "verified" | "rejected") => {
    const res = await fetch(`/api/admin/merchants/${id}/verify`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      setMerchants((prev) => prev.filter((m) => m.id !== id));
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-4 border-t border-[var(--border-subtle)] text-xs">
      <div className="space-y-3">
        <h2 className="text-sm font-semibold">Serviceability Zones</h2>
        {zones.map((z) => (
          <div
            key={z.id}
            className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] p-3"
          >
            <span>
              <strong>{z.name}</strong> ({z.city})
            </span>
            <button
              type="button"
              onClick={() => toggleZone(z)}
              className={`rounded-full px-3 py-1 font-semibold ${
                z.is_serviceable
                  ? "bg-[#64DDB2]/20 text-[#64DDB2]"
                  : "bg-red-500/15 text-red-400"
              }`}
            >
              {z.is_serviceable ? "Enabled" : "Disabled"}
            </button>
          </div>
        ))}
      </div>

      <div className="space-y-3">
        <h2 className="text-sm font-semibold">Pending Merchant Verification</h2>
        {merchants.length === 0 ? (
          <p className="text-[var(--text-secondary)]">No pending merchants.</p>
        ) : (
          merchants.map((m) => (
            <div
              key={m.id}
              className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] p-3"
            >
              <span className="font-semibold">{m.business_name}</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => verifyMerchant(m.id, "verified")}
                  className="rounded-lg bg-[#64DDB2] px-2.5 py-1 font-semibold text-[#10131C]"
                >
                  Approve
                </button>
                <button
                  type="button"
                  onClick={() => verifyMerchant(m.id, "rejected")}
                  className="rounded-lg bg-red-500/20 px-2.5 py-1 font-semibold text-red-400"
                >
                  Reject
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
