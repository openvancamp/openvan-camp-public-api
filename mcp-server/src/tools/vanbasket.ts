import { z } from "zod";
import { apiGet } from "../client.js";
import { countryRef } from "../countries.js";
import { SITE } from "../ui/bridge.js";
import { inRegion, type Region } from "./vansky.js";

const INDEX_SOURCE = "price level index: World Bank ICP 2021, IMF CPI";
const SOURCE = `OpenVan.camp (CC BY 4.0); ${INDEX_SOURCE}`;
const INDEX_NOTE = "General price level: World Bank ICP 2021 adjusted for inflation (IMF CPI). Not current shop prices.";

type Sources = Record<string, { name?: string; license?: string | null }>;
type Basis = "weekly_basket" | "common_products" | "price_level_index";

const sourceNames = (sources?: Sources): string[] =>
  Object.values(sources ?? {}).flatMap((x) => (x.name ? [`${x.name}${x.license ? ` (${x.license})` : ""}`] : []));

/** Источники цен называем поимённо, индекс — отдельно: это разные данные. */
function sourceLine(sources?: Sources, withIndex = true): string {
  const names = sourceNames(sources);
  return ["OpenVan.camp (CC BY 4.0)", names.length ? `shop prices: ${names.join(", ")}` : null, withIndex ? INDEX_SOURCE : null].filter(Boolean).join("; ");
}

const verdictOf = (diff: number) => (Math.abs(diff) < 3 ? "similar" : diff < 0 ? "cheaper" : "more_expensive");

/** Товары API (/api/vanbasket/*?include=prices); basket — корзина на неделю для двоих. */
const PRODUCTS = [
  "basket", "milk", "eggs", "chicken", "rice", "bread", "potatoes", "tomatoes", "cheese", "water", "beer", "beef",
  "butter", "oil", "sugar", "flour", "pasta", "onions", "apples", "bananas", "buckwheat",
] as const;
type Product = (typeof PRODUCTS)[number];

type PriceRow = {
  name?: string; unit?: string; price?: number | null; price_usd?: number | null; vs_world_percent?: number | null;
  cheaper_in_countries?: number | null; compared_countries?: number | null;
  change_month_percent?: number | null; change_year_percent?: number | null; observed_on?: string;
};
type CountryPrices = {
  currency: string; basket: PriceRow & { products_total?: number; products_estimated?: string[] }; items: Record<string, PriceRow>;
  food_change_year_percent?: number | null; sources?: Sources;
};
type History = { source?: string; products?: Record<string, Record<string, number>> };
type Regions = {
  observed_on?: string; currency?: string; basket_products?: string[];
  items?: { code: string; name: string; basket: number | null; prices: Record<string, number> }[];
};
type Compared = Record<string, { from_usd: number; to_usd: number; diff_percent: number }>;

/** Цены есть, а индекса (и региона в списке стран) нет. */
const NO_INDEX_REGION: Record<string, string> = { LV: "europe", LT: "europe" };

const signed = (v: number) => `${v > 0 ? "+" : ""}${v}%`;
const BASKET_LABEL = "Weekly basket for two";

function priceLine(label: string, p: PriceRow, currency: string): string {
  const local = typeof p.price === "number" ? `${p.price} ${currency}` : null;
  const usd = typeof p.price_usd === "number" ? `$${p.price_usd}` : null;
  const facts = [
    typeof p.vs_world_percent === "number" ? `${signed(p.vs_world_percent)} vs world median` : null,
    typeof p.change_month_percent === "number" ? `${signed(p.change_month_percent)} in a month` : null,
    typeof p.change_year_percent === "number" ? `${signed(p.change_year_percent)} in a year` : null,
    p.observed_on ? `price of ${p.observed_on.slice(0, 7)}` : null,
  ].filter(Boolean);
  return `  ${label}: ${[local, usd].filter(Boolean).join(" ≈ ")}${facts.length ? ` (${facts.join(", ")})` : ""}`;
}

