import { z } from "zod";
import { apiGet } from "../client.js";
import { countryRef } from "../countries.js";
import { SITE } from "../ui/bridge.js";

const ConvertedSchema = z
  .object({
    currency: z.string(),
    unit: z.string(),
    prices: z.record(z.string(), z.number().nullable()),
    prices_per_liter: z.record(z.string(), z.number().nullable()).optional(),
  })
  .nullable()
  .optional();

const FuelCountrySchema = z.object({
  country_code: z.string(),
  country_name: z.string(),
  region: z.string().nullable().optional(),
  country_name_localized: z.string().optional(),
  converted: ConvertedSchema,
  currency: z.string(),
  // Валюта каждого грейда: страновая currency — валюта первой строки, а в Венесуэле
  // дизель в USD, бензин в VES. Без этой карты 428 VES считались как 428 USD.
  currencies: z.record(z.string(), z.string()).optional(),
  unit: z.string(),
  // Единица каждого грейда: страновая unit — запасная. В Колумбии страна «liter», а бензин
  // и дизель за галлон; газ бывает за kg или m3. Без этой карты цена за галлон шла как литровая.
  units: z.record(z.string(), z.string()).optional(),
  prices: z
    .record(z.string(), z.number().nullable())
    .optional(),
  // Что написано на колонке и перевод на язык запроса. У пустого набора PHP отдаёт {}.
  fuel_names: z
    .record(z.string(), z.object({ name: z.string(), translation: z.string(), octane: z.number().nullable().optional() }))
    .optional(),
  // Какие ключи цен значит слово из запроса fuel в этой стране, лучшее первым.
  fuel_match: z.array(z.string()).optional(),
  fetched_at: z.string().nullable().optional(),
  sources: z.array(z.string()).optional(),
  dual_pricing: z.lazy(() => DualPricingSchema),
  // Цены по регионам (ISO 3166-2, напр. US-CA, RU-VGG) — только у стран, где они опубликованы.
  // Одна форма для всех стран: штаты США и субъекты РФ отдаются одинаково.
  subdivisions: z
    .array(
      z.object({
        code: z.string(),
        name: z.string(),
        slug: z.string().nullable().optional(),
        // Название на 7 языках и на языке запроса (locale).
        names: z.record(z.string(), z.string()).or(z.array(z.string())).optional(),
        name_localized: z.string().optional(),
        // Страница региона на openvan.camp.
        url: z.string().nullable().optional(),
        prices: z.record(z.string(), z.number()),
        // Изменение за неделю, %; null — неизвестно.
        changes: z.record(z.string(), z.number().nullable()).optional(),
        // Совпадение с region/city из запроса: оценка 0–100 и город, по которому найден регион.
        match: z.object({ score: z.number(), city: z.string().nullable() }).optional(),
        // Цены в валюте пользователя (currency запроса), посчитанные сайтом.
        converted: ConvertedSchema,
        currency: z.string(),
        unit: z.string(),
        sources: z.array(z.string()).optional(),
        fetched_at: z.string().nullable().optional(),
        // Дата самой цены у источника (AAA «Price as of», неделя EIA), YYYY-MM-DD.
        price_date: z.string().nullable().optional(),
        // Метро-области внутри штата (AAA), второй уровень.
        metros: z
          .array(
            z.object({
              code: z.string(),
              name: z.string(),
              // Имя из единой базы мест сайта на 7 языках (en/ru/de/fr/es/pt/tr) и исходное имя AAA.
              names: z.record(z.string(), z.string()).optional(),
              source_name: z.string().optional(),
              prices: z.record(z.string(), z.number()),
              price_date: z.string().nullable().optional(),
              converted: ConvertedSchema,
            })
          )
          .optional(),
      })
    )
    .optional(),
});

// Цены для местных и для туристов (DualFuelPricing на сайте): основные prices — цена туриста,
// здесь — внутренние тарифы и квоты с правилом доступа (тексты en/ru/…).
const LocalizedText = z.record(z.string(), z.string()).nullable().optional();
const DualPricingSchema = z
  .object({
    default: z.string().optional(),
    tourist_rule: LocalizedText,
    local_prices: z.array(
      z.object({
        fuel_type: z.string(),
        price: z.number(),
        currency: z.string(),
        unit: z.string().optional(),
        price_eur: z.number().nullable().optional(),
        rule: LocalizedText,
      })
    ),
    sources: z.array(z.string()).optional(),
  })
  .optional();

const FuelResponseSchema = z.object({
  success: z.boolean().optional(),
  data: z.record(z.string(), FuelCountrySchema),
});

const RatesResponseSchema = z.object({
  rates: z.record(z.string(), z.number()),
  updated_at: z.string().optional(),
  meta: z.object({ updated_at: z.string().optional() }).passthrough().optional(),
});

type FuelCountry = z.infer<typeof FuelCountrySchema>;

/** Валюта конкретного грейда, со страновой как запасной. */
function currencyOf(c: FuelCountry, fuelType: string): string {
  return c.currencies?.[fuelType] ?? c.currency;
}

/** Единица конкретного грейда (liter, gallon, imperial_gallon, kg, m3), со страновой как запасной. */
function unitOf(c: FuelCountry, fuelType: string): string {
  return c.units?.[fuelType] ?? c.unit;
}

