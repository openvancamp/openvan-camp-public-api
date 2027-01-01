import type { McpServer } from "@modelcontextprotocol/server";

import { apiGet } from "./client.js";
import { FUEL_TYPE_LABELS, FUEL_TYPES, REGIONS, SUBREGIONS, fetchFuelAndRates, inFuelRegion } from "./tools/fuel.js";

/**
 * Справочники как ресурсы MCP (resources/list + resources/read). Агент читает их один раз
 * вместо того, чтобы гадать значения перечислений или вызывать инструмент ради списка
 * (журнал MCP: diesel_regular, «balkans» и коды стран угадывались). Данные — с API сайта,
 * как у инструментов; ничего не хранится в пакете.
 */
const JSON_MIME = "application/json";
const SOURCE = "OpenVan.camp (CC BY 4.0), https://openvan.camp";

type Ref = { name: string; uri: string; title: string; description: string; read: () => Promise<unknown> };

const REFS: Ref[] = [
  {
    name: "fuel-types",
    uri: "openvan://reference/fuel-types",
    title: "Fuel types",
    description:
      "Fuel type values accepted by get_fuel_prices, compare_fuel_prices and find_cheapest_fuel, with the countries that currently have a price for each. A country missing from a list means OpenVan.camp has no price for that fuel there, not that it is not sold.",
    read: async () => {
      const { fuel } = await fetchFuelAndRates();
      const countries = Object.values(fuel.data);
      return {
        fuel_types: FUEL_TYPES.map((t) => {
          const codes = countries.filter((c) => c.prices?.[t] != null).map((c) => c.country_code.toUpperCase()).sort();
          return { value: t, label: FUEL_TYPE_LABELS[t], countries_with_price: codes.length, country_codes: codes };
        }),
        notes: [
          "Grades follow the country's own naming: gasoline_regular / gasoline / gasoline_premium / gasoline_super are tiers, not octane numbers.",
          "No price for a fuel in a country means no data in OpenVan.camp, not that the fuel is unavailable.",
          "Each price in get_fuel_prices carries local_name (what is written on the pump, e.g. Motorin) and translation (what it is in the user's language, e.g. Diesel).",
          "Local words depend on the country: nafta is gasoline in Argentina, Uruguay and Paraguay and diesel in the Czech Republic, Slovakia and the Balkans. Pass the word as fuel with country_code to get_fuel_prices.",
          "Everyday words the hosted server accepts as fuel_type: petrol, benzin → gasoline; motorin, mazot, gazole, солярка → diesel; autogas, otogaz, gpl, glp → lpg; gnv, metano → cng.",
        ],
        source: SOURCE,
      };
    },
  },
  {
    name: "fuel-regions",
    uri: "openvan://reference/fuel-regions",
    title: "Regions for find_cheapest_fuel",
    description:
      "Region values accepted by find_cheapest_fuel (continents, world and sub-regions of Europe) with the country codes each one covers today.",
    read: async () => {
      const { fuel } = await fetchFuelAndRates();
      const countries = Object.values(fuel.data);
      return {
        regions: REGIONS.map((r) => ({
          value: r,
          kind: SUBREGIONS[r] ? "sub-region of Europe" : r === "world" ? "all countries" : "continent",
          country_codes: countries.filter((c) => inFuelRegion(r, c)).map((c) => c.country_code.toUpperCase()).sort(),
        })),
        source: SOURCE,
      };
    },
  },
  {
    name: "countries",
    uri: "openvan://reference/countries",
    title: "Countries",
    description:
      "Countries with an OpenVan.camp page: ISO 3166-1 alpha-2 code (the country_code argument of the tools), English name and the slug used in openvan.camp page URLs.",
    read: async () => {
      const raw = (await apiGet("/api/vansky/nav-countries", { locale: "en" })) as Array<{ slug: string; name: string; flag: string }>;
      return {
        countries: raw.map((c) => ({ code: c.flag.toUpperCase(), name: c.name, slug: c.slug })),
        notes: ["Codes are ISO 3166-1 alpha-2; XK is Kosovo, XB Abkhazia. Other tools may cover countries not in this list."],
        source: SOURCE,
      };
    },
  },
  {
    name: "currency-rates",
    uri: "openvan://reference/currency-rates",
    title: "Currency rates",
    description:
      "Current exchange rates as units of each currency per 1 EUR (ISO 4217 codes), with the update time. Rates are refreshed several times a day; quote converted prices as approximate.",
    read: async () => {
      const raw = (await apiGet("/api/currency/rates")) as { rates: Record<string, number>; updated_at?: string; meta?: { updated_at?: string } };
      return { base: "EUR", updated_at: raw.meta?.updated_at ?? raw.updated_at ?? null, rates: raw.rates, source: SOURCE };
    },
  },
];

export function registerReferenceResources(server: McpServer): void {
  for (const ref of REFS) {
    server.registerResource(ref.name, ref.uri, { title: ref.title, description: ref.description, mimeType: JSON_MIME }, async () => ({
      contents: [{ uri: ref.uri, mimeType: JSON_MIME, text: JSON.stringify(await ref.read()) }],
    }));
  }
}