/** Цены, история и регионы коротким текстом: полный JSON регионов — десятки килобайт, модели он не нужен. */
function pricesText(prices: CountryPrices | null | undefined, history: History | null | undefined, regions: Regions | null | undefined): string {
  const parts: string[] = [];
  if (prices) {
    const lines = Object.values(prices.items).map((p) => priceLine(`${p.name}, ${p.unit}`, p, prices.currency));
    if (typeof prices.basket.price_usd === "number") {
      const estimated = prices.basket.products_estimated ?? [];
      lines.unshift(priceLine(BASKET_LABEL, prices.basket, prices.currency) + (estimated.length ? ` — estimated without a price for: ${estimated.join(", ")}` : ""));
    }
    else lines.push("  No weekly basket: too few prices from openly licensed sources.");
    parts.push(`Shop prices:\n${lines.join("\n")}`);
    if (typeof prices.food_change_year_percent === "number") parts.push(`Food prices in a year (official index): ${signed(prices.food_change_year_percent)}`);
    const sources = sourceNames(prices.sources);
    if (sources.length) parts.push(`Price sources: ${sources.join(", ")}`);
  }
  const food = Object.entries(history?.products?.food ?? {});
  if (food.length >= 2) {
    const [first, last] = [food[0], food[food.length - 1]];
    parts.push(`Food price index, ${history?.source}: ${first[0]} = ${first[1]}, ${last[0]} = ${last[1]} (index, not money)`);
  }
  const ranked = (regions?.items ?? []).filter((r) => typeof r.basket === "number").sort((a, b) => a.basket! - b.basket!);
  if (ranked.length >= 3) {
    const few = (list: typeof ranked) => list.map((r) => `${r.name} ${r.basket} ${regions?.currency}`).join("; ");
    const n = Math.min(5, Math.floor(ranked.length / 2));
    parts.push(`By region (${ranked.length}), cost of ${regions?.basket_products?.join(", ")}${(regions?.basket_products ?? []).length < (prices?.basket.products_total ?? 8) ? " only, not comparable with the country basket" : " (the weekly basket)"}:\n  cheapest: ${few(ranked.slice(0, n))}\n  most expensive: ${few(ranked.slice(-n).reverse())}`);
  }
  return parts.length ? `\n\n${parts.join("\n\n")}` : "";
}

type FoodCountry = { country_code?: string; country_name?: string; vanbasket_index?: number };

async function foodPageUrl(code?: string, locale = "en"): Promise<string> {
  const ref = code ? await countryRef(code) : null;
  return ref ? `${SITE}/${locale}/tools/vanbasket/${ref.slug}` : `${SITE}/${locale}/tools/vanbasket`;
}

/** API отдаёт названия только по-английски — переводим по коду, чтобы ответ шёл на языке пользователя. */
function countryName(code: string | undefined, fallback: string | undefined, locale = "en"): string {
  const cc = String(code ?? "").toUpperCase();
  if ((locale !== "en" || !fallback) && /^[A-Z]{2}$/.test(cc)) {
    try {
      const name = new Intl.DisplayNames([locale], { type: "region" }).of(cc);
      if (name && name.toUpperCase() !== cc) return name;
    } catch {
      // нет данных ICU для языка — оставляем английское
    }
  }
  return fallback ?? cc;
}

const ref = (c: FoodCountry | undefined, fallback: string, locale?: string) => ({
  code: (c?.country_code ?? fallback).toUpperCase(),
  name: countryName(c?.country_code ?? fallback, c?.country_name ?? fallback.toUpperCase(), locale),
  index: c?.vanbasket_index ?? null,
});

export const compareVanBasketInput = {
  from: z.string().length(2).describe("Home country ISO alpha-2 code."),
  to: z.string().length(2).describe("Destination country ISO alpha-2 code."),
};