/** Марки с ценой. Старый ключ premium повторяет gasoline_premium: второй строкой без названия его не показываем. */
function pricedTypes(c: FuelCountry): FuelType[] {
  return FUEL_TYPES.filter((ft) => c.prices?.[ft] != null && !(ft === "premium" && c.prices?.gasoline_premium != null));
}

/** Название с колонки и перевод для карточки; у старого ответа сайта их нет. */
function namesOf(c: FuelCountry, fuelType: string) {
  const n = c.fuel_names?.[fuelType];
  return n ? { local_name: n.name, translation: n.translation, octane: n.octane ?? null } : {};
}

/** «Motorin = Diesel»; одно слово, если на колонке то же самое. */
function pumpLabel(c: FuelCountry, fuelType: string): string {
  const n = c.fuel_names?.[fuelType];
  if (!n) return "";
  return n.name.toLowerCase() === n.translation.toLowerCase() ? n.name : `${n.name} = ${n.translation}`;
}

/** «, at the pump: Motorin» для строки рейтинга. */
function atPump(c: FuelCountry, fuelType: string): string {
  const n = c.fuel_names?.[fuelType]?.name;
  return n ? `, at the pump: ${n}` : "";
}

export const FUEL_TYPES = [
  "gasoline_regular",
  "gasoline",
  "gasoline_premium",
  "gasoline_super",
  "diesel",
  "diesel_premium",
  "lpg",
  "cng",
  "e85",
  "kerosene",
  "premium",
] as const;

type FuelType = (typeof FUEL_TYPES)[number];

export const FUEL_TYPE_LABELS: Record<FuelType, string> = {
  gasoline_regular: "Gasoline regular",
  gasoline: "Gasoline",
  gasoline_premium: "Gasoline premium",
  gasoline_super: "Gasoline super",
  diesel: "Diesel",
  diesel_premium: "Diesel premium",
  lpg: "LPG",
  cng: "CNG",
  e85: "E85",
  kerosene: "Kerosene",
  premium: "Premium",
};

// ------------------------------------------------------------------
// Currency normalization (shared by compare_* and find_cheapest_*)
// ------------------------------------------------------------------

/**
 * Convert a price in local currency to EUR using openvan.camp currency rates.
 * Rates are quoted as "units of CCC per 1 EUR", so:
 *   price_eur = price_local / rate[CCC]
 *
 * Returns NaN if the currency isn't in the rates table — caller decides
 * whether to fall back to raw sort or drop the row.
 */
function toEur(
  priceLocal: number | null | undefined,
  currency: string,
  rates: Record<string, number>
): number {
  if (priceLocal == null) return NaN;
  const cc = currency.toUpperCase();
  if (cc === "EUR") return priceLocal;
  const rate = rates[cc];
  if (!rate || rate <= 0) return NaN;
  return priceLocal / rate;
}

/**
 * Liters per volume unit. Mirrors FuelGradeCatalog::literFactors() on the server.
 * The imperial gallon (Grenada, Cayman Islands…) is 20% larger than the US one.
 * kg and m3 (LPG/CNG in some countries) are not volume units and are absent.
 */
const LITERS_PER_UNIT: Record<string, number> = {
  liter: 1,
  gallon: 3.78541,
  imperial_gallon: 4.54609,
};

/** Whether the unit is a volume unit (price comparable per liter). */
function isVolumetric(unit: string): boolean {
  return LITERS_PER_UNIT[unit] !== undefined;
}

/**
 * Normalize an EUR price (expressed in the grade's native unit) to EUR per
 * liter, so gallon-priced and liter-priced countries can be sorted and
 * compared on the same scale. Returns NaN if the input is NaN or the unit is
 * not a volume unit (gas priced per kg or m3 cannot be compared per liter).
 */
function toEurPerLiter(priceEur: number, unit: string): number {
  if (isNaN(priceEur) || !isVolumetric(unit)) return NaN;
  return priceEur / LITERS_PER_UNIT[unit];
}

/**
 * Названия стран в списке цен — на языке ответа. В данных сайта встречаются сокращения («Bih», «UAE»),
 * а XN (Северный Кипр) и KU (Иракский Курдистан) — наши коды отдельных рынков топлива, у ICU их нет.
 */
const OWN_REGIONS: Record<string, Record<string, string>> = {
  XN: { en: "Northern Cyprus", ru: "Северный Кипр", de: "Nordzypern", fr: "Chypre du Nord", es: "Chipre del Norte", pt: "Chipre do Norte", tr: "Kuzey Kıbrıs" },
  KU: { en: "Iraqi Kurdistan", ru: "Иракский Курдистан", de: "Irakisch-Kurdistan", fr: "Kurdistan irakien", es: "Kurdistán iraquí", pt: "Curdistão iraquiano", tr: "Irak Kürdistanı" },
  XK: { en: "Kosovo", ru: "Косово", de: "Kosovo", fr: "Kosovo", es: "Kosovo", pt: "Kosovo", tr: "Kosova" },
};

export function fuelCountryName(code: string, fallback: string, locale = "en"): string {
  const own = OWN_REGIONS[code.toUpperCase()];
  if (own) return own[locale] ?? own.en;
  try {
    const name = new Intl.DisplayNames([locale], { type: "region" }).of(code.toUpperCase());
    if (name && name.toUpperCase() !== code.toUpperCase()) return name;
  } catch {
    // нестандартный код — оставляем название из данных
  }
  return fallback;
}

