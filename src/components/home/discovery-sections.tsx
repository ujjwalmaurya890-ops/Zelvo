"use client";

import React from "react";
import Link from "next/link";
import {
  Apple,
  BookOpen,
  Clock,
  Coffee,
  Cpu,
  Home,
  MapPin,
  Palette,
  Pill,
  Scissors,
  ShieldCheck,
  Shirt,
  ShoppingBasket,
  Star,
  Store,
  Utensils,
  Wrench,
} from "lucide-react";
import { motion } from "motion/react";
import { useLocale } from "@/components/providers/locale-provider";
import { GlassPanel } from "@/components/ui/liquid-glass";
import {
  CATEGORY_LABELS,
  JAIPUR_LAUNCH_ZONES,
} from "@/lib/i18n/jaipur-locales";
import { formatDistanceKm, formatINR } from "@/lib/utils";
import type { CategoryId, JaipurZone, NearbyMerchant } from "@/types/nearly";

const CATEGORY_ICONS: Record<CategoryId, React.ElementType> = {
  all: Store,
  restaurants: Utensils,
  cafes: Coffee,
  grocery: ShoppingBasket,
  vegetables_fruits: Apple,
  electronics: Cpu,
  fashion: Shirt,
  pharmacy: Pill,
  beauty_salons: Scissors,
  home_services: Wrench,
  stationery: BookOpen,
  home_essentials: Home,
  handicrafts: Palette,
};

function getCategoryAccent(slug: string): string {
  if (slug === "restaurants" || slug === "cafes") {
    return "text-[var(--accent-tertiary)] bg-[var(--accent-tertiary)]/12";
  }
  if (
    slug === "grocery" ||
    slug === "vegetables_fruits" ||
    slug === "home_essentials"
  ) {
    return "text-[var(--accent-secondary)] bg-[var(--accent-secondary)]/12";
  }
  if (slug === "handicrafts") {
    return "text-[var(--accent-amber)] bg-[var(--accent-amber)]/12";
  }
  return "text-[var(--accent-primary)] bg-[var(--accent-primary)]/12";
}

interface DiscoverySectionsProps {
  selectedCategory: CategoryId;
  onSelectCategory: (cat: CategoryId) => void;
  selectedZone: JaipurZone;
  onSelectZone: (zone: JaipurZone) => void;
  searchQuery: string;
  merchants: NearbyMerchant[];
  loadingMerchants: boolean;
  merchantsError: string | null;
}

