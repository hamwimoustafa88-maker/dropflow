// SPDX-License-Identifier: GPL-3.0-or-later
// Unit conversion tables. Each unit is its size in the category's base unit (SI where there is one), from the exact legal
// definitions: inch 0.0254 m, pound 0.45359237 kg, US gallon 231 in³, UK gallon 4.54609 L, nautical mile 1852 m.
// Regional units: dunam (metric, Levant) = 1000 m², Iraqi dunam = 2500 m², Egyptian feddan = 4200.83 m² (24 qirat),
// tola = 180 grains = 11.6638038 g (gold, Gulf and South Asia). The ratl is NOT offered: it ranged from about 0.5 to over
// 3 kg by city and era (Damascus, Aleppo, Beirut, Egypt), so no single value would be honest.

export type UnitCategory = "length" | "area" | "volume" | "mass" | "temperature" | "speed" | "data" | "time" | "pressure" | "energy";

export const UNIT_CATEGORIES: readonly UnitCategory[] = ["length", "area", "volume", "mass", "temperature", "speed", "data", "time", "pressure", "energy"];

const IN = 0.0254;
const FT = 12 * IN;
const YD = 3 * FT;
const MI = 1760 * YD;
const GAL_US = 231 * IN ** 3; // m³
const LB = 0.45359237;

/** unit id -> size in the base unit. Temperature is handled apart (offsets). */
export const UNITS: Record<Exclude<UnitCategory, "temperature">, Record<string, number>> = {
  length: { mm: 1e-3, cm: 1e-2, m: 1, km: 1e3, in: IN, ft: FT, yd: YD, mi: MI, nmi: 1852 },
  area: { mm2: 1e-6, cm2: 1e-4, m2: 1, ha: 1e4, km2: 1e6, in2: IN * IN, ft2: FT * FT, yd2: YD * YD, acre: 4840 * YD * YD, mi2: MI * MI, dunam: 1000, "dunam-iq": 2500, feddan: 4200.83, qirat: 4200.83 / 24 },
  volume: {
    ml: 1e-6, l: 1e-3, m3: 1, tsp: GAL_US / 768, tbsp: GAL_US / 256, "floz-us": GAL_US / 128, "cup-us": GAL_US / 16, "pt-us": GAL_US / 8, "qt-us": GAL_US / 4,
    "gal-us": GAL_US, "gal-uk": 4.54609e-3, in3: IN ** 3, ft3: FT ** 3,
  },
  mass: { mg: 1e-6, g: 1e-3, kg: 1, t: 1e3, ct: 2e-4, oz: LB / 16, lb: LB, st: 14 * LB, tola: 0.0116638038 },
  speed: { "m/s": 1, "km/h": 1000 / 3600, mph: MI / 3600, kn: 1852 / 3600, "ft/s": FT },
  data: { b: 1 / 8, B: 1, kB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12, KiB: 1024, MiB: 1024 ** 2, GiB: 1024 ** 3, TiB: 1024 ** 4 },
  time: { ms: 1e-3, s: 1, min: 60, h: 3600, d: 86400, wk: 604800, mo: 2629746, yr: 31556952 },
  pressure: { Pa: 1, kPa: 1e3, bar: 1e5, atm: 101325, psi: LB * 9.80665 / (IN * IN), mmHg: 133.322387415, inHg: 3386.389 },
  energy: { J: 1, kJ: 1e3, cal: 4.184, kcal: 4184, Wh: 3600, kWh: 3.6e6, BTU: 1055.05585262, eV: 1.602176634e-19 },
};

export const TEMPERATURE_UNITS = ["C", "F", "K"] as const;
type Temp = (typeof TEMPERATURE_UNITS)[number];

function toKelvin(v: number, u: Temp) {
  return u === "C" ? v + 273.15 : u === "F" ? ((v - 32) * 5) / 9 + 273.15 : v;
}
function fromKelvin(k: number, u: Temp) {
  return u === "C" ? k - 273.15 : u === "F" ? ((k - 273.15) * 9) / 5 + 32 : k;
}

export function unitsOf(cat: UnitCategory): string[] {
  return cat === "temperature" ? [...TEMPERATURE_UNITS] : Object.keys(UNITS[cat]);
}

export function convertUnit(cat: UnitCategory, value: number, from: string, to: string): number {
  if (cat === "temperature") return fromKelvin(toKelvin(value, from as Temp), to as Temp);
  const t = UNITS[cat];
  if (!(from in t) || !(to in t)) return NaN;
  return (value * t[from]) / t[to];
}

/** Shows a converted value with sensible precision (up to 10 significant digits, no float noise). */
export function tidyNumber(x: number): string {
  if (!Number.isFinite(x)) return "—";
  if (x === 0) return "0";
  const a = Math.abs(x);
  if (a >= 1e15 || a < 1e-6) return x.toExponential(6).replace(/\.?0+e/, "e");
  return String(Number(x.toPrecision(10)));
}