export async function fetchFuelAndRates(locale = "en") {
  const [fuelRaw, ratesRaw] = await Promise.all([
    apiGet("/api/fuel/prices", { locale }),
    apiGet("/api/currency/rates"),
  ]);
  const fuel = FuelResponseSchema.parse(fuelRaw);
  for (const c of Object.values(fuel.data)) {
    c.country_name = fuelCountryName(c.country_code, c.country_name, locale);
  }
  const rates = RatesResponseSchema.safeParse(ratesRaw);
  return {
    fuel,
    rates: rates.success ? rates.data.rates : {},
    ratesUpdatedAt: rates.success ? (rates.data.meta?.updated_at ?? rates.data.updated_at) : undefined,
  };
}

// ------------------------------------------------------------------
// Данные для карточки (structuredContent)
// ------------------------------------------------------------------

const SOURCE = "OpenVan.camp (CC BY 4.0)";

/** Курсы «единиц за 1 EUR» только для нужных карточке валют: она пересчитывает сама. */
function ratesFor(currencies: string[], rates: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = { EUR: 1 };
  for (const c of new Set([...currencies.map((x) => x.toUpperCase()), "USD"])) {
    if (rates[c]) out[c] = rates[c];
  }
  return out;
}

const finite = (v: number): number | null => (Number.isFinite(v) ? Math.round(v * 10000) / 10000 : null);

const SITE_LOCALES = ["en", "ru", "de", "fr", "es", "pt", "tr"];

async function fuelPageUrl(code?: string, locale?: string): Promise<string> {
  const lang = locale && SITE_LOCALES.includes(locale.toLowerCase()) ? locale.toLowerCase() : "en";
  const ref = code ? await countryRef(code) : null;
  return ref ? `${SITE}/${lang}/tools/fuel-prices/${ref.slug}` : `${SITE}/${lang}/tools/fuel-prices`;
}

// ------------------------------------------------------------------
// get_fuel_prices
// ------------------------------------------------------------------

export const getFuelPricesInput = {
  country_code: z
    .string()
    .length(2)
    .optional()
    .describe("ISO 3166-1 alpha-2 country code, e.g. DE. If omitted, returns all countries."),
  region: z
    .string()
    .min(2)
    .max(80)
    .optional()
    .describe(
      "A region, state or city inside a country that has regional prices (US states, Russian regions): its name in any language, a code (CA, US-CA, VGG) or a city in it (Volgograd, Los Angeles). Typos and Latin/Cyrillic spelling are fine. Returns only that region: prices, change over a week, price date, sources and the region page link."
    ),
  fuel: z
    .string()
    .min(1)
    .max(60)
    .optional()
    .describe(
      "The fuel as the user or a local calls it, in any language: a pump name (Motorin, Gazole, SP98, Nafta), an everyday word (солярка, mazot, otogaz) or an octane number (95). Needs country_code, because the meaning depends on the country: nafta is diesel in the Czech Republic and petrol in Argentina. The answer starts with the matching fuel."
    ),
  currency: z
    .string()
    .length(3)
    .optional()
    .describe("ISO 4217 code of the user's currency (EUR, USD, RUB…): regional prices are also shown in it, next to the local currency."),
};