export async function compareVanBasket({ from, to, locale }: { from: string; to: string; locale?: string }) {
  const raw = await apiGet("/api/vanbasket/compare", { from, to, include: "prices" });
  // Shape is loose in the public API — we pass through with light formatting.
  const wrapper = raw as { data?: Record<string, unknown>; success?: boolean };
  const { prices, price_sources, verdict: apiVerdict, verdict_diff_percent, verdict_basis, verdict_products, index_note: _note, ...data } =
    (wrapper.data ?? raw) as Record<string, unknown> & {
      prices?: Compared; price_sources?: Sources; verdict?: string; verdict_diff_percent?: number; verdict_basis?: Basis; verdict_products?: number | null;
    };
  const pairs = Object.entries(prices ?? {});
  const priced = pairs.length
    ? `\n\nShop prices, USD (${from.toUpperCase()} → ${to.toUpperCase()}):\n${pairs.map(([item, p]) => `  ${item === "basket" ? BASKET_LABEL : item}: $${p.from_usd} → $${p.to_usd} (${signed(p.diff_percent)})`).join("\n")}`
    : "";
  // Вывод считает API; старый API без него — по индексу, как раньше.
  const diff = verdict_diff_percent ?? (typeof data.diff_percent === "number" ? data.diff_percent : null);
  const basis: Basis = verdict_basis ?? "price_level_index";
  const verdict = apiVerdict ?? (diff === null ? null : verdictOf(diff));
  const fromRef = ref(data.from as FoodCountry, from, locale);
  const toRef = ref(data.to as FoodCountry, to, locale);
  const why = {
    weekly_basket: "by the weekly food basket for two, current shop prices",
    common_products: `by ${verdict_products} products with known prices in both countries; there is no full basket for both, so treat it as approximate`,
    price_level_index: "by the general price level index, because there are no shop prices to compare",
  }[basis];
  const conclusion = diff === null ? "" : `Conclusion: food in ${toRef.name} is ${
    verdict === "similar" ? `about as expensive as in ${fromRef.name} (${signed(diff)})` : `${Math.abs(diff)}% ${verdict === "cheaper" ? "cheaper" : "more expensive"} than in ${fromRef.name}`
  } — ${why}.`;
  const indexLead = basis === "price_level_index" ? "" : " It may differ from the conclusion above: use the conclusion to say where food is cheaper.";

  return {
    content: [
      {
        type: "text" as const,
        text: `Food price comparison ${from.toUpperCase()} → ${to.toUpperCase()}.\n\n${conclusion}${priced}\n\nPrice level index (world average = 100). ${INDEX_NOTE}${indexLead}\n${JSON.stringify(data, null, 2)}\n\nSources: ${sourceLine(price_sources)}`,
      },
    ],
    ...(typeof data.diff_percent === "number"
      ? {
          structuredContent: {
            mode: "compare",
            from: fromRef,
            to: toRef,
            verdict,
            verdict_diff_percent: diff,
            verdict_basis: basis,
            verdict_products: verdict_products ?? null,
            diff_percent: data.diff_percent,
            budget_100: data.budget_100 ?? null,
            cheaper: Boolean(data.cheaper),
            index_note: INDEX_NOTE,
            prices_usd: pairs.length ? prices : null,
            price_sources: price_sources ?? {},
            url: await foodPageUrl(to, locale),
            source: sourceLine(price_sources),
          },
        }
      : {}),
  };
}

export const getVanBasketInput = {
  country_code: z.string().length(2).describe("ISO 3166-1 alpha-2 country code."),
};

