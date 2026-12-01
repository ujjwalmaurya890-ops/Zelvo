"use client";

import React, { useState } from "react";
import { Compass, Maximize2, Minus, Plus } from "lucide-react";
import { motion } from "motion/react";
import { useLocale } from "@/components/providers/locale-provider";
import type {
  JaipurZone,
  NearbyMerchant,
  UserLocationState,
} from "@/types/nearly";

interface GtaMinimapProps {
  location: UserLocationState;
  selectedZone: JaipurZone;
  merchants: NearbyMerchant[];
  onExpandFullMap: () => void;
}

/**
 * GTA V-inspired interactive radar minimap plotting real user coordinates
 * and verified database merchant coordinates (no fabricated positions).
 */
export function GtaMinimap({
  location,
  selectedZone,
  merchants,
  onExpandFullMap,
}: GtaMinimapProps) {
  const { t } = useLocale();
  const [zoom, setZoom] = useState<number>(1.15);
  const [selectedMerchant, setSelectedMerchant] =
    useState<NearbyMerchant | null>(null);

  const projectToRadar = (lat: number, lng: number) => {
    const scale = 1400 * zoom;
    const dx = (lng - location.coords.lng) * scale;
    const dy = (location.coords.lat - lat) * scale;
    return {
      x: Math.max(14, Math.min(186, 100 + dx)),
      y: Math.max(14, Math.min(186, 100 + dy)),
    };
  };

  const targetPoint = selectedMerchant
    ? projectToRadar(selectedMerchant.lat, selectedMerchant.lng)
    : projectToRadar(selectedZone.center.lat, selectedZone.center.lng);

  return (
    <motion.aside
      initial={{ opacity: 0, scale: 0.92, y: 20 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      aria-label="Interactive Neighbourhood Minimap"
      className="fixed bottom-20 right-4 z-30 sm:bottom-6 sm:right-6"
    >
      <div className="relative w-[184px] sm:w-[216px] rounded-[24px] bg-[#10131C]/88 backdrop-blur-2xl border border-[#5795FF]/35 shadow-[0_20px_50px_rgba(0,0,0,0.6)] p-2.5 text-[#F5F7FA]">
        <div className="mb-1.5 flex items-center justify-between px-1 text-[10px] font-semibold tracking-wider text-[#64DDB2]">
          <span className="flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-[#64DDB2] animate-pulse" />
            {t.minimapTitle}
          </span>
          <span className="flex items-center gap-0.5 text-[#A99BFF]">
            <Compass className="h-3 w-3" />
            N
          </span>
        </div>

        <div
          onClick={onExpandFullMap}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") onExpandFullMap();
          }}
          aria-label={t.expandMap}
          className="relative aspect-square w-full cursor-pointer overflow-hidden rounded-[18px] bg-[#171D29] border border-white/10"
        >
          <svg
            viewBox="0 0 200 200"
            className="h-full w-full select-none"
            aria-hidden="true"
          >
            <defs>
              <radialGradient id="userCone" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#5795FF" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#5795FF" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="routeGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#64DDB2" />
                <stop offset="100%" stopColor="#5795FF" />
              </linearGradient>
            </defs>

            <circle
              cx="100"
              cy="100"
              r="34"
              fill="none"
              stroke="rgba(255,255,255,0.06)"
              strokeDasharray="3 3"
            />
            <circle
              cx="100"
              cy="100"
              r="68"
              fill="none"
              stroke="rgba(255,255,255,0.07)"
            />
            <line x1="100" y1="0" x2="100" y2="200" stroke="rgba(255,255,255,0.05)" />
            <line x1="0" y1="100" x2="200" y2="100" stroke="rgba(255,255,255,0.05)" />

            <path
              d={`M 100 100 L ${targetPoint.x} ${targetPoint.y}`}
              fill="none"
              stroke="url(#routeGrad)"
              strokeWidth="2"
              strokeLinecap="round"
              strokeDasharray="4 4"
            />

            <path
              d="M 100 100 L 82 54 A 50 50 0 0 1 118 54 Z"
              fill="url(#userCone)"
              transform={`rotate(${location.headingDeg ?? 0} 100 100)`}
            />

            {/* Real Verified Merchant Markers from PostGIS */}
            {merchants.map((m) => {
              const pt = projectToRadar(m.lat, m.lng);
              const dotColor =
                m.category_slug === "restaurants" || m.category_slug === "cafes"
                  ? "#A99BFF"
                  : m.category_slug === "grocery" ||
                      m.category_slug === "vegetables_fruits" ||
                      m.category_slug === "home_essentials"
                    ? "#64DDB2"
                    : m.category_slug === "handicrafts"
                      ? "#FBBF24"
                      : "#5795FF";
              const isSelected = selectedMerchant?.merchant_id === m.merchant_id;
              return (
                <g
                  key={m.merchant_id}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedMerchant(m);
                  }}
                  className="cursor-pointer"
                >
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isSelected ? "4.5" : "3.2"}
                    fill={dotColor}
                    stroke="#10131C"
                    strokeWidth="1.2"
                  />
                </g>
              );
            })}

            <circle cx="100" cy="100" r="10" fill="rgba(87, 149, 255, 0.25)" />
            <circle
              cx="100"
              cy="100"
              r="5"
              fill="#5795FF"
              stroke="#F5F7FA"
              strokeWidth="1.6"
            />
          </svg>

          <div className="pointer-events-none absolute bottom-1.5 left-1.5 right-1.5 flex items-center justify-between rounded-lg bg-[#10131C]/85 px-2 py-1 text-[10px] backdrop-blur-md">
            <span className="truncate font-medium text-[#F5F7FA]">
              {selectedMerchant ? selectedMerchant.business_name : location.label}
            </span>
            <span className="font-mono-tabular text-[#64DDB2] shrink-0">
              {merchants.length} nearby
            </span>
          </div>
        </div>

        <div className="mt-2 flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.2).toFixed(2)))}
              aria-label="Zoom out minimap"
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/8 hover:bg-white/15 transition-colors"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.4, +(z + 0.2).toFixed(2)))}
              aria-label="Zoom in minimap"
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/8 hover:bg-white/15 transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={onExpandFullMap}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#5795FF]/20 border border-[#5795FF]/40 px-2.5 py-1.5 text-[11px] font-medium text-[#5795FF] hover:bg-[#5795FF] hover:text-white transition-colors"
          >
            <Maximize2 className="h-3 w-3" />
            <span className="truncate">Expand</span>
          </button>
        </div>
      </div>
    </motion.aside>
  );
}