export async function getFuelPrices({
  country_code,
  region,
  fuel,
  currency,
  locale,
}: {
  country_code?: string;
  region?: string;
  fuel?: string;
  currency?: string;
  locale?: string;
}) {
  if (region) return getRegionFuelPrices({ country_code, region, currency, locale });

  if (country_code) {
    const upper = country_code.toUpperCase();
    // Одна страна, компактно: регионы с одним названием на языке запроса, без цен городов
    // (их — по region); currency — пересчёт на сайте (converted). Ответ < 30k символов.
    let one: z.infer<typeof FuelResponseSchema> | null = null;
    try {
      one = FuelResponseSchema.parse(await apiGet("/api/fuel/prices", { country: upper, locale: locale ?? "en", currency: currency?.toUpperCase(), compact: 1 }));
    } catch {
      one = null;
    }
    // Отдельным запросом: непонятое слово (404) не должно прятать цены страны.
    let match: string[] = [];
    if (fuel && one) {
      try {
        match = FuelResponseSchema.parse(await apiGet("/api/fuel/prices", { country: upper, fuel, compact: 1 })).data[upper]?.fuel_match ?? [];
      } catch {
        match = [];
      }
    }
    const ratesRaw = RatesResponseSchema.safeParse(await apiGet("/api/currency/rates"));
    const rates = ratesRaw.success ? ratesRaw.data.rates : {};
    const entry = one?.data[upper];
    if (entry) entry.country_name = entry.country_name_localized ?? fuelCountryName(entry.country_code, entry.country_name, locale ?? "en");
    if (!entry) {
      return {
        content: [
          {
            type: "text" as const,
            text: `No fuel price data for country code "${upper}" (or unknown currency "${currency ?? ""}"). Use an ISO 3166-1 alpha-2 code, e.g. DE, US, RU.`,
          },
        ],
        isError: true,
      };
    }
    const grades = pricedTypes(entry).map((ft) => ({
      type: ft,
      price: entry.prices![ft] as number,
      currency: currencyOf(entry, ft),
      unit: unitOf(entry, ft),
      ...namesOf(entry, ft),
    }));
    return {
      content: [
        {
          type: "text" as const,
          text: (fuel ? fuelAnswer(entry, fuel, match, rates) + "\n\n" : "") + formatCountry(entry, rates),
        },
      ],
      structuredContent: {
        mode: "country",
        country: { code: entry.country_code, name: entry.country_name_localized ?? entry.country_name },
        local_currency: entry.currency,
        grades,
        ...(fuel ? { fuel_query: fuel, fuel_match: match } : {}),
        rates: ratesFor(grades.map((g) => g.currency), rates),
        updated_at: entry.fetched_at ?? null,
        sources: entry.sources ?? [],
        // Регионы и метро-области подписаны на языке пользователя (names[locale]), иначе английским именем.
        converted: entry.converted ?? null,
        subdivisions: (entry.subdivisions ?? []).map((s) => ({ ...s, name: s.name_localized ?? s.name })),
        dual_pricing: entry.dual_pricing ?? null,
        url: await fuelPageUrl(entry.country_code, locale),
        source: SOURCE,
      },
    };
  }

  // Слово без страны смысла не имеет: общий список и подсказка, а не отказ.
  const ask = fuel ? `What "${fuel}" means depends on the country: pass country_code together with fuel, e.g. country_code=TR, fuel=motorin.\n\n` : "";
  const { fuel: all, rates } = await fetchFuelAndRates(locale);
  const perLiter = (c: FuelCountry, ft: string) => finite(toEurPerLiter(toEur(c.prices?.[ft], currencyOf(c, ft), rates), unitOf(c, ft)));
  const overview = Object.values(all.data)
    .slice(0, 20)
    .map((c) => ({ code: c.country_code, name: c.country_name, diesel_eur_per_liter: perLiter(c, "diesel"), gasoline_eur_per_liter: perLiter(c, "gasoline") }));
  const summary = Object.values(all.data)
    .slice(0, 20)
    .map((c) => formatCountryRow(c, rates))
    .join("\n");
  return {
    content: [
      {
        type: "text" as const,
        text: `${ask}Fuel prices (showing 20 of ${Object.keys(all.data).length} countries, local units; ≈ EUR per liter in brackets):\n\n${summary}\n\nPass country_code to get detailed data for one country.`,
      },
    ],
    structuredContent: { mode: "overview", rows: overview, rates: ratesFor([], rates), url: await fuelPageUrl(undefined, locale), source: SOURCE },
  };
}

/** Цена в другой валюте по курсам «единиц за 1 EUR»; null — курса нет. */
function convertPrice(v: number, from: string, to: string, rates: Record<string, number>): number | null {
  const eur = toEur(v, from, rates);
  if (isNaN(eur)) return null;
  const t = to.toUpperCase();
  if (t === "EUR") return eur;
  return rates[t] ? eur * rates[t] : null;
}

/**
 * Цены одного региона (штат США, субъект РФ…) по названию, коду или городу: одна логика для всех
 * стран с региональными ценами. Поиск — на сайте (/api/fuel/prices?region=), с опечатками и транслитом.
 */
