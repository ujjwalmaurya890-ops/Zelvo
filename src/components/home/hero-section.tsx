"use client";

import React, { useEffect, useRef } from "react";
import gsap from "gsap";
import { Compass, MapPin, Search, Sparkles, X } from "lucide-react";
import { useLocale } from "@/components/providers/locale-provider";
import { GlassBadge, GlassPanel } from "@/components/ui/liquid-glass";
import { JaipurMapCanvas } from "@/components/map/jaipur-map-canvas";
import type {
  JaipurZone,
  NearbyMerchant,
  UserLocationState,
} from "@/types/nearly";

interface HeroSectionProps {
  searchQuery: string;
  onSearchChange: (val: string) => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  location: UserLocationState;
  selectedZone: JaipurZone;
  merchants: NearbyMerchant[];
  onSelectZone: (zone: JaipurZone) => void;
  onUpdateLocation: (loc: UserLocationState) => void;
  onOpenFullMap: () => void;
}

export function HeroSection({
  searchQuery,
  onSearchChange,
  searchInputRef,
  location,
  selectedZone,
  merchants,
  onSelectZone,
  onUpdateLocation,
  onOpenFullMap,
}: HeroSectionProps) {
  const { t } = useLocale();
  const heroRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    if (prefersReduced || !heroRef.current) return;

    const ctx = gsap.context(() => {
      gsap.from(".hero-stagger", {
        y: 22,
        opacity: 0,
        duration: 0.75,
        stagger: 0.1,
        ease: "power3.out",
        clearProps: "transform",
      });
    }, heroRef);

    return () => ctx.revert();
  }, []);

  return (
    <section
      id="top"
      ref={heroRef}
      className="relative overflow-hidden pt-28 pb-10 sm:pt-32 sm:pb-14"
    >
      <div className="aurora-gradient pointer-events-none absolute inset-0" />

      <div className="relative mx-auto max-w-[1240px] px-4 sm:px-6 space-y-8">
        <div className="max-w-3xl space-y-5">
          <div className="hero-stagger flex flex-wrap items-center gap-2">
            <GlassBadge className="text-[var(--accent-secondary)]">
              <span className="h-2 w-2 rounded-full bg-[var(--accent-secondary)] animate-pulse" />
              {t.serviceableBadge}
            </GlassBadge>
            <GlassBadge className="text-[var(--accent-tertiary)]">
              <Sparkles className="h-3.5 w-3.5" />
              {t.tagline}
            </GlassBadge>
          </div>

          <h1 className="hero-stagger font-display text-4xl sm:text-5xl lg:text-[3.5rem] font-bold tracking-tight leading-[1.06]">
            {t.heroTitle}
          </h1>

          <p className="hero-stagger text-base sm:text-lg text-[var(--text-secondary)] max-w-2xl leading-relaxed">
            {t.heroSubtitle}
          </p>

          <div className="hero-stagger pt-1">
            <GlassPanel
              radius="xl"
              className="flex items-center gap-2 p-2 sm:p-2.5"
            >
              <div className="flex flex-1 items-center gap-2.5 px-2">
                <Search className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder={t.searchPlaceholder}
                  aria-label={t.searchPlaceholder}
                  className="w-full bg-transparent text-sm placeholder:text-[var(--text-secondary)] focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => onSearchChange("")}
                    aria-label="Clear search"
                    className="rounded-full p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={onOpenFullMap}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-2xl bg-[var(--accent-primary)] px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:opacity-95 transition-opacity"
              >
                <Compass className="h-4 w-4" />
                <span className="hidden sm:inline">{t.primaryCta}</span>
                <span className="sm:hidden">Map</span>
              </button>
            </GlassPanel>
          </div>

          <div className="hero-stagger flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-[var(--accent-secondary)]" />
              Active location:{" "}
              <strong className="text-[var(--text-primary)]">
                {location.label}
              </strong>
            </span>
            <span>•</span>
            <span className="font-mono-tabular">
              {merchants.length} verified stores nearby
            </span>
          </div>
        </div>

        <div className="hero-stagger">
          <JaipurMapCanvas
            location={location}
            selectedZone={selectedZone}
            merchants={merchants}
            onSelectZone={onSelectZone}
            onUpdateLocation={onUpdateLocation}
            isFullscreen={false}
          />
        </div>
      </div>
    </section>
  );
}