export function DiscoverySections({
  selectedCategory,
  onSelectCategory,
  selectedZone,
  onSelectZone,
  searchQuery,
  merchants,
  loadingMerchants,
  merchantsError,
}: DiscoverySectionsProps) {
  const { locale, t } = useLocale();

  const categories = Object.keys(CATEGORY_LABELS) as CategoryId[];
  const filteredZones = JAIPUR_LAUNCH_ZONES.filter((z) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      z.name.toLowerCase().includes(q) ||
      z.pinCode.includes(q) ||
      z.tagline.toLowerCase().includes(q)
    );
  });

  const filteredMerchants = merchants.filter((m) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      m.business_name.toLowerCase().includes(q) ||
      m.neighbourhood.toLowerCase().includes(q) ||
      m.category_slug.toLowerCase().includes(q)
    );
  });

  return (
    <div className="mx-auto max-w-[1240px] px-4 sm:px-6 pb-28 sm:pb-16 space-y-12">
      <section aria-label="Marketplace Categories" className="space-y-3">
        <h2 className="font-display text-lg sm:text-xl font-semibold tracking-tight">
          Explore Categories in {selectedZone.name}
        </h2>
        <div className="flex gap-2.5 overflow-x-auto pb-2">
          {categories.map((cat) => {
            const Icon = CATEGORY_ICONS[cat];
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => onSelectCategory(cat)}
                className={`flex shrink-0 items-center gap-2 rounded-2xl px-4 py-2.5 text-xs sm:text-sm font-medium transition-all border ${
                  active
                    ? "bg-[var(--accent-primary)] border-[var(--accent-primary)] text-white shadow-sm"
                    : "glass-pill text-[var(--text-primary)] hover:border-[var(--accent-primary)]/50"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{CATEGORY_LABELS[cat][locale]}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Live Verified Merchants from PostGIS */}
      <section aria-label="Live Storefront Discovery" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg sm:text-xl font-semibold tracking-tight">
            {CATEGORY_LABELS[selectedCategory][locale]} near {selectedZone.name}
          </h2>
          <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
            {filteredMerchants.length} verified
          </span>
        </div>

        {loadingMerchants ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-36 rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-secondary)] animate-pulse"
              />
            ))}
          </div>
        ) : merchantsError ? (
          <GlassPanel radius="xl" className="p-6 text-xs text-amber-400">
            {merchantsError}
          </GlassPanel>
        ) : filteredMerchants.length === 0 ? (
          <GlassPanel radius="xl" className="p-6 sm:p-8 space-y-2">
            <h3 className="font-display text-base font-semibold">
              {t.emptyDiscoveryTitle}
            </h3>
            <p className="text-sm text-[var(--text-secondary)]">
              {t.emptyDiscoveryBody}
            </p>
          </GlassPanel>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredMerchants.map((m) => (
              <Link
                key={m.merchant_id}
                href={`/stores/${m.slug}`}
                className="group block rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-5 hover:border-[var(--accent-primary)] hover:-translate-y-0.5 transition-all space-y-3 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-semibold text-base truncate">
                      <span className="truncate">{m.business_name}</span>
                      {m.is_verified && (
                        <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--accent-secondary)]" />
                      )}
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                      <span>{m.neighbourhood}</span>
                      <span>•</span>
                      <span className="font-mono-tabular">
                        {formatDistanceKm(m.distance_metres)}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-medium capitalize ${getCategoryAccent(
                          m.category_slug
                        )}`}
                      >
                        {m.category_slug.replace(/_/g, " ")}
                      </span>
                    </div>
                  </div>
                  <span className="font-mono-tabular inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--accent-secondary)]/15 px-2.5 py-0.5 text-xs font-semibold text-[var(--accent-secondary)]">
                    <Star className="h-3 w-3" />
                    {Number(m.rating_avg).toFixed(1)}
                  </span>
                </div>
                <div className="font-mono-tabular flex items-center justify-between text-xs text-[var(--text-secondary)] pt-2 border-t border-[var(--border-subtle)]">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                    ~{m.avg_prep_minutes} min
                  </span>
                  <span>Min {formatINR(Number(m.min_order_inr))}</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section
        id="jaipur-zones"
        aria-label="Jaipur Serviceable Zones"
        className="space-y-4 scroll-mt-24"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg sm:text-xl font-semibold tracking-tight">
            Jaipur Launch Neighbourhoods
          </h2>
          <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
            {filteredZones.length} active zones
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {filteredZones.map((zone, idx) => {
            const active = zone.id === selectedZone.id;
            return (
              <motion.button
                key={zone.id}
                type="button"
                onClick={() => onSelectZone(zone)}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.03 }}
                className={`text-left rounded-[20px] p-4 border transition-all ${
                  active
                    ? "border-[var(--accent-secondary)] bg-[var(--accent-secondary)]/10 shadow-sm"
                    : "border-[var(--border-subtle)] bg-[var(--bg-secondary)] hover:border-[var(--accent-primary)]/50 hover:-translate-y-0.5"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display font-semibold text-sm sm:text-base">
                    {zone.name}
                  </span>
                  <span className="font-mono-tabular rounded-full bg-[var(--accent-primary)]/15 px-2.5 py-0.5 text-[11px] font-medium text-[var(--accent-primary)]">
                    {zone.pinCode}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  {zone.tagline}
                </p>
                <div className="mt-3 flex items-center gap-1.5 text-[11px] font-medium text-[var(--accent-secondary)]">
                  <MapPin className="h-3.5 w-3.5" />
                  <span>{active ? "Selected Zone" : "Jump to Zone"}</span>
                </div>
              </motion.button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