async function getRegionFuelPrices({
  country_code,
  region,
  currency,
  locale,
}: {
  country_code?: string;
  region: string;
  currency?: string;
  locale?: string;
}) {
  let raw: unknown;
  try {
    raw = await apiGet("/api/fuel/prices", { country: country_code?.toUpperCase(), region, locale: locale ?? "en", currency: currency?.toUpperCase(), compact: 1 });
  } catch {
    return {
      content: [{ type: "text" as const, text: `No region with fuel prices matches "${region}"${country_code ? ` in ${country_code.toUpperCase()}` : ""}. Check the spelling, or call get_fuel_prices with country_code only to see which regions have prices.` }],
      isError: true,
    };
  }
  const fuel = FuelResponseSchema.parse(raw);
  const ratesRaw = RatesResponseSchema.safeParse(await apiGet("/api/currency/rates"));
  const rates = ratesRaw.success ? ratesRaw.data.rates : {};
  // Несколько стран — берём ту, где совпадение лучше («California» — США, «Волгоград» — Россия).
  const entry = Object.values(fuel.data).sort(
    (a, b) => (b.subdivisions?.[0]?.match?.score ?? 0) - (a.subdivisions?.[0]?.match?.score ?? 0)
  )[0];
  if (entry) entry.country_name = entry.country_name_localized ?? fuelCountryName(entry.country_code, entry.country_name, locale ?? "en");
  const regions = entry?.subdivisions ?? [];
  if (!entry || regions.length === 0) {
    return { content: [{ type: "text" as const, text: `No region with fuel prices matches "${region}".` }], isError: true };
  }

  const user = currency?.toUpperCase();
  const lines: string[] = [];
  for (const s of regions.slice(0, 3)) {
    const name = s.name_localized ?? s.name;
    const via = s.match?.city ? ` (found by city: ${s.match.city})` : "";
    lines.push(`${name} (${s.code}), ${entry.country_name}${via}`);
    lines.push(`  Prices in ${s.currency}/${s.unit}${user && user !== s.currency ? `, ≈ ${user}` : ""}${s.currency !== "EUR" && !(user === "EUR" && s.unit === "liter") ? ", ≈ EUR/liter" : ""}; change over a week:`);
    for (const ft of FUEL_TYPES) {
      const v = s.prices[ft];
      if (v == null) continue;
      const parts = [`${v.toFixed(2)} ${s.currency}/${s.unit}`];
      const inUser = user && user !== s.currency ? convertPrice(v, s.currency, user, rates) : null;
      if (inUser != null) parts.push(`≈ ${inUser.toFixed(2)} ${user}/${s.unit}`);
      // EUR за литр — общая шкала для сравнения; не повторяем, если она уже показана как валюта человека.
      const eurL = (s.currency !== "EUR" || s.unit !== "liter") && !(user === "EUR" && s.unit === "liter") ? toEurPerLiter(toEur(v, s.currency, rates), s.unit) : NaN;
      if (!isNaN(eurL)) parts.push(`≈ ${eurL.toFixed(3)} EUR/liter`);
      const ch = s.changes?.[ft];
      const week = ch == null ? "n/a" : `${ch > 0 ? "+" : ""}${ch.toFixed(1)}%`;
      lines.push(`    ${FUEL_TYPE_LABELS[ft].padEnd(17)} ${parts.join("  ")}  (week: ${week})${pumpLabel(entry, ft) ? `  [at the pump: ${pumpLabel(entry, ft)}]` : ""}`);
    }
    if (s.price_date) lines.push(`  Price date at the source: ${s.price_date}`);
    if (s.sources?.length) lines.push(`  Sources: ${s.sources.join(", ")}`);
    if (s.metros?.length) lines.push(`  ${s.metros.length} city/metro prices in structuredContent.subdivisions[].metros`);
    if (s.url) lines.push(`  Page: ${s.url}`);
    lines.push("");
  }
  if (regions.length > 3) lines.push(`${regions.length - 3} more regions also match; give a more exact name.`);

  const grades = pricedTypes(entry).map((ft) => ({
    type: ft,
    price: entry.prices![ft] as number,
    currency: currencyOf(entry, ft),
    unit: unitOf(entry, ft),
    ...namesOf(entry, ft),
  }));

  return {
    content: [{ type: "text" as const, text: lines.join("\n").trim() }],
    structuredContent: {
      mode: "country",
      country: { code: entry.country_code, name: entry.country_name },
      local_currency: entry.currency,
      grades,
      rates: ratesFor([...grades.map((g) => g.currency), ...(user ? [user] : [])], rates),
      updated_at: entry.fetched_at ?? null,
      sources: entry.sources ?? [],
      region_query: region,
      subdivisions: regions.map((s) => ({
        ...s,
        name: s.name_localized ?? s.name,
        metros: s.metros?.map((m) => ({ ...m, name: (locale && m.names?.[locale]) || m.name })),
      })),
      dual_pricing: entry.dual_pricing ?? null,
      url: regions[0].url ?? (await fuelPageUrl(entry.country_code, locale)),
      source: SOURCE,
    },
  };
}

/** Ответ на слово человека: какое это топливо здесь и сколько стоит. */
function fuelAnswer(c: FuelCountry, query: string, match: string[], rates: Record<string, number>): string {
  const types = match.filter((ft) => c.prices?.[ft] != null);
  if (!types.length) {
    const sold = pricedTypes(c).map((ft) => pumpLabel(c, ft) || FUEL_TYPE_LABELS[ft]);
    return `"${query}" was not recognised as a fuel in ${c.country_name}. Fuels with a price there: ${sold.join("; ")}.`;
  }
  const line = (ft: string) => {
    const cur = currencyOf(c, ft);
    return `${pumpLabel(c, ft) || FUEL_TYPE_LABELS[ft as FuelType] || ft} (${ft}): ${fmtPair(c.prices?.[ft], cur, unitOf(c, ft), rates, cur.toUpperCase() === "EUR")}`;
  };
  return `"${query}" in ${c.country_name} is ${line(types[0])}${types.length > 1 ? `\nAlso matches: ${types.slice(1).map(line).join("; ")}` : ""}`;
}

