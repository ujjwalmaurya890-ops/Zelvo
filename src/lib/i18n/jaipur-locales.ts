import type { CategoryId, JaipurZone, LocaleCode } from "@/types/nearly";

export const JAIPUR_DEFAULT_CENTER = {
  lat: 26.9124,
  lng: 75.7873,
};

export const JAIPUR_LAUNCH_ZONES: JaipurZone[] = [
  {
    id: "c-scheme",
    city: "Jaipur",
    name: "C-Scheme",
    hindiName: "सी-स्कीम",
    pinCode: "302001",
    center: { lat: 26.9068, lng: 75.7988 },
    isServiceable: true,
    tagline: "Cafes, boutiques & central Jaipur",
  },
  {
    id: "vaishali-nagar",
    city: "Jaipur",
    name: "Vaishali Nagar",
    hindiName: "वैशाली नगर",
    pinCode: "302021",
    center: { lat: 26.9114, lng: 75.7446 },
    isServiceable: true,
    tagline: "Kirana, dining & residential hub",
  },
  {
    id: "malviya-nagar",
    city: "Jaipur",
    name: "Malviya Nagar",
    hindiName: "मालवीय नगर",
    pinCode: "302017",
    center: { lat: 26.8549, lng: 75.8243 },
    isServiceable: true,
    tagline: "Cafes, electronics & GT Central",
  },
  {
    id: "mansarovar",
    city: "Jaipur",
    name: "Mansarovar",
    hindiName: "मानसरोवर",
    pinCode: "302020",
    center: { lat: 26.8639, lng: 75.7647 },
    isServiceable: true,
    tagline: "Daily essentials, veggies & family dining",
  },
  {
    id: "jagatpura",
    city: "Jaipur",
    name: "Jagatpura",
    hindiName: "जगतपुरा",
    pinCode: "302017",
    center: { lat: 26.8172, lng: 75.8622 },
    isServiceable: true,
    tagline: "Stationery, cafes & growing campuses",
  },
  {
    id: "raja-park",
    city: "Jaipur",
    name: "Raja Park",
    hindiName: "राजा पार्क",
    pinCode: "302004",
    center: { lat: 26.8982, lng: 75.8295 },
    isServiceable: true,
    tagline: "Street food, fashion & late-night eats",
  },
  {
    id: "mi-road",
    city: "Jaipur",
    name: "MI Road",
    hindiName: "एमआई रोड",
    pinCode: "302001",
    center: { lat: 26.9167, lng: 75.8124 },
    isServiceable: true,
    tagline: "Heritage eateries, electronics & markets",
  },
  {
    id: "bapu-bazaar",
    city: "Jaipur",
    name: "Bapu Bazaar",
    hindiName: "बापू बाजार",
    pinCode: "302003",
    center: { lat: 26.9195, lng: 75.8235 },
    isServiceable: true,
    tagline: "Jaipur handicrafts, textiles & mojari",
  },
];

export const CATEGORY_LABELS: Record<
  CategoryId,
  Record<LocaleCode, string>
> = {
  all: { en: "All Nearby", hi: "सभी आस-पास", hinglish: "Sabhi Nearby" },
  restaurants: { en: "Restaurants", hi: "रेस्टोरेंट", hinglish: "Restaurants" },
  cafes: { en: "Cafes", hi: "कैफ़े", hinglish: "Cafes" },
  grocery: { en: "Kirana & Grocery", hi: "किराना और ग्रोसरी", hinglish: "Kirana & Grocery" },
  vegetables_fruits: { en: "Fruits & Veggies", hi: "फल और सब्ज़ी", hinglish: "Sabzi & Fruits" },
  electronics: { en: "Electronics", hi: "इलेक्ट्रॉनिक्स", hinglish: "Electronics" },
  fashion: { en: "Fashion", hi: "फ़ैशन", hinglish: "Fashion" },
  pharmacy: { en: "Pharmacy", hi: "फ़ार्मेसी", hinglish: "Medical & Pharmacy" },
  beauty_salons: { en: "Beauty & Salons", hi: "ब्यूटी और सैलून", hinglish: "Salons" },
  home_services: { en: "Home Services", hi: "होम सर्विसेज़", hinglish: "Home Services" },
  stationery: { en: "Stationery", hi: "स्टेशनरी", hinglish: "Stationery" },
  home_essentials: { en: "Home Essentials", hi: "घरेलू सामान", hinglish: "Home Essentials" },
  handicrafts: { en: "Jaipur Handicrafts", hi: "जयपुर हस्तशिल्प", hinglish: "Jaipur Handicrafts" },
};

export interface Dictionary {
  tagline: string;
  heroTitle: string;
  heroSubtitle: string;
  searchPlaceholder: string;
  primaryCta: string;
  secondaryCta: string;
  useMyLocation: string;
  locationModalTitle: string;
  locationModalBody: string;
  locationModalAllow: string;
  locationModalCancel: string;
  serviceableBadge: string;
  minimapTitle: string;
  expandMap: string;
  collapseMap: string;
  emptyDiscoveryTitle: string;
  emptyDiscoveryBody: string;
  aiBannerTitle: string;
  aiBannerPlaceholder: string;
}