export async function getVanBasket({ country_code, locale }: { country_code: string; locale?: string }) {
  const cc = country_code.toLowerCase();
  const raw = await apiGet(`/api/vanbasket/countries/${cc}`, { include: "prices,history,regions" });
  const wrapper = raw as { data?: Record<string, unknown> };
  const { prices, history, regions, ...data } = (wrapper.data ?? raw) as Record<string, unknown> & {
    prices?: CountryPrices | null; history?: History | null; regions?: Regions | null;
  };
  const country = (data as { country?: FoodCountry & { pct_vs_world?: number; data_quality?: string; last_updated_at?: string } | null }).country;
  // Индекса нет, а цены есть (LV, LT): карточке даём место корзины относительно мировой медианы, с пометкой «оценка».
  const index = country?.vanbasket_index
    ?? (typeof prices?.basket.vs_world_percent === "number" ? Math.round((100 + prices.basket.vs_world_percent) * 10) / 10 : null);
  // Дорого или дёшево — по корзине; нет корзины — по индексу (по набору случайных товаров мировой вывод не делаем).
  const byBasket = typeof prices?.basket.vs_world_percent === "number";
  const diff = byBasket ? prices!.basket.vs_world_percent! : country?.pct_vs_world ?? (index === null ? null : Math.round((index - 100) * 10) / 10);
  const verdict = diff === null ? null : verdictOf(diff);
  const conclusion = diff === null ? "" : `Conclusion: food is ${verdict === "similar" ? "about at the world level" : `${Math.abs(diff)}% ${verdict === "cheaper" ? "cheaper" : "more expensive"} than ${byBasket ? "the world median" : "the world average"}`} (${signed(diff)}) — ${byBasket ? "by the weekly food basket for two, current shop prices" : "by the general price level index, not current shop prices"}.`;

  return {
    content: [
      {
        type: "text" as const,
        text: `Food prices in ${country_code.toUpperCase()}. ${conclusion}${pricesText(prices, history, regions)}\n\nPrice level index (world average = 100). ${INDEX_NOTE}\n${JSON.stringify(data, null, 2)}`,
      },
    ],
    ...(index !== null
      ? {
          structuredContent: {
            mode: "country",
            country: { ...ref(country ?? undefined, country_code, locale), index },
            index,
            index_note: INDEX_NOTE,
            verdict,
            verdict_diff_percent: diff,
            verdict_basis: (byBasket ? "weekly_basket" : "price_level_index") as Basis,
            pct_vs_world: country?.pct_vs_world ?? Math.round((index - 100) * 10) / 10,
            data_quality: country?.data_quality ?? null,
            updated_at: country?.last_updated_at ?? null,
            prices: prices ? { currency: prices.currency, basket: prices.basket, items: prices.items, sources: prices.sources ?? {} } : null,
            url: await foodPageUrl(country_code, locale),
            source: sourceLine(prices?.sources, Boolean(country)),
          },
        }
      : {}),
  };
}


// ------------------------------------------------------------------
// rank_food_prices — где продукты дешевле / дороже всего (регион или мир)
// ------------------------------------------------------------------

export const rankFoodPricesInput = {
  region: z
    .enum(["world", "europe", "asia", "africa", "north_america", "south_america", "oceania"])
    .default("world")
    .describe("Only countries of this region. Default: world."),
  order: z
    .enum(["cheapest", "most_expensive"])
    .default("cheapest")
    .describe("cheapest first (default) or most_expensive first."),
  product: z
    .enum([...PRODUCTS, "index"])
    .optional()
    .describe("Omit to rank by the weekly food basket for two at current shop prices (regions with too few baskets use the index). A product name ranks by its shop price in USD; index ranks by the general price level (ICP 2021 adjusted for inflation, not current prices, but more countries)."),
  limit: z
    .preprocess((v) => (typeof v === "number" ? Math.min(Math.max(Math.round(v), 1), 20) : v), z.number().int().min(1).max(20))
    .default(10)
    .describe("How many countries to return."),
};

type RankedFood = FoodCountry & { pct_vs_world?: number; region?: string };