function formatCountry(c: FuelCountry, rates: Record<string, number>): string {
  const prices = c.prices ?? {};
  const used = new Set(Object.values(c.currencies ?? {}));
  const headerCurrency = used.size > 1 ? "mixed currencies" : c.currency;
  const isEur = headerCurrency.toUpperCase() === "EUR";
  const lines = [
    `${c.country_name} (${c.country_code}) — prices in local units, ${headerCurrency}${isEur ? "" : " (≈ EUR per liter shown in brackets)"}`,
  ];
  FUEL_TYPES.forEach((fuelType) => {
    const cur = currencyOf(c, fuelType);
    lines.push(`  ${FUEL_TYPE_LABELS[fuelType].padEnd(17)} ${fmtPair(prices[fuelType], cur, unitOf(c, fuelType), rates, cur.toUpperCase() === "EUR")}${prices[fuelType] != null && pumpLabel(c, fuelType) ? `  [at the pump: ${pumpLabel(c, fuelType)}]` : ""}`);
  });
  if (c.fetched_at) lines.push(`  Updated:  ${c.fetched_at}`);
  if (c.sources?.length) lines.push(`  Sources:  ${c.sources.join(", ")}`);
  if (c.dual_pricing?.local_prices?.length) {
    const en = (t?: Record<string, string> | null) => (t ? t.en ?? Object.values(t)[0] ?? "" : "");
    lines.push(`  Prices above are what tourists / foreign vehicles pay${c.dual_pricing.tourist_rule ? `: ${en(c.dual_pricing.tourist_rule)}` : "."}`);
    lines.push("  Prices for locals:");
    c.dual_pricing.local_prices.forEach((p) => {
      const label = FUEL_TYPE_LABELS[p.fuel_type as FuelType] ?? p.fuel_type;
      const rule = en(p.rule);
      lines.push(`    ${label.padEnd(15)} ${fmtPair(p.price, p.currency, p.unit ?? "liter", rates, p.currency.toUpperCase() === "EUR")}${rule ? ` — ${rule}` : ""}`);
    });
  }
  if (c.subdivisions?.length) {
    const first = c.subdivisions[0];
    const asOf = c.subdivisions.map((s) => s.price_date).filter(Boolean).sort()[0];
    // Колонки — грейды, которые есть у регионов страны (США: regular/premium/super/diesel, РФ: АИ-92/95/100, ДТ, газ).
    const grades = FUEL_TYPES.filter((ft) => c.subdivisions!.some((s) => s.prices[ft] != null));
    lines.push(`  By ${c.country_code === "US" ? "state" : "region"} (${first.currency}/${first.unit}; ${grades.map((g) => FUEL_TYPE_LABELS[g]).join(" / ")}${asOf ? `; source price date ${asOf}` : ""}):`);
    const f = (v?: number) => (v == null ? "—" : v.toFixed(3));
    c.subdivisions.forEach((s) => {
      const metros = s.metros?.length ? `  (${s.metros.length} metro areas)` : "";
      lines.push(`    ${s.code.padEnd(7)} ${(s.name_localized ?? s.name).padEnd(24)} ${grades.map((g) => f(s.prices[g])).join(" / ")}${metros}`);
    });
    if (c.subdivisions.some((s) => s.metros?.length)) lines.push("  Metro-area prices per state are in structuredContent.subdivisions[].metros.");
    lines.push("  Pass region (name, code or city) for one region with its week change, sources and page link.");
  }
  return lines.join("\n");
}

function formatCountryRow(c: FuelCountry, rates: Record<string, number>): string {
  const p = c.prices ?? {};
  const pair = (t: string) => {
    const cur = currencyOf(c, t);
    return fmtPair(p[t], cur, unitOf(c, t), rates, cur.toUpperCase() === "EUR");
  };
  const diesel = pair("diesel");
  const gasoline = pair("gasoline");
  const lpg = pair("lpg");
  return `${c.country_code}  ${c.country_name.padEnd(25)}  diesel=${diesel}  gas=${gasoline}  lpg=${lpg}`;
}

function fmtPair(
  v: number | null | undefined,
  currency: string,
  unit: string,
  rates: Record<string, number>,
  isEur: boolean
): string {
  if (v == null) return "—";
  const local = `${v.toFixed(3)} ${currency}/${unit}`;
  if (!isVolumetric(unit)) {
    const eurPerUnit = toEur(v, currency, rates);
    return isEur || isNaN(eurPerUnit) ? local : `${local} (≈${eurPerUnit.toFixed(3)} EUR/${unit})`;
  }
  if (isEur && unit === "liter") return local;
  const eurPerLiter = toEurPerLiter(toEur(v, currency, rates), unit);
  if (isNaN(eurPerLiter)) return local;
  return `${local} (≈${eurPerLiter.toFixed(3)} EUR/liter)`;
}

function fmt(v: number | null | undefined): string {
  return v == null ? "—" : v.toFixed(3);
}

// ------------------------------------------------------------------
// compare_fuel_prices — sorts by EUR-normalized price
// ------------------------------------------------------------------

export const compareFuelPricesInput = {
  country_codes: z
    .array(z.string().length(2))
    .min(1)
    .max(30)
    .describe("Array of 1-30 ISO 3166-1 alpha-2 country codes to compare."),
  fuel_type: z
    .enum(FUEL_TYPES)
    .default("diesel")
    .describe("Fuel type to compare. Translate a local word first: motorin, mazot, gazole, солярка are diesel; benzin, nafta in Argentina, Uruguay and Paraguay are gasoline; otogaz, GPL, GLP are lpg."),
};

