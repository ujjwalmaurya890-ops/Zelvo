import type { LatLng } from "@/types/nearly";

const SERVER_KEY = process.env.GOOGLE_MAPS_SERVER_API_KEY;
const FETCH_TIMEOUT_MS = 8000;

export interface PlaceSearchResult {
  id: string;
  displayName: string;
  formattedAddress: string;
  location: LatLng;
  types: string[];
}

export interface ComputedRouteResult {
  distanceMeters: number;
  durationSeconds: number;
  encodedPolyline: string | null;
}

export async function searchGooglePlacesNew(params: {
  textQuery: string;
  center: LatLng;
  radiusMetres?: number;
}): Promise<PlaceSearchResult[]> {
  if (!SERVER_KEY) {
    throw new Error("GOOGLE_MAPS_SERVER_API_KEY is not configured");
  }

  const res = await fetch(
    "https://places.googleapis.com/v1/places:searchText",
    {
      method: "POST",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": SERVER_KEY,
        "X-Goog-FieldMask":
          "places.id,places.displayName,places.formattedAddress,places.location,places.types",
      },
      body: JSON.stringify({
        textQuery: params.textQuery,
        locationBias: {
          circle: {
            center: {
              latitude: params.center.lat,
              longitude: params.center.lng,
            },
            radius: params.radiusMetres ?? 3500,
          },
        },
        regionCode: "IN",
        languageCode: "en-IN",
        maxResultCount: 12,
      }),
    }
  );

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Places API error (${res.status}): ${text}`);
  }

  const data = (await res.json()) as {
    places?: Array<{
      id: string;
      displayName?: { text?: string };
      formattedAddress?: string;
      location?: { latitude: number; longitude: number };
      types?: string[];
    }>;
  };

  return (data.places ?? []).map((p) => ({
    id: p.id,
    displayName: p.displayName?.text ?? "Unnamed Place",
    formattedAddress: p.formattedAddress ?? "",
    location: {
      lat: p.location?.latitude ?? params.center.lat,
      lng: p.location?.longitude ?? params.center.lng,
    },
    types: p.types ?? [],
  }));
}

export async function computeGoogleRoute(
  origin: LatLng,
  destination: LatLng
): Promise<ComputedRouteResult | null> {
  if (!SERVER_KEY) {
    throw new Error("GOOGLE_MAPS_SERVER_API_KEY is not configured");
  }

  const res = await fetch(
    "https://routes.googleapis.com/directions/v2:computeRoutes",
    {
      method: "POST",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": SERVER_KEY,
        "X-Goog-FieldMask":
          "routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline",
      },
      body: JSON.stringify({
        origin: {
          location: {
            latLng: { latitude: origin.lat, longitude: origin.lng },
          },
        },
        destination: {
          location: {
            latLng: { latitude: destination.lat, longitude: destination.lng },
          },
        },
        travelMode: "TWO_WHEELER",
        routingPreference: "TRAFFIC_AWARE",
        regionCode: "IN",
        languageCode: "en-IN",
      }),
    }
  );

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Routes API error (${res.status}): ${text}`);
  }

  const data = (await res.json()) as {
    routes?: Array<{
      distanceMeters?: number;
      duration?: string;
      polyline?: { encodedPolyline?: string };
    }>;
  };

  const first = data.routes?.[0];
  if (!first) return null;

  const durationSeconds = first.duration
    ? Math.max(0, parseInt(first.duration.replace(/s$/i, ""), 10) || 0)
    : 0;

  return {
    distanceMeters: first.distanceMeters ?? 0,
    durationSeconds,
    encodedPolyline: first.polyline?.encodedPolyline ?? null,
  };
}

export async function geocodeAddressIndia(address: string) {
  if (!SERVER_KEY) {
    throw new Error("GOOGLE_MAPS_SERVER_API_KEY is not configured");
  }

  const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
  url.searchParams.set("address", `${address}, Jaipur, Rajasthan, India`);
  url.searchParams.set("region", "in");
  url.searchParams.set("key", SERVER_KEY);

  const res = await fetch(url.toString(), {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`Geocoding API error (${res.status})`);
  }

  return res.json();
}
