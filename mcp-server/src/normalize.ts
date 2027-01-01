import { FUEL_WORDS, FUEL_WORDS_BY_COUNTRY } from "./fuel-words.js";
/**
 * Название страны → ISO-код до проверки схемы инструмента.
 *
 * Схемы требуют ISO 3166-1 alpha-2, но модели и боты то и дело присылают названия
 * («Armenia», «Турция», «Deutschland»): вызов падал «Input validation error» (журнал
 * MCP, 13.10.2026), хотя страна понятна. Чиним на входе для всех клиентов сразу —
 * Claude, ChatGPT, бот, сторонние агенты. Код остаётся кодом; непонятное не трогаем,
 * пусть схема скажет, что не так.
 */
const LOCALES = ["en", "ru", "de", "fr", "es", "pt", "tr", "it", "uk"];

// Ходовые имена, которых нет в CLDR (там «Türkiye», «Czechia»…).
const ALIASES: Record<string, string> = {
  turkey: "TR", turkiye: "TR", "czech republic": "CZ", holland: "NL", uk: "GB", england: "GB",
  britain: "GB", "great britain": "GB", usa: "US", america: "US", "south korea": "KR",
  macedonia: "MK", "north macedonia": "MK", russia: "RU", россия: "RU", рф: "RU",
};

let names: Map<string, string> | null = null;

function nameIndex(): Map<string, string> {
  if (names) return names;
  names = new Map(Object.entries(ALIASES));
  const A = "A".charCodeAt(0);
  for (const locale of LOCALES) {
    let display: Intl.DisplayNames;
    try {
      display = new Intl.DisplayNames([locale], { type: "region" });
    } catch {
      continue;
    }
    for (let i = 0; i < 26; i++) {
      for (let j = 0; j < 26; j++) {
        const code = String.fromCharCode(A + i, A + j);
        // Устаревшие коды (DD, SU, YU, BU) ICU называет как нынешние: «Germany» → DD.
        // Берём только канонические, иначе Германия превращалась бы в ГДР.
        if (new Intl.Locale(`und-${code}`).region !== code || code === "ZZ" || code === "EU") continue;
        const name = display.of(code);
        if (name && name !== code && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), code);
      }
    }
  }
  return names;
}

/** Двухбуквенные «коды», которых нет в ISO: UK и EL (так Греция зовётся в ЕС). */
const NON_ISO_CODES: Record<string, string> = { UK: "GB", EL: "GR" };

function toIso2(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const v = value.trim();
  if (/^[A-Za-z]{2}$/.test(v)) return NON_ISO_CODES[v.toUpperCase()] ?? v.toUpperCase();
  return nameIndex().get(v.toLowerCase()) ?? value;
}

/** Аргументы-страны у всех инструментов. from/to — только у сравнения продуктов: у валют и праздников это не страны. */
const COUNTRY_KEYS = ["country", "country_code", "passport", "destination", "residence", "plates"];
const COUNTRY_LIST_KEYS = ["country_codes", "countries", "passports"];
const FROM_TO_COUNTRY_TOOLS = new Set(["compare_food_prices"]);

export function normalizeCountryArgs(tool: string, args: Record<string, unknown>): void {
  for (const key of COUNTRY_KEYS) {
    if (key in args) args[key] = toIso2(args[key]);
  }
  for (const key of COUNTRY_LIST_KEYS) {
    const v = args[key];
    // passports — строка «DE,RU» в схеме, но имя во множественном числе: агенты шлют ["DE"] (29.11).
    // countries у get_route_visa_rules — тоже строка «AR,CL»: массив давал ошибку проверки (15.12).
    const asString = key === "passports" || (key === "countries" && tool === "get_route_visa_rules");
    if (Array.isArray(v)) args[key] = asString ? v.map(toIso2).join(",") : v.map(toIso2);
    else if (typeof v === "string") args[key] = v.split(/\s*[,;]\s*/).map((p) => toIso2(p)).join(",");
  }
  if (FROM_TO_COUNTRY_TOOLS.has(tool)) {
    for (const key of ["from", "to"]) {
      if (key in args) args[key] = toIso2(args[key]);
    }
  }
}

