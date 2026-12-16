// SPDX-License-Identifier: GPL-3.0-or-later
// A small built-in city list (names in Arabic and English, IANA zone, coordinates in degrees) for the world clock and
// prayer times. It is data shipped with the page: choosing a city never looks anything up on the network.

export interface City {
  id: string;
  en: string;
  ar: string;
  zone: string;
  lat: number;
  lon: number;
  /** usual prayer-time convention there (see prayer.ts) */
  method?: string;
}

export const CITIES: readonly City[] = [
  { id: "beirut", en: "Beirut", ar: "بيروت", zone: "Asia/Beirut", lat: 33.8938, lon: 35.5018, method: "mwl" },
  { id: "tripoli-lb", en: "Tripoli (Lebanon)", ar: "طرابلس (لبنان)", zone: "Asia/Beirut", lat: 34.4367, lon: 35.8497, method: "mwl" },
  { id: "saida", en: "Sidon", ar: "صيدا", zone: "Asia/Beirut", lat: 33.5631, lon: 35.3689, method: "mwl" },
  { id: "damascus", en: "Damascus", ar: "دمشق", zone: "Asia/Damascus", lat: 33.5138, lon: 36.2765, method: "mwl" },
  { id: "amman", en: "Amman", ar: "عمّان", zone: "Asia/Amman", lat: 31.9539, lon: 35.9106, method: "mwl" },
  { id: "jerusalem", en: "Jerusalem", ar: "القدس", zone: "Asia/Jerusalem", lat: 31.7683, lon: 35.2137, method: "mwl" },
  { id: "baghdad", en: "Baghdad", ar: "بغداد", zone: "Asia/Baghdad", lat: 33.3152, lon: 44.3661, method: "mwl" },
  { id: "mecca", en: "Mecca", ar: "مكة المكرمة", zone: "Asia/Riyadh", lat: 21.4225, lon: 39.8262, method: "umm-al-qura" },
  { id: "medina", en: "Medina", ar: "المدينة المنورة", zone: "Asia/Riyadh", lat: 24.4672, lon: 39.6111, method: "umm-al-qura" },
  { id: "riyadh", en: "Riyadh", ar: "الرياض", zone: "Asia/Riyadh", lat: 24.7136, lon: 46.6753, method: "umm-al-qura" },
  { id: "jeddah", en: "Jeddah", ar: "جدة", zone: "Asia/Riyadh", lat: 21.4858, lon: 39.1925, method: "umm-al-qura" },
  { id: "dubai", en: "Dubai", ar: "دبي", zone: "Asia/Dubai", lat: 25.2048, lon: 55.2708, method: "dubai" },
  { id: "abu-dhabi", en: "Abu Dhabi", ar: "أبوظبي", zone: "Asia/Dubai", lat: 24.4539, lon: 54.3773, method: "dubai" },
  { id: "doha", en: "Doha", ar: "الدوحة", zone: "Asia/Qatar", lat: 25.2854, lon: 51.531, method: "qatar" },
  { id: "kuwait", en: "Kuwait City", ar: "مدينة الكويت", zone: "Asia/Kuwait", lat: 29.3759, lon: 47.9774, method: "kuwait" },
  { id: "manama", en: "Manama", ar: "المنامة", zone: "Asia/Bahrain", lat: 26.2285, lon: 50.586, method: "umm-al-qura" },
  { id: "muscat", en: "Muscat", ar: "مسقط", zone: "Asia/Muscat", lat: 23.588, lon: 58.3829, method: "mwl" },
  { id: "cairo", en: "Cairo", ar: "القاهرة", zone: "Africa/Cairo", lat: 30.0444, lon: 31.2357, method: "egypt" },
  { id: "alexandria", en: "Alexandria", ar: "الإسكندرية", zone: "Africa/Cairo", lat: 31.2001, lon: 29.9187, method: "egypt" },
  { id: "khartoum", en: "Khartoum", ar: "الخرطوم", zone: "Africa/Khartoum", lat: 15.5007, lon: 32.5599, method: "egypt" },
  { id: "tripoli-ly", en: "Tripoli (Libya)", ar: "طرابلس (ليبيا)", zone: "Africa/Tripoli", lat: 32.8872, lon: 13.1913, method: "egypt" },
  { id: "tunis", en: "Tunis", ar: "تونس", zone: "Africa/Tunis", lat: 36.8065, lon: 10.1815, method: "mwl" },
  { id: "algiers", en: "Algiers", ar: "الجزائر", zone: "Africa/Algiers", lat: 36.7538, lon: 3.0588, method: "mwl" },
  { id: "casablanca", en: "Casablanca", ar: "الدار البيضاء", zone: "Africa/Casablanca", lat: 33.5731, lon: -7.5898, method: "mwl" },
  { id: "istanbul", en: "Istanbul", ar: "إسطنبول", zone: "Europe/Istanbul", lat: 41.0082, lon: 28.9784, method: "mwl" },
  { id: "karachi", en: "Karachi", ar: "كراتشي", zone: "Asia/Karachi", lat: 24.8607, lon: 67.0011, method: "karachi" },
  { id: "jakarta", en: "Jakarta", ar: "جاكرتا", zone: "Asia/Jakarta", lat: -6.2088, lon: 106.8456, method: "mwl" },
  { id: "kuala-lumpur", en: "Kuala Lumpur", ar: "كوالالمبور", zone: "Asia/Kuala_Lumpur", lat: 3.139, lon: 101.6869, method: "mwl" },
  { id: "london", en: "London", ar: "لندن", zone: "Europe/London", lat: 51.5074, lon: -0.1278, method: "mwl" },
  { id: "paris", en: "Paris", ar: "باريس", zone: "Europe/Paris", lat: 48.8566, lon: 2.3522, method: "mwl" },
  { id: "berlin", en: "Berlin", ar: "برلين", zone: "Europe/Berlin", lat: 52.52, lon: 13.405, method: "mwl" },
  { id: "new-york", en: "New York", ar: "نيويورك", zone: "America/New_York", lat: 40.7128, lon: -74.006, method: "isna" },
  { id: "detroit", en: "Detroit", ar: "ديترويت", zone: "America/Detroit", lat: 42.3314, lon: -83.0458, method: "isna" },
  { id: "toronto", en: "Toronto", ar: "تورونتو", zone: "America/Toronto", lat: 43.6532, lon: -79.3832, method: "isna" },
  { id: "los-angeles", en: "Los Angeles", ar: "لوس أنجلوس", zone: "America/Los_Angeles", lat: 34.0522, lon: -118.2437, method: "isna" },
  { id: "sao-paulo", en: "São Paulo", ar: "ساو باولو", zone: "America/Sao_Paulo", lat: -23.5505, lon: -46.6333, method: "mwl" },
  { id: "sydney", en: "Sydney", ar: "سيدني", zone: "Australia/Sydney", lat: -33.8688, lon: 151.2093, method: "mwl" },
  { id: "tokyo", en: "Tokyo", ar: "طوكيو", zone: "Asia/Tokyo", lat: 35.6762, lon: 139.6503, method: "mwl" },
];

export const cityById = (id: string) => CITIES.find((c) => c.id === id);
export const cityName = (c: City, locale: string) => (locale === "ar" ? c.ar : c.en);

/** A readable name for a zone: a built-in city that uses it, or the IANA city part ("America/Sao_Paulo" -> "Sao Paulo"). */
export function zoneName(zone: string, locale: string): string {
  const c = CITIES.find((x) => x.zone === zone);
  if (c) return cityName(c, locale);
  return zone.split("/").pop()!.replace(/_/g, " ");
}
