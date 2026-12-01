export type ThemeMode = "light" | "dark";

export type LocaleCode = "en" | "hi" | "hinglish";

export type CategoryId =
  | "all"
  | "restaurants"
  | "cafes"
  | "grocery"
  | "vegetables_fruits"
  | "electronics"
  | "fashion"
  | "pharmacy"
  | "beauty_salons"
  | "home_services"
  | "stationery"
  | "home_essentials"
  | "handicrafts";

export interface LatLng {
  lat: number;
  lng: number;
}

export interface JaipurZone {
  id: string;
  city?: string;
  name: string;
  hindiName: string;
  pinCode: string;
  center: LatLng;
  isServiceable: boolean;
  tagline: string;
}

export interface UserLocationState {
  coords: LatLng;
  label: string;
  zoneId: string | null;
  source: "default" | "gps" | "manual" | "zone";
  headingDeg?: number;
}

export interface NearbyMerchant {
  merchant_id: string;
  business_name: string;
  slug: string;
  category_slug: string;
  is_verified: boolean;
  rating_avg: number;
  avg_prep_minutes: number;
  min_order_inr: number;
  neighbourhood: string;
  lat: number;
  lng: number;
  distance_metres: number;
}