export async function compareFuelPrices({
  country_codes,
  fuel_type,
  locale,
}: {
  country_codes: string[];
  fuel_type: FuelType;
  locale?: string;
}) {
  const { fuel, rates, ratesUpdatedAt } = await fetchFuelAndRates(locale);

  type Row = {
    c: FuelCountry;
    cur: string;
    priceLocal: number | null | undefined;
    priceEur: number; // EUR in the country's native unit; NaN if conversion unavailable
    unit: string; // native unit of this grade (liter, gallon, imperial_gallon, kg, m3)
    priceEurPerLiter: number; // EUR per liter — normalized basis for sorting/comparison; NaN for kg/m3
  };

  const rows: Row[] = country_codes
    .map((cc) => fuel.data[cc.toUpperCase()])
    .filter((c): c is FuelCountry => Boolean(c))
    .map((c) => {
      const priceLocal = c.prices?.[fuel_type];
      const cur = currencyOf(c, fuel_type);
      const priceEur = toEur(priceLocal, cur, rates);
      return {
        c,
        cur,
        priceLocal,
        priceEur,
        unit: unitOf(c, fuel_type),
        priceEurPerLiter: toEurPerLiter(priceEur, unitOf(c, fuel_type)),
      };
    })
    .filter((r) => r.priceLocal != null);

  if (rows.length === 0) {
    return {
      content: [
        {
          type: "text" as const,
          text: "None of the requested country codes have data for this fuel type.",
        },
      ],
      isError: true,
    };
  }

  // Sort by EUR-per-liter so gallon-priced countries (US, EC, DO, HN, SV)
  // compare on the same scale as liter-priced ones. Rows with NaN (currency
  // not in rates table) go to the bottom and are flagged.
  rows.sort((a, b) => {
    const aBad = isNaN(a.priceEurPerLiter);
    const bBad = isNaN(b.priceEurPerLiter);
    if (aBad && !bBad) return 1;
    if (!aBad && bBad) return -1;
    if (aBad && bBad) return 0;
    return a.priceEurPerLiter - b.priceEurPerLiter;
  });

  const table = rows
    .map((r) => {
      const isEur = r.cur.toUpperCase() === "EUR";
      const local = `${fmt(r.priceLocal)} ${r.cur}/${r.unit}${atPump(r.c, fuel_type)}`;
      if (isEur && r.unit === "liter") {
        return `  ${r.c.country_code}  ${r.c.country_name.padEnd(25)}  ${local}`;
      }
      if (isNaN(r.priceEur)) {
        return `  ${r.c.country_code}  ${r.c.country_name.padEnd(25)}  ${local}  (⚠️ currency not in rates table)`;
      }
      if (!isVolumetric(r.unit)) {
        return `  ${r.c.country_code}  ${r.c.country_name.padEnd(25)}  ${local}  (priced per ${r.unit} — not comparable per liter)`;
      }
      return `  ${r.c.country_code}  ${r.c.country_name.padEnd(25)}  ${local}  ≈ ${r.priceEurPerLiter.toFixed(3)} EUR/liter`;
    })
    .join("\n");

  const cheapest = rows[0];
  const cheapestLine = isNaN(cheapest.priceEurPerLiter)
    ? `Cheapest (by local price only, EUR conversion unavailable): ${cheapest.c.country_name} at ${fmt(cheapest.priceLocal)} ${cheapest.cur}/${cheapest.unit}.`
    : `Cheapest: ${cheapest.c.country_name} at ≈ ${cheapest.priceEurPerLiter.toFixed(3)} EUR/liter${cheapest.cur.toUpperCase() !== "EUR" ? ` (${fmt(cheapest.priceLocal)} ${cheapest.cur}/${cheapest.unit})` : ""}.`;

  const footer = ratesUpdatedAt ? `\nCurrency rates: openvan.camp (updated ${ratesUpdatedAt}).` : "";

  return {
    content: [
      {
        type: "text" as const,
        text: `${fuel_type} price comparison (cheapest first, sorted by EUR per liter):\n\n${table}\n\n${cheapestLine}${footer}`,
      },
    ],
    structuredContent: {
      mode: "ranking",
      kind: "compare",
      fuel_type,
      rows: rows.map((r) => rankingRow(fuel_type, r)),
      rates: ratesFor([], rates),
      updated_at: ratesUpdatedAt ?? null,
      url: await fuelPageUrl(),
      source: SOURCE,
    },
  };
}

// ------------------------------------------------------------------
// find_cheapest_fuel — sorts by EUR-normalized price across a region
// ------------------------------------------------------------------

/**
 * Подрегионы Европы — списком стран: в данных у страны только крупный регион. Агенты спрашивают
 * «Балканы», «Западная Европа» (журнал MCP, 29.11–01.12.2026) и получали всю Европу.
 * Европа — по UN M49, Балканы и Скандинавия — по обиходному смыслу.
 */
export const SUBREGIONS: Record<string, string[]> = {
  western_europe: ["AT", "BE", "FR", "DE", "LI", "LU", "MC", "NL", "CH"],
  northern_europe: ["DK", "EE", "FI", "IS", "IE", "LV", "LT", "NO", "SE", "GB"],
  southern_europe: ["AL", "AD", "BA", "HR", "GR", "IT", "MT", "ME", "MK", "PT", "SM", "RS", "SI", "ES", "XK"],
  eastern_europe: ["BY", "BG", "CZ", "HU", "MD", "PL", "RO", "RU", "SK", "UA"],
  central_europe: ["AT", "CZ", "DE", "HU", "LI", "PL", "SK", "SI", "CH"],
  balkans: ["AL", "BA", "BG", "HR", "GR", "ME", "MK", "RO", "RS", "SI", "XK"],
  scandinavia: ["DK", "NO", "SE", "FI", "IS"],
};

export const REGIONS = [
  "europe", "asia", "africa", "north_america", "south_america", "oceania", "world",
  "western_europe", "northern_europe", "southern_europe", "eastern_europe", "central_europe",
  "balkans", "scandinavia",
] as const;

