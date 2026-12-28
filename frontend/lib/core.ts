export const names: Record<string, string> = {
  home: "Home",
  farms: "My farms",
  satellite: "Satellite",
  doctor: "Crop Doctor",
  weather: "Weather",
  tasks: "Calendar",
  season: "Crop cycles",
  soil: "Soil tests",
  irrigation: "Irrigation",
  harvest: "Harvest",
  market: "Market prices",
  finance: "Finance",
  inventory: "Inventory",
  equipment: "Machinery",
  livestock: "Livestock",
  sensors: "Sensors",
  reports: "Reports",
  copilot: "AI assistant",
  community: "Community",
  listing: "Marketplace",
  expert: "Expert help",
  settings: "Profile",
  notifications: "Alerts",
  observation: "Observation",
  field: "Field",
  farm: "Farm",
  note: "Note",
  watch: "Price alert",
};
export const routes = Object.keys(names).slice(0, 23);
export type Point = [number, number];
export type Prefs = Record<string, string>;
export type User = {
  id: string;
  name: string;
  email: string;
  prefs: Prefs;
  verified: boolean;
  reviewer: boolean;
  experts: boolean;
  sessions: number[];
};
export type Config = {
  signedIn: boolean;
  ai: boolean;
  gemini: boolean;
  ollama: boolean;
  google: string;
  googleMaps: string;
  googleWeather: boolean;
  weatherapi: boolean;
  geocoding: boolean;
  phone: boolean;
  satellite: boolean;
  market: boolean;
  tiles: string;
  credit: string;
  localmail: boolean;
  mqtt: boolean;
};
export type Analysis = {
  source: string;
  finding: string;
  cause?: string;
  detail: string;
  green: number;
  confidence?: number | null;
  care?: string;
  prevention?: string;
  questions?: string[];
  alternatives?: string[];
};
export type Data = {
  name: string;
  pin?: Point;
  points?: Point[];
  method?: string;
  area?: number;
  perimeter?: number;
  crop?: string;
  date?: string;
  done?: boolean;
  image?: boolean;
  analysis?: Analysis;
  notes?: string;
  location?: string;
  amount?: number;
  status?: string;
  repeat?: string;
  answer?: string;
  source?: string;
  box?: number[];
  [key: string]: unknown;
};
export type Item = {
  id: string;
  kind: string;
  parent: string | null;
  version: number;
  data: Data;
  stamp: number;
};
export type Weather = {
  source: "Google Weather" | "WeatherAPI.com" | "Open-Meteo";
  timezone: string;
  fallback?: boolean;
  current: {
    temperature_2m: number;
    relative_humidity_2m: number;
    wind_speed_10m: number;
    apparent_temperature: number;
    time: string;
    precipitation: number;
    weather_code: number;
    condition?: string;
  };
  daily: {
    time: string[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_sum: number[];
    precipitation_probability_max: number[];
    uv_index_max: (number | null)[];
  };
  hourly: {
    time: string[];
    temperature_2m: number[];
    precipitation_probability: number[];
  };
  checked: number;
  stale?: boolean;
};
export const languages: Prefs = {
  en: "English",
  te: "తెలుగు",
  hi: "हिन्दी",
  ta: "தமிழ்",
};
export const units: Record<string, number> = {
  acres: 4046.8564224,
  ha: 10000,
  "m²": 1,
  "ft²": 0.09290304,
  cents: 40.468564224,
};
export function areaLabel(n = 0, u = "acres") {
  return (
    (n / (units[u] || 1)).toLocaleString("en-IN", {
      maximumFractionDigits: 4,
    }) +
    " " +
    u
  );
}
export const money = (n: number) =>
  n.toLocaleString("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  });
export function today(delta = 0) {
  return new Date(Date.now() + 19800000 + 86400000 * delta)
    .toISOString()
    .slice(0, 10);
}
export function net(price: number, kg: number, cost: number) {
  return (price * kg) / 100 - cost;
}
export function litres(area: number, depth: number, rain: number) {
  return Math.max(0, depth - rain) * area;
}
export const num = (a: unknown) => Number(a) || 0;
export const error = (e: unknown) =>
  e instanceof Error ? e.message : "Operation failed. Please retry.";
export class ApiError extends Error {
  constructor(
    message: string,
    public code: number,
  ) {
    super(message);
  }
}
export async function api<T = unknown>(
  path: string,
  body?: unknown,
  method?: string,
): Promise<T> {
  const isForm = body instanceof FormData;
  const r = await fetch("/api/" + path, {
    method: method || (body ? "POST" : "GET"),
    body: isForm ? body : body ? JSON.stringify(body) : undefined,
    headers: {
      "X-FarmMate": "1",
      ...(!isForm && body ? { "Content-Type": "application/json" } : {}),
    },
    signal: AbortSignal.timeout(115000),
  });
  const obj = await r.json().catch(() => null);
  if (!r.ok || !obj)
    throw new ApiError(
      typeof obj?.detail === "string"
        ? obj.detail
        : "Request failed (" +
            r.status +
            "). Check the connection and try again.",
      r.status,
    );
  return obj;
}
export async function allRecords() {
  const rows: Item[] = [];
  for (;;) {
    const page = await api<Item[]>("records?offset=" + rows.length);
    rows.push(...page);
    if (page.length < 250) return rows;
  }
}
export function download(data: string, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([data], {
      type: name.endsWith("csv")
        ? "text/csv;charset=utf-8"
        : "application/json",
    }),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export function csv(rows: Item[]) {
  const quote = (v: unknown) => {
    const s = typeof v === "object" ? JSON.stringify(v) : String(v ?? "");
    return (
      '"' + (/^[\s]*[=+@-]/.test(s) ? "'" : "") + s.replaceAll('"', '""') + '"'
    );
  };
  const keys = [...new Set(rows.flatMap((x) => Object.keys(x.data)))].filter(
    (x) => !["token_hash", "nonce"].includes(x),
  );
  return (
    "\ufeff" +
    [
      ["id", "type", "parent", ...keys],
      ...rows.map((x) => [
        x.id,
        x.kind,
        x.parent,
        ...keys.map((k) => x.data[k]),
      ]),
    ]
      .map((r) => r.map(quote).join(","))
      .join("\r\n")
  );
}
export function blank(kind: string, parent: string | null = null): Item {
  return {
    id: crypto.randomUUID(),
    parent,
    version: 0,
    stamp: 0,
    kind,
    data: { name: "", date: today() },
  };
}
export type Ctx = {
  user: User;
  config: Config;
  items: Item[];
  rows: Item[];
  fields: Item[];
  farms: Item[];
  field?: Item;
  farm?: Item;
  point?: Point;
  weather?: Weather;
  weatherError: string;
  weatherReload: () => void;
  offline: boolean;
  alerts: string[];
  go: (id: string) => void;
  edit: (item: Item | null) => void;
  select: (id: string) => void;
  mutate: (x: Item) => Promise<void>;
  remove: (x: Item) => Promise<void>;
  refresh: () => Promise<void>;
  signout: () => void;
  notify: (s: string) => void;
  t: (k: string) => string;
};
export const specs: Record<string, string> = {
  tasks:
    "priority|Priority|Normal,High,Low;activity|Activity|Inspection,Irrigation,Sowing,Harvest,Fertilizer,Maintenance,Vaccination,Other;repeat|Repeat|Once,Daily,Weekly,Monthly",
  note: "cycle|Season",
  season:
    "crop|Crop;variety|Variety;stage|Growth stage|Sowing,Germination,Vegetative,Flowering,Fruiting,Harvest;harvest|Expected harvest|date;expected|Expected yield (kg)|number",
  soil: "ph|Soil pH|number;n|Nitrogen|number;p|Phosphorus|number;k|Potassium|number;unit|NPK unit|kg/ha,mg/kg,ppm;texture|Soil texture;moisture|Moisture (%)|number;organic|Organic matter (% )|number;feed|Fertilizer applied;lab|Lab record",
  irrigation:
    "amount|Applied water (L)|number;depth|Target depth (mm)|number;rain|Effective rain (mm)|number;flow|Flow (L per min)|number;budget|Available water (L)|number;mode|Method|Drip,Flood,Sprinkler,Other",
  finance:
    "type|Transaction|Expense,Income;amount|Amount (₹)|number;category|Category|Seeds,Fertilizer,Labour,Water,Transport,Equipment,Electricity,Fuel,Sales,Other",
  harvest:
    "crop|Crop;quantity|Actual harvest (kg)|number;expected|Predicted (kg)|number;waste|Waste (kg)|number;price|Quote (₹ per kg)|number;grade|Grade;storage|Storage",
  inventory:
    "type|Type|Seed,Fertilizer,Feed,Tools,Parts,Other;stock|Current stock|number;unit|Unit|kg,L,units,packets;threshold|Low stock below|number;expiry|Expiry|date;cost|Purchase cost (₹)|number",
  equipment:
    "hours|Operating hours|number;fuel|Fuel (L)|number;service|Next service|date;repair|Repair notes",
  livestock:
    "type|Animal|Cow,Buffalo,Sheep,Goat,Poultry,Other;tag|Tag or breed;weight|Weight (kg)|number;feed|Feed;milk|Milk (L)|number;vaccination|Vaccination due|date;breeding|Breeding record;health|Health notes",
  sensors:
    "moisture|Moisture (%)|number;temperature|Temperature (°C)|number;flow|Water flow (L/min)|number;solar|Solar energy (kWh)|number;battery|Battery (%)|number;runtime|Pump (min)|number",
  observation:
    "crop|Crop;cycle|Crop cycle;follow|Follow-up|date;outcome|Outcome",
  watch: "market|Market;threshold|Target (₹ per quintal)|number",
};
export const labels: Prefs = {
  tasks: "task",
  season: "crop cycle",
  soil: "soil test",
  irrigation: "irrigation",
  harvest: "harvest",
  finance: "transaction",
  inventory: "stock item",
  livestock: "animal",
  equipment: "machine",
  sensors: "reading",
  watch: "price alert",
  note: "note",
  observation: "observation",
  farm: "farm",
  field: "field",
};
export function stats(rows: Item[]) {
  const total = (income: boolean) =>
    rows
      .filter(
        (x) => x.kind === "finance" && (x.data.type === "Income") === income,
      )
      .reduce((s, x) => s + num(x.data.amount), 0);
  return {
    income: total(true),
    expense: total(false),
    tasks: rows
      .filter((x) => x.kind === "tasks" && !x.data.done)
      .sort((a, b) => String(a.data.date).localeCompare(String(b.data.date))),
  };
}

export function nextDue(day: string, repeat: string) {
  const date = new Date(day + "T12:00:00Z");
  if (repeat === "Monthly") {
    const d = date.getUTCDate();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + 2);
    date.setUTCDate(0);
    date.setUTCDate(Math.min(d, date.getUTCDate()));
  } else date.setUTCDate(date.getUTCDate() + (repeat === "Weekly" ? 7 : 1));
  return date.toISOString().slice(0, 10);
}
export function seasonData(rows: Item[]) {
  const seasons = Array.from(
    new Set(rows.filter((i) => i.data.cycle).map((i) => String(i.data.cycle))),
  );
  return seasons.sort().map((name) => {
    const inSeason = rows.filter((i) => i.data.cycle === name);
    const { income, expense } = stats(inSeason);
    const actual = inSeason
      .filter((i) => i.kind === "harvest")
      .reduce((s, x) => s + num(x.data.quantity), 0);
    return { name, income, expense, actual, net: income - expense };
  });
}