export async function rankFoodPrices({ region = "world", order = "cheapest", limit = 10, product, locale }: {
  region?: string; order?: "cheapest" | "most_expensive"; limit?: number; product?: Product | "index"; locale?: string;
}) {
  if (product !== "index") {
    const ranked = await rankByProduct(product ?? "basket", region as Region, order === "most_expensive", limit, locale, product ? 1 : MIN_BASKETS);
    if (ranked) return ranked;
    if (product) return { content: [{ type: "text" as const, text: `No shop prices for "${product}" in region "${region}".` }], isError: true };
  }
  const raw = (await apiGet("/api/vanbasket/countries")) as { data?: RankedFood[] | Record<string, RankedFood> };
  const pricey = order === "most_expensive";
  // API отдаёт страны объектом с ключами-кодами (иногда списком) — принимаем оба вида.
  const all = Array.isArray(raw.data) ? raw.data : Object.values(raw.data ?? {});
  const rows = all
    // Регионы API: americas без деления на север и юг, middle_east отдельно — сопоставляем как в погоде.
    .filter((c) => typeof c.vanbasket_index === "number" && inRegion(region as Region, c.region, (c.country_code ?? "").toUpperCase()))
    .sort((a, b) => (pricey ? b.vanbasket_index! - a.vanbasket_index! : a.vanbasket_index! - b.vanbasket_index!))
    .slice(0, limit);
  if (rows.length === 0) {
    return { content: [{ type: "text" as const, text: `No food price data for region "${region}".` }], isError: true };
  }
  const table = rows
    .map((c, i) => `  ${i + 1}. ${c.country_code}  ${countryName(c.country_code, c.country_name, locale).padEnd(24)}  index ${c.vanbasket_index}`)
    .join("\n");
  return {
    content: [{
      type: "text" as const,
      text: `${pricey ? "Most expensive" : "Cheapest"} food in ${region} (price level index, world average = 100). ${INDEX_NOTE}\n\n${table}`,
    }],
    structuredContent: {
      mode: "ranking",
      order,
      region,
      basis: "price_level_index" as Basis,
      index_note: INDEX_NOTE,
      rows: rows.map((c) => ({
        code: String(c.country_code).toUpperCase(),
        name: countryName(c.country_code, c.country_name, locale),
        index: c.vanbasket_index,
        pct_vs_world: typeof c.pct_vs_world === "number" ? c.pct_vs_world : null,
      })),
      url: await foodPageUrl(undefined, locale),
      source: SOURCE,
    },
  };
}

/** Меньше корзин в регионе — рейтинг без product строим по индексу. */
const MIN_BASKETS = 3;

/** Рейтинг по цене товара; null — цен меньше, чем min. price_index — цена к мировой медиане (медиана = 100), по ней карточка рисует полосы. */
async function rankByProduct(product: Product, region: Region, pricey: boolean, limit: number, locale: string | undefined, min: number) {
  const raw = (await apiGet("/api/vanbasket/countries", { include: "prices" })) as {
    data?: Record<string, RankedFood>;
    prices?: { basket: { world_median_usd: Record<string, number> }; countries: Record<string, Record<string, number>>; country_sources?: Record<string, string[]>; sources?: Sources };
  };
  const world = raw.prices?.basket.world_median_usd[product];
  const label = product === "basket" ? "weekly food basket for two" : product;
  const known = Object.entries(raw.prices?.countries ?? {})
    .filter(([code, p]) => typeof p[product] === "number" && inRegion(region, raw.data?.[code]?.region ?? NO_INDEX_REGION[code], code));
  if (!world || known.length < min) return null;
  const rows = known
    .sort(([, a], [, b]) => (pricey ? b[product] - a[product] : a[product] - b[product]))
    .slice(0, limit)
    .map(([code, p]) => ({
      code,
      name: countryName(code, raw.data?.[code]?.country_name, locale),
      price_usd: p[product],
      vs_world_median_percent: Math.round((p[product] / world - 1) * 1000) / 10,
      price_index: Math.round((p[product] / world) * 1000) / 10,
      index: raw.data?.[code]?.vanbasket_index ?? null,
      pct_vs_world: raw.data?.[code]?.pct_vs_world ?? null,
    }));
  // Называем источники только показанных стран: всех вместе — около сорока.
  const used = new Set(rows.flatMap((r) => raw.prices?.country_sources?.[r.code] ?? []));
  const source = sourceLine(Object.fromEntries(Object.entries(raw.prices?.sources ?? {}).filter(([key]) => used.has(key))), false);
  return {
    content: [{
      type: "text" as const,
      text: `${pricey ? "Most expensive" : "Cheapest"} ${label} in ${region} (current shop prices, USD; world median $${world}; ${known.length} countries with known prices, others are not listed):\n\n${rows
        .map((r, i) => `  ${i + 1}. ${r.code}  ${r.name.padEnd(24)}  $${r.price_usd} (${signed(r.vs_world_median_percent)})`)
        .join("\n")}\n\nSources: ${source}`,
    }],
    structuredContent: {
      mode: "ranking",
      order: pricey ? "most_expensive" : "cheapest",
      region,
      product,
      basis: product === "basket" ? "weekly_basket" : "product_price",
      index_note: INDEX_NOTE,
      countries_with_prices: known.length,
      rows,
      url: await foodPageUrl(undefined, locale),
      source,
    },
  };
}