export const findCheapestFuelInput = {
  region: z
    .enum(REGIONS)
    .default("world")
    .describe("Region to search: a continent, a sub-region of Europe (western_europe, southern_europe, balkans, scandinavia…) or world (default, all countries). For one country use get_fuel_prices."),
  fuel_type: z
    .enum(FUEL_TYPES)
    .default("diesel")
    .describe("Fuel type. Translate a local word first: motorin, mazot, gazole, солярка are diesel; benzin is gasoline; otogaz, GPL, GLP are lpg."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(20)
    .default(5)
    .describe("How many countries to return."),
  order: z
    .enum(["cheapest", "most_expensive"])
    .default("cheapest")
    .describe("cheapest first (default) or most_expensive first — «where is fuel the most expensive»."),
};

/**
 * Регионы API топлива мельче наших (middle_east, east_asia, latam, caribbean, cis…): без сопоставления
 * asia и south_america всегда отвечали «нет данных» (журнал MCP, 01.12.2026). Из cis в Азию — все, кроме RU и BY.
 */
export const FUEL_REGIONS: Record<string, string[]> = {
  asia: ["asia", "middle_east", "east_asia", "south_asia", "southeast_asia", "central_asia"],
  south_america: ["south_america", "latam"],
  north_america: ["north_america", "central_america", "caribbean"],
};
export const ASIAN_CIS = new Set(["AM", "AZ", "GE", "KG", "KZ", "TJ", "UZ"]);

export function inFuelRegion(region: string, c: z.infer<typeof FuelCountrySchema>): boolean {
  if (region === "world") return true;
  if (SUBREGIONS[region]) return SUBREGIONS[region].includes(c.country_code.toUpperCase());
  if (region === "asia" && c.region === "cis" && ASIAN_CIS.has(c.country_code)) return true;
  return (FUEL_REGIONS[region] ?? [region]).includes(c.region ?? "");
}

export async function findCheapestFuel({
  region,
  fuel_type,
  limit,
  order = "cheapest",
  locale,
}: {
  region: (typeof REGIONS)[number];
  fuel_type: FuelType;
  limit: number;
  locale?: string;
  order?: "cheapest" | "most_expensive";
}) {
  const priciest = order === "most_expensive";
  const { fuel, rates, ratesUpdatedAt } = await fetchFuelAndRates(locale);

  const rows = Object.values(fuel.data)
    .filter((c) => inFuelRegion(region, c))
    .map((c) => {
      const priceLocal = c.prices?.[fuel_type];
      const cur = currencyOf(c, fuel_type);
      const priceEur = toEur(priceLocal, cur, rates);
      return {
        c,
        cur,
        priceLocal,
        priceEur,
        unit: unitOf(c, fuel_type),
        priceEurPerLiter: toEurPerLiter(priceEur, unitOf(c, fuel_type)),
      };
    })
    .filter((r) => r.priceLocal != null && !isNaN(r.priceEurPerLiter))
    .sort((a, b) => (priciest ? b.priceEurPerLiter - a.priceEurPerLiter : a.priceEurPerLiter - b.priceEurPerLiter))
    .slice(0, limit);

  if (rows.length === 0) {
    return {
      content: [
        {
          type: "text" as const,
          text: `No ${fuel_type} data available for region "${region}" (or all matching countries use currencies not in the rates table).`,
        },
      ],
      isError: true,
    };
  }

  const table = rows
    .map((r, i) => {
      const isEur = r.cur.toUpperCase() === "EUR";
      const local = `${fmt(r.priceLocal)} ${r.cur}/${r.unit}${atPump(r.c, fuel_type)}`;
      if (isEur && r.unit === "liter") {
        return `  ${i + 1}. ${r.c.country_code}  ${r.c.country_name.padEnd(25)}  ${local}`;
      }
      return `  ${i + 1}. ${r.c.country_code}  ${r.c.country_name.padEnd(25)}  ≈ ${r.priceEurPerLiter.toFixed(3)} EUR/liter  (${local})`;
    })
    .join("\n");

  const footer = ratesUpdatedAt ? `\n\nSorted by EUR per liter. Currency rates: openvan.camp (updated ${ratesUpdatedAt}).` : "";

  return {
    content: [
      {
        type: "text" as const,
        text: `${priciest ? "Most expensive" : "Cheapest"} ${fuel_type} in ${region}:\n\n${table}${footer}`,
      },
    ],
    structuredContent: {
      mode: "ranking",
      kind: priciest ? "priciest" : "cheapest",
      fuel_type,
      region,
      rows: rows.map((r) => rankingRow(fuel_type, r)),
      rates: ratesFor([], rates),
      updated_at: ratesUpdatedAt ?? null,
      url: await fuelPageUrl(),
      source: SOURCE,
    },
  };
}

/** Строка рейтинга для карточки: местная цена + EUR за литр (null — газ за кг/м³ или нет курса). */
function rankingRow(fuelType: string, r: { c: FuelCountry; cur: string; priceLocal: number | null | undefined; unit: string; priceEurPerLiter: number }) {
  return {
    code: r.c.country_code,
    name: r.c.country_name,
    ...namesOf(r.c, fuelType),
    price: r.priceLocal ?? null,
    currency: r.cur,
    unit: r.unit,
    eur_per_liter: finite(r.priceEurPerLiter),
  };
}