export const UI_DICTIONARY: Record<LocaleCode, Dictionary> = {
  en: {
    tagline: "Your world. Within reach.",
    heroTitle: "Your neighbourhood, reimagined.",
    heroSubtitle:
      "Discover verified local stores, explore nearby Jaipur restaurants, and order everything around the corner with ZELVO.",
    searchPlaceholder: "Search kirana, cafes, pharmacies, or neighbourhoods in Jaipur...",
    primaryCta: "Explore Live Map",
    secondaryCta: "Set Delivery Location",
    useMyLocation: "Use current GPS location",
    locationModalTitle: "Allow location for hyperlocal discovery",
    locationModalBody:
      "ZELVO uses your location only to check neighbourhood serviceability, calculate accurate store distances, and centre your minimap. We never sell or share your coordinates.",
    locationModalAllow: "Allow Location Access",
    locationModalCancel: "Choose Neighbourhood Manually",
    serviceableBadge: "Serviceable in Jaipur",
    minimapTitle: "ZELVO RADAR",
    expandMap: "Expand Full Map",
    collapseMap: "Close Full Map",
    emptyDiscoveryTitle: "No verified stores in this zone yet",
    emptyDiscoveryBody:
      "ZELVO displays only verified merchant records from Supabase + PostGIS. Select another neighbourhood or check back as local stores complete verification.",
    aiBannerTitle: "ZELVO AI 2.0",
    aiBannerPlaceholder: 'Try: "Malviya Nagar mein achhe cafes dikhao" or "2 km ke andar veg restaurants"',
  },
  hi: {
    tagline: "आपकी दुनिया। आपकी पहुँच में।",
    heroTitle: "आपका मोहल्ला, नए अंदाज़ में।",
    heroSubtitle:
      "ZELVO के साथ जयपुर की सत्यापित दुकानें, नज़दीकी रेस्टोरेंट और रोज़मर्रा का हर सामान तुरंत खोजें।",
    searchPlaceholder: "जयपुर में किराना, कैफ़े, फ़ार्मेसी या इलाक़ा खोजें...",
    primaryCta: "लाइव मैप देखें",
    secondaryCta: "डिलीवरी लोकेशन चुनें",
    useMyLocation: "वर्तमान GPS लोकेशन उपयोग करें",
    locationModalTitle: "हाइपरलोकल खोज के लिए लोकेशन की अनुमति दें",
    locationModalBody:
      "ZELVO आपकी लोकेशन केवल सर्विस ज़ोन जांचने, दुकानों की सही दूरी बताने और मिनीमैप सेंटर करने के लिए उपयोग करता है।",
    locationModalAllow: "लोकेशन की अनुमति दें",
    locationModalCancel: "मैन्युअल रूप से इलाक़ा चुनें",
    serviceableBadge: "जयपुर में सेवा उपलब्ध",
    minimapTitle: "ZELVO रडार",
    expandMap: "पूरा मैप खोलें",
    collapseMap: "मैप बंद करें",
    emptyDiscoveryTitle: "इस क्षेत्र में अभी कोई सत्यापित स्टोर नहीं है",
    emptyDiscoveryBody:
      "ZELVO केवल Supabase + PostGIS से सत्यापित मर्चेंट दिखाता है। कृपया कोई अन्य क्षेत्र चुनें।",
    aiBannerTitle: "ZELVO AI 2.0",
    aiBannerPlaceholder: 'पूछें: "मालवीय नगर में अच्छे कैफ़े दिखाओ" या "2 किमी में शाकाहारी रेस्टोरेंट"',
  },
  hinglish: {
    tagline: "Your world. Within reach.",
    heroTitle: "Aapka neighbourhood, reimagined.",
    heroSubtitle:
      "ZELVO par Jaipur ke verified local stores, cafes aur daily essentials — sab kuch bas corner ke paas.",
    searchPlaceholder: "Jaipur mein kirana, cafes, pharmacy ya area search karein...",
    primaryCta: "Live Map Dekhein",
    secondaryCta: "Delivery Location Set Karein",
    useMyLocation: "Current GPS location use karein",
    locationModalTitle: "Hyperlocal discovery ke liye location allow karein",
    locationModalBody:
      "ZELVO aapki location sirf serviceability check karne, exact distance nikalne aur minimap centre karne ke liye use karta hai.",
    locationModalAllow: "Location Allow Karein",
    locationModalCancel: "Area Manually Choose Karein",
    serviceableBadge: "Jaipur mein Serviceable",
    minimapTitle: "ZELVO RADAR",
    expandMap: "Full Map Kholein",
    collapseMap: "Full Map Band Karein",
    emptyDiscoveryTitle: "Is zone mein abhi koi verified store nahi hai",
    emptyDiscoveryBody:
      "ZELVO sirf Supabase + PostGIS ke verified merchants dikhata hai. Koi aur area choose karein.",
    aiBannerTitle: "ZELVO AI 2.0",
    aiBannerPlaceholder: 'Try: "Malviya Nagar mein achhe cafes dikhao" ya "Find cake shop near C-Scheme"',
  },
};