/**
 * Имена и значения аргументов, которые агенты угадывают вместо наших. Python-агент 23–24.11.2026
 * (журнал MCP) каждый день повторял одно и то же: countries, fuel, from_currency, «petrol»,
 * «Europe», «Exhibition» — и не получал ответа. 25.11: places вместо waypoints, amount строкой «100». Каноническое имя, если пришло, главнее синонима.
 */
const ARG_ALIASES: Record<string, Record<string, string>> = {
  compare_fuel_prices: { countries: "country_codes", country: "country_codes", country_code: "country_codes", fuel: "fuel_type" },
  find_cheapest_fuel: { fuel: "fuel_type" },
  // 30.11: {"base":"NZD","target":"AUD"}; 02.12: base_currency/target_currency (python-агент).
  get_currency_rate: {
    from_currency: "from", to_currency: "to", base: "from", target: "to", base_currency: "from", target_currency: "to",
    // 02.12: {"currency":"EUR"} — одна валюта; to подставит сам инструмент.
    currency: "from", source_currency: "from", quote: "to", quote_currency: "to",
  },
  plan_road_trip: { places: "waypoints" },
  // 25–26.11: {"country":"JP"} / {"country":"CY"} в справке по стране, query в новостях.
  search_stories: { query: "search", q: "search" },
  // «motorin», «nafta»: слово человека о топливе — в fuel.
  get_fuel_prices: { country: "country_code", fuel_type: "fuel", fuel_name: "fuel" },
  // 15.12: country_code, как у остальных инструментов, — фильтр молча терялся, шли события всего мира.
  list_events: { country_code: "country" },
  ...Object.fromEntries(
    // 15.12: {"country":"Türkiye"} в get_fuel_prices молча терялся — отдавался список всех стран.
    ["get_country_travel_brief", "get_country_travel_weather", "get_country_food_prices", "get_toll_rates",
      "get_holidays", "get_travel_hazards", "get_power_plugs", "get_customs_rules",
      "get_city_travel_weather", "find_ferries"].map((t) => [t, { country: "country_code" }]),
  ),
};
/** Категории новостей словами агента («Law & Regulations», «safety») → наши; непонятная отбрасывается, ищет search. */
const STORY_CATEGORY_ALIASES: Record<string, string> = {
  legal: "law", regulation: "law", regulations: "law", rules: "law", laws: "law", bans: "ban", banned: "ban",
  accident: "incident", accidents: "incident", incidents: "incident", crime: "incident", theft: "incident",
  business: "industry", market: "industry", sales: "industry", news: "industry", build: "builds", conversion: "builds",
  conversions: "builds", diy: "builds", reviews: "review", test: "review", festivals: "festival", exhibition: "expo",
  exhibitions: "expo", show: "expo", fair: "expo", openings: "opening", closure: "closing", closures: "closing",
  travel: "lifestyle", stories: "lifestyle",
};
const STORY_CATEGORIES = new Set(["law", "ban", "opening", "closing", "incident", "industry", "lifestyle", "builds", "festival", "expo", "review", "other"]);
const FUEL_ALIASES: Record<string, string> = {
  gas: "gasoline",
  // diesel_regular в данных нет ни у одной страны (04.12: compare_fuel_prices по 8 странам → «нет данных»).
  diesel_regular: "diesel", regular_diesel: "diesel",
};

/**
 * Слово местного («motorin», «солярка», «nafta») → ключ цены. Слово с разным смыслом решает страна;
 * страны противоречат друг другу (nafta в AR и CZ) — не угадываем, отвечает схема.
 */
function fuelWord(value: string, countries: string[]): string {
  const v = slug(value);
  if (FUEL_ALIASES[v] && !countries.length) return FUEL_ALIASES[v];
  const word = value.normalize("NFD").replace(/\p{Mn}+/gu, "").normalize("NFC").toLowerCase().replace(/ı/g, "i").replace(/[\s_-]+/g, " ").trim();
  const local = new Set(countries.map((c) => FUEL_WORDS_BY_COUNTRY[String(toIso2(c)).toUpperCase()]?.[word] ?? "").filter(Boolean));
  if (local.size === 1) return [...local][0];
  if (local.size > 1) return v;
  return FUEL_ALIASES[v] ?? FUEL_WORDS[word] ?? v;
}
const FUEL_TOOLS = new Set(["compare_fuel_prices", "find_cheapest_fuel"]);
const REGION_TOOLS = new Set(["find_cheapest_fuel", "rank_food_prices", "list_best_weather_countries"]);
const EVENT_TYPE_ALIASES: Record<string, string> = {
  exhibition: "expo", exhibitions: "expo", expos: "expo", fair: "expo", trade_show: "expo", show: "expo",
  festivals: "festival", forums: "forum", meetups: "meetup", meet_up: "meetup", road_trip: "roadtrip", roadtrips: "roadtrip",
};

