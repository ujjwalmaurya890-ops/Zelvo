"use client";

import React from "react";
import Link from "next/link";
import {
  Compass,
  MapPin,
  Moon,
  Search,
  ShoppingBag,
  Sparkles,
  Store,
  Sun,
  ChevronDown,
} from "lucide-react";
import { motion } from "motion/react";
import { useTheme } from "@/components/providers/theme-provider";
import { useLocale } from "@/components/providers/locale-provider";
import { useCart } from "@/components/cart/cart-provider";
import { GlassPanel } from "@/components/ui/liquid-glass";
import type { LocaleCode, UserLocationState } from "@/types/nearly";

interface FloatingNavbarProps {
  location: UserLocationState;
  onOpenLocationPicker: () => void;
  onFocusSearch: () => void;
  onOpenFullMap: () => void;
  onOpenAi?: () => void;
  onJumpToZones?: () => void;
  activeTab: "explore" | "map" | "ai" | "stores";
  onChangeTab: (tab: "explore" | "map" | "ai" | "stores") => void;
}

export function FloatingNavbar({
  location,
  onOpenLocationPicker,
  onFocusSearch,
  onOpenFullMap,
  activeTab,
  onChangeTab,
}: FloatingNavbarProps) {
  const { theme, toggleTheme } = useTheme();
  const { locale, setLocale } = useLocale();
  const { totalItems, setIsOpen: setCartOpen } = useCart();

  const locales: { id: LocaleCode; label: string }[] = [
    { id: "en", label: "EN" },
    { id: "hi", label: "हिं" },
    { id: "hinglish", label: "Hinglish" },
  ];

  return (
    <>
      <motion.header
        initial={{ y: -16, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className="fixed top-4 left-1/2 z-40 w-[min(1240px,calc(100%-1.5rem))] -translate-x-1/2"
      >
        <GlassPanel
          radius="xl"
          className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5"
        >
          <div className="flex items-center gap-3 min-w-0">
            <a
              href="#top"
              className="flex items-center gap-2 shrink-0 group"
              aria-label="ZELVO Home"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#5795FF] via-[#A99BFF] to-[#64DDB2] text-[#10131C] font-bold shadow-sm">
                Z
              </span>
              <span className="font-semibold tracking-tight text-base sm:text-lg">
                ZELVO
              </span>
            </a>

            <div className="hidden h-5 w-px bg-[var(--border-subtle)] sm:block" />

            <button
              type="button"
              onClick={onOpenLocationPicker}
              className="flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs sm:text-sm font-medium hover:bg-black/5 dark:hover:bg-white/10 transition-colors truncate max-w-[160px] sm:max-w-[220px]"
            >
              <MapPin className="h-4 w-4 shrink-0 text-[#5795FF]" />
              <span className="truncate">{location.label}</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onFocusSearch}
              className="hidden lg:flex items-center gap-2 rounded-full border border-[var(--border-subtle)] px-3.5 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
            >
              <Search className="h-3.5 w-3.5 text-[#5795FF]" />
              <span>Search Jaipur...</span>
            </button>

            <Link
              href="/orders"
              className="hidden md:inline-flex items-center rounded-full border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium hover:border-[#5795FF] transition-colors"
            >
              Orders
            </Link>

            <div
              className="hidden sm:flex items-center rounded-full border border-[var(--border-subtle)] p-0.5 text-[11px] font-medium"
              role="group"
              aria-label="Language"
            >
              {locales.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setLocale(item.id)}
                  className={`rounded-full px-2.5 py-1 transition-colors ${
                    locale === item.id
                      ? "bg-[#5795FF] text-white"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setCartOpen(true)}
              aria-label="Open Cart"
              className="relative flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-subtle)] hover:border-[#64DDB2] transition-colors"
            >
              <ShoppingBag className="h-4 w-4 text-[#64DDB2]" />
              {totalItems > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#5795FF] text-[10px] font-bold text-white">
                  {totalItems}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onOpenFullMap}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-[#5795FF] px-3.5 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-[#4785EE] transition-colors"
            >
              <Compass className="h-3.5 w-3.5" />
              <span>Live Map</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-subtle)] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4 text-[#64DDB2]" />
              ) : (
                <Moon className="h-4 w-4 text-[#5795FF]" />
              )}
            </button>
          </div>
        </GlassPanel>
      </motion.header>

      <nav
        aria-label="Primary Mobile Navigation"
        className="fixed bottom-4 left-1/2 z-40 w-[min(420px,calc(100%-2rem))] -translate-x-1/2 sm:hidden"
      >
        <GlassPanel
          radius="xl"
          className="grid grid-cols-4 items-center px-2 py-1.5 text-[11px] font-medium"
        >
          {[
            { id: "explore" as const, label: "Explore", icon: Search },
            { id: "map" as const, label: "Map", icon: Compass },
            { id: "stores" as const, label: "Zones", icon: Store },
            { id: "ai" as const, label: "ZELVO AI", icon: Sparkles },
          ].map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onChangeTab(item.id);
                  if (item.id === "map") onOpenFullMap();
                  if (item.id === "ai") onOpenAi?.();
                  if (item.id === "stores") onJumpToZones?.();
                }}
                className={`flex flex-col items-center gap-1 rounded-2xl py-1.5 transition-colors ${
                  active
                    ? "text-[#5795FF]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </GlassPanel>
      </nav>
    </>
  );
}
