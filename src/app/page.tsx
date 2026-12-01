"use client";

import React, { useEffect, useRef, useState } from "react";
import { FloatingNavbar } from "@/components/layout/floating-navbar";
import { HeroSection } from "@/components/home/hero-section";
import { DiscoverySections } from "@/components/home/discovery-sections";
import { GtaMinimap } from "@/components/map/gta-minimap";
import { JaipurMapCanvas } from "@/components/map/jaipur-map-canvas";
import { ZelvoAiDrawer } from "@/components/ai/nearly-ai-drawer";
import { JAIPUR_LAUNCH_ZONES } from "@/lib/i18n/jaipur-locales";
import type {
  CategoryId,
  JaipurZone,
  NearbyMerchant,
  UserLocationState,
} from "@/types/nearly";

export default function HomePage() {
  const [selectedZone, setSelectedZone] = useState<JaipurZone>(
    JAIPUR_LAUNCH_ZONES[0]
  );
  const [location, setLocation] = useState<UserLocationState>({
    coords: JAIPUR_LAUNCH_ZONES[0].center,
    label: `${JAIPUR_LAUNCH_ZONES[0].name}, Jaipur`,
    zoneId: JAIPUR_LAUNCH_ZONES[0].id,
    source: "zone",
  });
  const [selectedCategory, setSelectedCategory] = useState<CategoryId>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [isFullMapOpen, setIsFullMapOpen] = useState(false);
  const [isAiOpen, setIsAiOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"explore" | "map" | "ai" | "stores">(
    "explore"
  );
  const [merchants, setMerchants] = useState<NearbyMerchant[]>([]);
  const [loadingMerchants, setLoadingMerchants] = useState(false);
  const [merchantsError, setMerchantsError] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const saved = window.localStorage.getItem("zelvo_location");
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as UserLocationState;
        if (parsed?.coords?.lat && parsed?.coords?.lng) {
          setLocation(parsed);
          const matchedZone = JAIPUR_LAUNCH_ZONES.find(
            (z) => z.id === parsed.zoneId
          );
          if (matchedZone) setSelectedZone(matchedZone);
        }
      } catch {
        // Ignore malformed local storage
      }
    }
  }, []);

  const updateAndPersistLocation = (loc: UserLocationState) => {
    setLocation(loc);
    window.localStorage.setItem("zelvo_location", JSON.stringify(loc));
  };

  useEffect(() => {
    const controller = new AbortController();
    async function loadNearby() {
      setLoadingMerchants(true);
      setMerchantsError(null);
      try {
        const params = new URLSearchParams({
          lat: String(location.coords.lat),
          lng: String(location.coords.lng),
          radius: "4000",
          category: selectedCategory,
        });
        const res = await fetch(`/api/location/serviceability?${params}`, {
          signal: controller.signal,
        });
        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as {
            error?: string;
          };
          setMerchants([]);
          if (res.status !== 503) {
            setMerchantsError(errBody.error ?? "Unable to load nearby stores");
          }
          return;
        }
        const data = (await res.json()) as { merchants?: NearbyMerchant[] };
        setMerchants(data.merchants ?? []);
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setMerchants([]);
        }
      } finally {
        setLoadingMerchants(false);
      }
    }
    loadNearby();
    return () => controller.abort();
  }, [location.coords.lat, location.coords.lng, selectedCategory]);

  const handleSelectZone = (zone: JaipurZone) => {
    setSelectedZone(zone);
    updateAndPersistLocation({
      coords: zone.center,
      label: `${zone.name}, Jaipur`,
      zoneId: zone.id,
      source: "zone",
    });
  };

  return (
    <div className="relative min-h-screen">
      <FloatingNavbar
        location={location}
        onOpenLocationPicker={() => setIsFullMapOpen(true)}
        onFocusSearch={() => {
          window.scrollTo({ top: 0, behavior: "smooth" });
          searchInputRef.current?.focus();
        }}
        onOpenFullMap={() => setIsFullMapOpen(true)}
        onOpenAi={() => setIsAiOpen(true)}
        onJumpToZones={() =>
          document
            .getElementById("jaipur-zones")
            ?.scrollIntoView({ behavior: "smooth" })
        }
        activeTab={activeTab}
        onChangeTab={setActiveTab}
      />

      <main>
        <HeroSection
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          searchInputRef={searchInputRef}
          location={location}
          selectedZone={selectedZone}
          merchants={merchants}
          onSelectZone={handleSelectZone}
          onUpdateLocation={updateAndPersistLocation}
          onOpenFullMap={() => setIsFullMapOpen(true)}
        />

        <DiscoverySections
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
          selectedZone={selectedZone}
          onSelectZone={handleSelectZone}
          searchQuery={searchQuery}
          merchants={merchants}
          loadingMerchants={loadingMerchants}
          merchantsError={merchantsError}
        />
      </main>

      <ZelvoAiDrawer location={location} open={isAiOpen} onOpenChange={setIsAiOpen} />

      {!isFullMapOpen && (
        <GtaMinimap
          location={location}
          selectedZone={selectedZone}
          merchants={merchants}
          onExpandFullMap={() => setIsFullMapOpen(true)}
        />
      )}

      {isFullMapOpen && (
        <JaipurMapCanvas
          location={location}
          selectedZone={selectedZone}
          merchants={merchants}
          onSelectZone={handleSelectZone}
          onUpdateLocation={updateAndPersistLocation}
          isFullscreen={true}
          onCloseFullscreen={() => setIsFullMapOpen(false)}
        />
      )}
    </div>
  );
}