/** Время события словами агента; «cancelled» сюда не сводим — отменённых в выдаче нет, пусть скажет схема. */
const EVENT_STATUS_ALIASES: Record<string, string> = {
  future: "upcoming", next: "upcoming", planned: "upcoming", scheduled: "upcoming",
  current: "ongoing", active: "ongoing", now: "ongoing", live: "ongoing", in_progress: "ongoing",
  finished: "past", completed: "past", ended: "past", previous: "past", any: "all",
};

const slug = (v: string): string => v.trim().toLowerCase().replace(/[\s-]+/g, "_");

/**
 * Прогон сценариев 28.11.2026: отказ валидации при понятном смысле — порядок «desc»,
 * bbox «22, 36, 27, 40» с пробелами, дата «10.06.2027», маршрут одной строкой
 * «Munich to Venice», дата в from таможни (журнал: python-агент, PL, 20 вызовов в ноябре).
 */
const ORDER_ALIASES: Record<string, string> = {
  asc: "cheapest", ascending: "cheapest", cheap: "cheapest", lowest: "cheapest", low: "cheapest",
  desc: "most_expensive", descending: "most_expensive", expensive: "most_expensive",
  highest: "most_expensive", high: "most_expensive", priciest: "most_expensive",
};
const ORDER_TOOLS = new Set(["rank_food_prices"]);
const BBOX_TOOLS = new Set(["get_active_fires", "find_ferries"]);
const WAYPOINT_TOOLS = new Set(["plan_road_trip", "estimate_route_tolls"]);
const DATE_KEYS: Record<string, string[]> = { plan_road_trip: ["start_date"], get_holidays: ["from", "to"] };

/** «10.06.2027» / «10/06/2027» (день первым, как пишут в Европе) → «2027-06-10»; ISO не трогаем. */
function toIsoDate(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const v = value.trim();
  const iso = v.match(/^(\d{4}-\d{2}-\d{2})T/);
  if (iso) return iso[1];
  const m = v.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);
  if (!m || Number(m[2]) > 12) return value;
  return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

/** «Munich to Venice», «Munich → Venice», «Munich; Venice» → список. Запятая — нет: «Bolzano, Italy». */
function splitWaypoints(value: string): string[] {
  return value.split(/\s+(?:to|→|->|–|—)\s+|\s*;\s*|\s*→\s*/i).map((p) => p.trim()).filter(Boolean);
}

