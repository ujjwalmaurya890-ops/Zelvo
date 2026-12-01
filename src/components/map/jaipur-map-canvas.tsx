"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  APIProvider,
  Map,
  AdvancedMarker,
  Marker,
  Pin,
} from "@vis.gl/react-google-maps";
import {
  AlertCircle,
  Layers,
  LocateFixed,
  MapPin,
  Navigation,
  RotateCw,
  Search,
  Store,
  X,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { useTheme } from "@/components/providers/theme-provider";
import { useLocale } from "@/components/providers/locale-provider";
import { GlassPanel } from "@/components/ui/liquid-glass";
import {
  JAIPUR_DEFAULT_CENTER,
  JAIPUR_LAUNCH_ZONES,
} from "@/lib/i18n/jaipur-locales";
import {
  DAYLIGHT_AURORA_MAP_STYLES,
  MIDNIGHT_AURORA_MAP_STYLES,
} from "@/lib/maps/midnight-aurora-style";
import { formatDistanceKm, formatINR } from "@/lib/utils";
import type {
  JaipurZone,
  LatLng,
  NearbyMerchant,
  UserLocationState,
} from "@/types/nearly";

interface JaipurMapCanvasProps {
  location: UserLocationState;
  selectedZone: JaipurZone;
  merchants: NearbyMerchant[];
  onSelectZone: (zone: JaipurZone) => void;
  onUpdateLocation: (loc: UserLocationState) => void;
  isFullscreen: boolean;
  onCloseFullscreen?: () => void;
}

interface PlaceSuggestion {
  id: string;
  displayName: string;
  formattedAddress: string;
  location: LatLng;
}

function getCategoryPinColors(categorySlug: string) {
  if (categorySlug === "restaurants" || categorySlug === "cafes") {
    return { bg: "#A99BFF", border: "#10131C", glyph: "#10131C" };
  }
  if (
    categorySlug === "grocery" ||
    categorySlug === "vegetables_fruits" ||
    categorySlug === "home_essentials"
  ) {
    return { bg: "#64DDB2", border: "#10131C", glyph: "#10131C" };
  }
  if (categorySlug === "handicrafts") {
    return { bg: "#FBBF24", border: "#10131C", glyph: "#10131C" };
  }
  return { bg: "#5795FF", border: "#10131C", glyph: "#F5F7FA" };
}

export function JaipurMapCanvas({
  location,
  selectedZone,
  merchants,
  onSelectZone,
  onUpdateLocation,
  isFullscreen,
  onCloseFullscreen,
}: JaipurMapCanvasProps) {
  const { theme } = useTheme();
  const { t } = useLocale();
  const [showPermissionModal, setShowPermissionModal] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [heading, setHeading] = useState(0);
  const [tilt, setTilt] = useState(30);
  const [mapTypeId, setMapTypeId] = useState<"roadmap" | "terrain" | "hybrid">(
    "roadmap"
  );
  const [activeMerchant, setActiveMerchant] = useState<NearbyMerchant | null>(
    null
  );
  const [routeEtaMinutes, setRouteEtaMinutes] = useState<number | null>(null);
  const [placeQuery, setPlaceQuery] = useState("");
  const [placeResults, setPlaceResults] = useState<PlaceSuggestion[]>([]);
  const [searchingPlaces, setSearchingPlaces] = useState(false);

  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  const mapId = process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID;

  useEffect(() => {
    if (!activeMerchant) {
      setRouteEtaMinutes(null);
      return;
    }
    const controller = new AbortController();
    fetch("/api/maps/route", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        origin: location.coords,
        destination: { lat: activeMerchant.lat, lng: activeMerchant.lng },
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { route?: { durationSeconds?: number } | null } | null) => {
        if (data?.route?.durationSeconds) {
          setRouteEtaMinutes(Math.max(1, Math.round(data.route.durationSeconds / 60)));
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [activeMerchant, location.coords]);

  const handlePlacesSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = placeQuery.trim();
    if (q.length < 2 || searchingPlaces) return;
    setSearchingPlaces(true);
    try {
      const res = await fetch("/api/maps/places", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: q,
          lat: location.coords.lat,
          lng: location.coords.lng,
          radiusMetres: 8000,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { places?: PlaceSuggestion[] };
        setPlaceResults(data.places ?? []);
      }
    } catch {
      setPlaceResults([]);
    } finally {
      setSearchingPlaces(false);
    }
  };

  const cycleMapType = () => {
    setMapTypeId((prev) =>
      prev === "roadmap" ? "terrain" : prev === "terrain" ? "hybrid" : "roadmap"
    );
  };

  const requestBrowserLocation = () => {
    setGeoError(null);
    if (!("geolocation" in navigator)) {
      setGeoError("Geolocation is not supported by your browser.");
      setShowPermissionModal(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onUpdateLocation({
          coords: {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
          },
          label: "Current GPS Location",
          zoneId: null,
          source: "gps",
          headingDeg: pos.coords.heading ?? 0,
        });
        setShowPermissionModal(false);
      },
      (err) => {
        setGeoError(
          err.code === err.PERMISSION_DENIED
            ? "Location permission denied. You can select a neighbourhood manually."
            : "Unable to detect your GPS location right now."
        );
        setShowPermissionModal(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const mapStyles =
    !mapId && mapTypeId === "roadmap"
      ? theme === "dark"
        ? MIDNIGHT_AURORA_MAP_STYLES
        : DAYLIGHT_AURORA_MAP_STYLES
      : undefined;

  return (
    <div
      className={
        isFullscreen
          ? "fixed inset-0 z-50 flex flex-col bg-[var(--bg-primary)]"
          : "relative h-[430px] sm:h-[520px] w-full overflow-hidden rounded-[24px] border border-[var(--border-subtle)] shadow-[var(--glass-shadow)]"
      }
    >
      <div className="pointer-events-none absolute top-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2">
        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          <GlassPanel
            radius="md"
            className="flex items-center gap-2 px-3 py-2 text-xs"
          >
            <MapPin className="h-4 w-4 text-[var(--accent-secondary)]" />
            <span className="font-medium">{location.label}</span>
            {location.source === "zone" && (
              <span className="font-mono-tabular text-[var(--text-secondary)]">
                • {selectedZone.pinCode}
              </span>
            )}
          </GlassPanel>

          {isFullscreen && (
            <form
              onSubmit={handlePlacesSearch}
              className="glass-pill flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs"
            >
              <Search className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
              <input
                type="search"
                value={placeQuery}
                onChange={(e) => setPlaceQuery(e.target.value)}
                placeholder="Search Jaipur places..."
                className="w-36 sm:w-52 bg-transparent focus:outline-none"
              />
              {searchingPlaces && (
                <span className="text-[10px] text-[var(--text-secondary)]">
                  ...
                </span>
              )}
            </form>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowPermissionModal(true)}
            className="glass-pill flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-medium hover:border-[var(--accent-primary)] transition-colors"
          >
            <LocateFixed className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            <span className="hidden sm:inline">{t.useMyLocation}</span>
          </button>

          <button
            type="button"
            onClick={cycleMapType}
            title={`Map style: ${mapTypeId}`}
            aria-label="Toggle map topography view"
            className="glass-pill flex items-center gap-1 rounded-full px-2.5 py-2 text-[11px] font-medium hover:border-[var(--accent-secondary)] transition-colors capitalize"
          >
            <Layers className="h-3.5 w-3.5 text-[var(--accent-secondary)]" />
            <span className="hidden md:inline">{mapTypeId}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setHeading((h) => (h + 45) % 360);
              setTilt((prev) => (prev === 0 ? 45 : 0));
            }}
            aria-label="Rotate and tilt map"
            className="glass-pill flex h-8 w-8 items-center justify-center rounded-full hover:border-[var(--accent-tertiary)] transition-colors"
          >
            <RotateCw className="h-3.5 w-3.5 text-[var(--accent-tertiary)]" />
          </button>

          {isFullscreen && onCloseFullscreen && (
            <button
              type="button"
              onClick={onCloseFullscreen}
              aria-label={t.collapseMap}
              className="glass-pill flex h-8 w-8 items-center justify-center rounded-full bg-red-500/15 text-red-400 hover:bg-red-500 hover:text-white transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Places Search Results Dropdown */}
      {isFullscreen && placeResults.length > 0 && (
        <div className="absolute top-16 left-3 z-30 w-72 sm:w-80">
          <GlassPanel radius="lg" className="p-2 space-y-1 text-xs max-h-60 overflow-y-auto">
            <div className="flex items-center justify-between px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              <span>Google Places Results</span>
              <button
                type="button"
                onClick={() => setPlaceResults([])}
                className="hover:text-[var(--text-primary)]"
              >
                Clear
              </button>
            </div>
            {placeResults.map((place) => (
              <button
                key={place.id}
                type="button"
                onClick={() => {
                  onUpdateLocation({
                    coords: place.location,
                    label: place.displayName,
                    zoneId: null,
                    source: "manual",
                  });
                  setPlaceResults([]);
                  setPlaceQuery(place.displayName);
                }}
                className="block w-full rounded-xl px-2.5 py-2 text-left hover:bg-[var(--accent-primary)]/10 transition-colors"
              >
                <p className="font-semibold truncate">{place.displayName}</p>
                <p className="text-[11px] text-[var(--text-secondary)] truncate">
                  {place.formattedAddress}
                </p>
              </button>
            ))}
          </GlassPanel>
        </div>
      )}

      {geoError && (
        <div className="absolute top-16 left-3 right-3 z-20 mx-auto max-w-md rounded-xl bg-amber-500/15 border border-amber-500/40 px-3 py-2 text-xs text-amber-200 backdrop-blur-md">
          {geoError}
        </div>
      )}

      {apiKey ? (
        <APIProvider apiKey={apiKey}>
          <Map
            defaultCenter={JAIPUR_DEFAULT_CENTER}
            center={location.coords}
            defaultZoom={14}
            mapId={mapId || undefined}
            mapTypeId={mapTypeId}
            styles={mapStyles}
            heading={heading}
            tilt={tilt}
            disableDefaultUI={true}
            gestureHandling="greedy"
            className="h-full w-full"
          >
            {mapId ? (
              <AdvancedMarker position={location.coords} title={location.label}>
                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-[#5795FF]/30 ring-2 ring-[#5795FF]">
                  <div className="h-2.5 w-2.5 rounded-full bg-[#F5F7FA]" />
                </div>
              </AdvancedMarker>
            ) : (
              <Marker position={location.coords} title={location.label} />
            )}

            {merchants.map((m) => {
              const colors = getCategoryPinColors(m.category_slug);
              return mapId ? (
                <AdvancedMarker
                  key={m.merchant_id}
                  position={{ lat: m.lat, lng: m.lng }}
                  title={m.business_name}
                  onClick={() => setActiveMerchant(m)}
                >
                  <Pin
                    background={colors.bg}
                    borderColor={colors.border}
                    glyphColor={colors.glyph}
                  />
                </AdvancedMarker>
              ) : (
                <Marker
                  key={m.merchant_id}
                  position={{ lat: m.lat, lng: m.lng }}
                  title={m.business_name}
                  onClick={() => setActiveMerchant(m)}
                />
              );
            })}
          </Map>
        </APIProvider>
      ) : (
        <div className="relative flex h-full w-full flex-col items-center justify-center bg-[#0D1017] p-6 text-center text-[#F5F7FA]">
          <div className="aurora-gradient absolute inset-0 pointer-events-none" />
          <div className="relative z-10 max-w-md space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#5795FF]/15 border border-[#5795FF]/30">
              <Navigation className="h-6 w-6 text-[#5795FF]" />
            </div>
            <h3 className="font-display text-base font-semibold">
              Google Maps Platform Ready
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Add{" "}
              <code className="rounded bg-white/10 px-1.5 py-0.5 text-[#64DDB2]">
                NEXT_PUBLIC_GOOGLE_MAPS_API_KEY
              </code>{" "}
              to{" "}
              <code className="rounded bg-white/10 px-1.5 py-0.5">.env.local</code>{" "}
              to render the live interactive map with Midnight Aurora topography and real merchant markers ({merchants.length} nearby).
            </p>
          </div>
        </div>
      )}

      {/* Selected Merchant Preview Card */}
      {activeMerchant && (
        <div className="absolute bottom-14 left-3 z-20 w-72">
          <GlassPanel radius="lg" className="p-4 space-y-2.5 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-sm">
                <Store className="h-4 w-4 text-[var(--accent-secondary)]" />
                <span>{activeMerchant.business_name}</span>
              </div>
              <button
                type="button"
                onClick={() => setActiveMerchant(null)}
                aria-label="Close store preview"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="font-mono-tabular text-[var(--text-secondary)]">
              {formatDistanceKm(activeMerchant.distance_metres)} away •{" "}
              {routeEtaMinutes
                ? `~${routeEtaMinutes} min ride`
                : `${activeMerchant.avg_prep_minutes} min prep`}{" "}
              • Min {formatINR(Number(activeMerchant.min_order_inr))}
            </p>
            <Link
              href={`/stores/${activeMerchant.slug}`}
              className="block rounded-xl bg-[var(--accent-primary)] py-2 text-center font-semibold text-white hover:opacity-95 transition-opacity"
            >
              Open Storefront
            </Link>
          </GlassPanel>
        </div>
      )}

      <div className="pointer-events-none absolute bottom-3 left-3 right-3 z-20 flex gap-2 overflow-x-auto pb-1">
        {JAIPUR_LAUNCH_ZONES.map((zone) => {
          const active =
            location.source === "zone" && zone.id === selectedZone.id;
          return (
            <button
              key={zone.id}
              type="button"
              onClick={() => onSelectZone(zone)}
              className={`pointer-events-auto shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium backdrop-blur-xl transition-all ${
                active
                  ? "bg-[#64DDB2] text-[#10131C] shadow-md font-semibold"
                  : "glass-pill text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
              }`}
            >
              {zone.name}
            </button>
          );
        })}
      </div>

      <AnimatePresence>
        {showPermissionModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="w-full max-w-md"
            >
              <GlassPanel radius="xl" className="p-6 space-y-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]">
                    <AlertCircle className="h-5 w-5" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-display text-base font-semibold">
                      {t.locationModalTitle}
                    </h3>
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                      {t.locationModalBody}
                    </p>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row gap-2 pt-2">
                  <button
                    type="button"
                    onClick={requestBrowserLocation}
                    className="flex-1 rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-xs font-semibold text-white hover:opacity-95 transition-opacity"
                  >
                    {t.locationModalAllow}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPermissionModal(false)}
                    className="flex-1 rounded-xl border border-[var(--border-subtle)] px-4 py-2.5 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                  >
                    {t.locationModalCancel}
                  </button>
                </div>
              </GlassPanel>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