export function normalizeArgAliases(tool: string, args: Record<string, unknown>): void {
  for (const [alias, name] of Object.entries(ARG_ALIASES[tool] ?? {})) {
    if (alias in args) {
      if (!(name in args)) args[name] = args[alias];
      delete args[alias];
    }
  }
  if (tool === "compare_fuel_prices" && typeof args.country_codes === "string") {
    args.country_codes = args.country_codes.split(/\s*[,;]\s*/).filter(Boolean);
  }
  if (FUEL_TOOLS.has(tool) && typeof args.fuel_type === "string") {
    const countries = Array.isArray(args.country_codes) ? args.country_codes.filter((c): c is string => typeof c === "string") : [];
    args.fuel_type = fuelWord(args.fuel_type, countries);
  }
  if (REGION_TOOLS.has(tool) && typeof args.region === "string") {
    // «western_europe», «southern_europe» и т. п. (python-агент, 29.11) — во всех трёх инструментах есть europe.
    // 30.11: «balkans», «australia» — части регионов и страны-континенты. 01.12: «worldwide».
    // find_cheapest_fuel знает подрегионы Европы списком стран — их не сводим к europe.
    const v = slug(args.region);
    const sub = tool === "find_cheapest_fuel" && /^(western|eastern|northern|southern|central)_europe$|^(balkans|scandinavia|nordics|western_balkans)$/.test(v);
    args.region = sub ? (v === "nordics" ? "scandinavia" : v === "western_balkans" ? "balkans" : v)
      : /^(western|eastern|northern|southern|central)_europe$|^(eu|balkans|scandinavia|nordics|baltics|iberia)$/.test(v) ? "europe"
      : /^(australia|new_zealand|australasia)$/.test(v) ? "oceania"
      : /^(worldwide|global|all|any)$/.test(v) ? "world"
      : v;
  }
  if (tool === "get_currency_rate" && typeof args.amount === "string" && /^\s*\d+([.,]\d+)?\s*$/.test(args.amount)) {
    args.amount = Number(args.amount.trim().replace(",", "."));
  }
  if (tool === "list_events" && typeof args.type === "string") {
    const v = slug(args.type);
    args.type = EVENT_TYPE_ALIASES[v] ?? v;
  }
  if (tool === "list_events" && typeof args.status === "string") {
    const v = slug(args.status);
    args.status = EVENT_STATUS_ALIASES[v] ?? v;
  }
  if (tool === "search_stories" && typeof args.category === "string") {
    const words = slug(args.category).split(/[^a-z]+/).filter(Boolean);
    const found = words.map((w) => (STORY_CATEGORIES.has(w) ? w : STORY_CATEGORY_ALIASES[w])).find(Boolean);
    if (found) args.category = found;
    else delete args.category;
  }
  if (ORDER_TOOLS.has(tool) && typeof args.order === "string") {
    const v = slug(args.order);
    args.order = ORDER_ALIASES[v] ?? v;
  }
  if (BBOX_TOOLS.has(tool) && typeof args.bbox === "string") args.bbox = args.bbox.replace(/\s+/g, "");
  if (WAYPOINT_TOOLS.has(tool) && typeof args.waypoints === "string") args.waypoints = splitWaypoints(args.waypoints);
  for (const key of DATE_KEYS[tool] ?? []) {
    if (key in args) args[key] = toIsoDate(args[key]);
  }
  // from у таможни — страна, откуда едем, и он необязателен: дату вместо страны просто отбрасываем.
  if (tool === "get_customs_rules" && typeof args.from === "string" && /^\d{4}-\d{2}-\d{2}/.test(args.from)) {
    delete args.from;
  }
}

/**
 * compare_fuel_prices с fuel_type «all» по одной стране (python-агент, 14.12.2026: IT) — это вопрос
 * «все цены страны», на него отвечает get_fuel_prices. Для нескольких стран «all» не трогаем:
 * сравнение идёт по одному виду, и отказ со списком видов честнее, чем молча подставить дизель.
 */
function allFuelsOfOneCountry(params: { name: string; arguments: Record<string, unknown> }): void {
  const a = params.arguments;
  if (params.name !== "compare_fuel_prices" || typeof a.fuel_type !== "string" || !/^(all|any|all_types|all_fuels|every)$/.test(a.fuel_type)) return;
  if (!Array.isArray(a.country_codes) || a.country_codes.length !== 1 || typeof a.country_codes[0] !== "string") return;
  params.name = "get_fuel_prices";
  params.arguments = { country_code: a.country_codes[0], ...(typeof a.locale === "string" ? { locale: a.locale } : {}), ...(typeof a.currency === "string" ? { currency: a.currency } : {}) };
}

/** Применить к телу запроса (одиночный JSON-RPC или пачка) до того, как SDK проверит схему. */
export function normalizeToolCallBody(body: unknown): void {
  for (const message of Array.isArray(body) ? body : [body]) {
    const m = message as { method?: unknown; params?: { name?: unknown; arguments?: unknown } } | null;
    if (m?.method !== "tools/call" || typeof m.params?.name !== "string") continue;
    const args = m.params.arguments;
    if (args && typeof args === "object" && !Array.isArray(args)) {
      normalizeArgAliases(m.params.name, args as Record<string, unknown>);
      normalizeCountryArgs(m.params.name, args as Record<string, unknown>);
      allFuelsOfOneCountry(m.params as { name: string; arguments: Record<string, unknown> });
    }
  }
}
