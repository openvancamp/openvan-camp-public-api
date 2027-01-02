import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import { inputRequired, inputResponse } from "@modelcontextprotocol/server";
import { z } from "zod";

import { apiGet, apiPost, OpenVanApiError } from "../client.js";
import { ATTRIBUTION_FOOTER, BASE_URL, SOURCE_TAG, USER_AGENT } from "../config.js";
import { FUEL_WORDS } from "../fuel-words.js";
import { SITE } from "../ui/bridge.js";

/**
 * plan_road_trip — сводка поездки = роудбук OpenVan.
 *
 * Своего расчёта здесь нет. Инструмент делает то же, что человек в мастере роудбука:
 *  1. POST /api/roadbook/from-places — сайт находит места и создаёт роудбук
 *     (RoadbookFactory, одинаковый маршрут переиспользуется);
 *  2. ждёт, пока очередь достроит маршрут (/status);
 *  3. берёт данные роудбука (/payload) и визовые правила тем же запросом, что страница;
 *  4. запускает buildPlan из resources/js/roadbook/plan.js — тот же модуль, что на
 *     странице, — в отдельном потоке (src/engine/plan-worker.ts).
 * Поэтому любая правка логики роудбука сразу меняет и ответ инструмента.
 */

const LOCALE = z.enum(["en", "ru", "de", "fr", "es", "pt", "tr"]);
const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD");

/** Сколько ждём сборку маршрута; дольше — отдаём ссылку, повторный вызов заберёт готовое. */
const BUILD_WAIT_MS = 60_000;

export const planRoadTripInput = {
  waypoints: z
    .array(z.string().min(1).max(120))
    .min(2)
    .max(10)
    .describe('2-10 places in travel order: cities or countries (a country means its capital), e.g. ["Munich", "Venice"].'),
  passports: z
    .string()
    .optional()
    .describe("Passports of the travellers, comma separated ISO alpha-2 codes, e.g. RU or DE,RU. Enables visa terms and the Schengen counter."),
  residence: z
    .string()
    .optional()
    .describe("Residence permit of the travellers, ISO alpha-2, in the same order as passports (one code applies to all), e.g. DE. A Schengen residence permit removes the visa and the 90/180 counter in Schengen."),
  kids: z.number().int().min(0).max(9).optional().describe("Number of children travelling (adds the documents children need abroad to the checklist)."),
  pets: z.number().int().min(0).max(9).optional().describe("Number of pets travelling (adds pet passport, microchip, rabies and EU titre-test steps to the checklist)."),
  plates: z.string().length(2).optional().describe("Country of the vehicle's plates, ISO alpha-2 (entry bans and green card depend on it)."),
  weight: z.enum(["le35", "gt35"]).optional().describe("Vehicle weight: le35 (up to 3.5 t) or gt35."),
  vehicle_class: z
    .enum(["car", "van", "heavy"])
    .default("van")
    .describe("car; van = campervan/motorhome up to 3.5 t (default); heavy = over 3.5 t."),
  height: z.number().min(1).max(5).optional().describe("Vehicle height in metres (1–5). Where the operator prices by height, the matching category is used. It changes the toll and ferry prices only, not the route. Without sizes a van is 2.65 m high and 6 m long."),
  length: z.number().min(2).max(25).optional().describe("Vehicle length in metres (2–25). Matters on ferries and bridges priced by length. It changes the price only, not the route."),
  fuel: z.string().optional().describe("Fuel: diesel, diesel_regular, diesel_premium, gasoline, gasoline_regular, gasoline_premium, gasoline_super, lpg, cng, e85. A country without this fuel is priced with the closest one and the answer says so."),
  consumption: z.number().min(1).max(60).optional().describe("Consumption, litres per 100 km."),
  tank: z.number().min(10).max(2000).optional().describe("Tank volume, litres."),
  start_date: IsoDate.optional().describe("Departure date, YYYY-MM-DD. Enables holidays, weather by day and visa deadlines."),
  hours_per_day: z.number().int().min(3).max(12).optional().describe("Driving hours per day for the day-by-day plan. Default 6."),
  round_trip: z.boolean().optional().describe("Return to the start along the same route."),
  avoid_tolls: z.boolean().optional().describe("Route avoiding toll roads."),
  currency: z.string().length(3).optional().describe("Currency of the budget, ISO 4217. Default EUR."),
  locale: LOCALE.optional().describe("Language of the conversation with the user. Pass it whenever the user writes in one of these languages."),
};

type Args = {
  waypoints: string[];
  passports?: string;
  residence?: string;
  kids?: number;
  pets?: number;
  plates?: string;
  weight?: "le35" | "gt35";
  vehicle_class: "car" | "van" | "heavy";
  height?: number;
  length?: number;
  fuel?: string;
  consumption?: number;
  tank?: number;
  start_date?: string;
  hours_per_day?: number;
  round_trip?: boolean;
  avoid_tolls?: boolean;
  currency?: string;
  locale?: string;
};

/**
 * Движок плана: живой модуль из репозитория сайта (развёрнутый сервер), иначе копия,
 * собранная в пакет (npm run sync-engine). OPENVAN_ROADBOOK_ENGINE — явный путь.
 */
function enginePath(): string {
  const candidates = [
    process.env.OPENVAN_ROADBOOK_ENGINE,
    fileURLToPath(new URL("../../../resources/js/roadbook/plan.js", import.meta.url)),
    fileURLToPath(new URL("../../engine/roadbook/plan.js", import.meta.url)),
  ].filter((p): p is string => Boolean(p));
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw new Error("Roadbook engine not found");
  return found;
}

type RoadbookTextsResponse = {
  texts: Record<string, unknown>;
  typical_cons?: number;
  typical_fuel?: string;
  build_steps?: Record<string, string>;
  building_title?: string;
  units?: Record<string, string>;
};
const textsCache = new Map<string, { at: number; data: RoadbookTextsResponse }>();

/** Тексты роудбука и «типичный кемпер» сайта (RoadbookShowcase::TYPICAL_CONS) — один запрос, кеш на час. */
async function roadbookTexts(locale: string): Promise<RoadbookTextsResponse> {
  const hit = textsCache.get(locale);
  if (hit && Date.now() - hit.at < 3600_000) return hit.data;
  const data = await apiGet<RoadbookTextsResponse>(`/api/roadbook/texts/${locale}`);
  textsCache.set(locale, { at: Date.now(), data });
  return data;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function runPlan(data: Record<string, unknown>): Promise<{ ok: boolean; summary?: Summary; error?: string }> {
  return new Promise((resolve) => {
    const worker = new Worker(new URL("../engine/plan-worker.js", import.meta.url), { workerData: data });
    const timer = setTimeout(() => {
      worker.terminate();
      resolve({ ok: false, error: "plan timeout" });
    }, 15_000);
    worker.once("message", (m) => {
      clearTimeout(timer);
      worker.terminate();
      resolve(m);
    });
    worker.once("error", (e) => {
      clearTimeout(timer);
      resolve({ ok: false, error: e.message });
    });
  });
}

type Summary = {
  currency_options?: string[];
  distance_km: number | null;
  hours: number | null;
  drive_days: number | null;
  trip_days: number | null;
  first_day: string | null;
  end_date: string | null;
  currency: string;
  totals: { fuel: number | null; tolls: number | null; vignettes: number | null; ferries: number | null; total: number | null; fuel_unknown: boolean; fuel_notes?: string[]; roads_unknown: string[] } | null;
  alert: { s: string; title: string; text: string } | null;
  countries: Array<{ cc: string; name: string; km: number | null; cost: number | null; rows: Array<{ key: string; s: string; big: string | null; lines: string[]; items?: Array<{ name: string; text: string; url: string | null }> }> }>;
  nights: Array<{ day: number; city: string | null; cc: string | null; km: number | null; date: string | null }>;
  schengen: { used: number; left: number; over: boolean } | null;
  borders?: Array<{ code: string; name: string | null; day: string | null; ferry: boolean; hours: string[]; hours_unknown: boolean; checks: Array<{ s: string; t: string }> }>;
  terms: Array<{ names: string[]; you: string; car: string; you_bad: boolean; car_bad: boolean }>;
  checklist: Array<{ id: string; items: Array<{ t: string; s: string }> }>;
  weather_window: { date: string | null; t: number | null } | null;
};

/** Виды топлива, которые сайт умеет считать по маршруту (RouteFuelPrice::FALLBACK). */
const ROUTE_FUELS = ["diesel", "diesel_regular", "diesel_premium", "gasoline", "gasoline_regular", "gasoline_premium", "gasoline_super", "lpg", "cng", "e85", "kerosene"];

/** «Premium diesel», «petrol», «солярка» → ключ цены; не знаем такого — null. */
export function fuelKey(word: string): string | null {
  const w = word.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").normalize("NFC").replace(/[\s-]+/g, " ");
  const key = w.replace(/ /g, "_");
  if (ROUTE_FUELS.includes(key)) return key;
  const octane = /^(?:sp|e|ron|super|euro|eurosuper|аи|unleaded|sans plomb)? ?(95|98|100)(?: ?e(?:5|10))?$/.exec(w)?.[1];
  if (octane) return { "95": "gasoline", "98": "gasoline_premium", "100": "gasoline_super" }[octane]!;
  if (w === "super") return "gasoline";
  const premium = /\b(premium|super|plus)\b/.test(w);
  const base = FUEL_WORDS[w] ?? FUEL_WORDS[w.replace(/\b(premium|super|plus|regular)\b/g, "").trim()];
  if (!base || !ROUTE_FUELS.includes(base)) return null;
  return premium && (base === "diesel" || base === "gasoline") ? `${base}_premium` : base;
}

/**
 * Входные данные роудбука из аргументов инструмента. Одна функция для plan_road_trip и
 * для опроса хода сборки из карточки: одинаковые входы → тот же роудбук (inputs_hash),
 * поэтому карточка показывает ход сборки ровно того роудбука, который ждёт инструмент.
 * Машина не указана — как мастер и витрина роудбука: «типичный кемпер» сайта.
 */
function tripInputs(args: Args, rb: RoadbookTextsResponse, currency: string) {
  const travelers = (args.passports ?? "")
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter((s) => /^[A-Z]{2}$/.test(s));
  // ВНЖ — по порядку паспортов; один код — у всех в машине (RoadbookInputs обрежет по числу паспортов).
  const res = (args.residence ?? "").split(",").map((s) => s.trim().toUpperCase()).filter((s) => /^[A-Z]{2}$/.test(s));
  const residences = res.length === 1 ? travelers.map(() => res[0]) : res;
  const assumed = { cons: args.consumption == null, fuel: args.fuel == null };
  const named = args.fuel == null ? null : fuelKey(args.fuel);
  const fuel = named ?? rb.typical_fuel ?? "diesel";
  const fuelUnknownWord = args.fuel != null && named === null ? args.fuel : null;
  const consumption = args.consumption ?? rb.typical_cons ?? 10;
  const inputs: Record<string, unknown> = {
    travelers,
    residences,
    kids: args.kids,
    pets: args.pets,
    plates: args.plates?.toUpperCase(),
    weight: args.weight ?? (args.vehicle_class === "heavy" ? "gt35" : undefined),
    vehicle_class: args.vehicle_class ?? "van",
    height: args.height,
    length: args.length,
    fuel,
    cons: consumption,
    tank: args.tank,
    date: args.start_date,
    hpd: args.hours_per_day,
    round: args.round_trip,
    avoid_tolls: args.avoid_tolls,
    currency,
  };
  return { inputs, fuel, consumption, assumed, fuelUnknownWord };
}

/** Статус сборки: один запрос к API на роудбук раз в секунду, сколько бы его ни опрашивали. */
const statusCache = new Map<string, { at: number; p: Promise<{ status: string; progress?: Record<string, unknown> | null }> }>();
function roadbookStatus(code: string) {
  const hit = statusCache.get(code);
  if (hit && Date.now() - hit.at < 1000) return hit.p;
  const p = apiGet<{ status: string; progress?: Record<string, unknown> | null }>(`/api/roadbook/${code}/status`);
  statusCache.set(code, { at: Date.now(), p });
  if (statusCache.size > 500) statusCache.clear();
  return p;
}

const createRoadbook = (args: Args, locale: string, inputs: Record<string, unknown>, places: string[] = args.waypoints, ask = false) =>
  apiPost<{ code: string; url: string; status: string; points: Array<{ name: string; country_code: string | null; approximate?: string; requested?: string }> }>(
    "/api/roadbook/from-places",
    { places, name: args.waypoints.join(" — ").slice(0, 80), locale, inputs, ...(ask ? { ambiguity: "ask" } : {}) }
  );

/**
 * Картинка маршрута (PNG с сайта) — для клиентов без наших карточек: её видно в любом чате,
 * как static_map_image_tool у Mapbox. Не вышло — ответ без картинки, ссылки остаются в тексте.
 */
async function routeMapImage(code: string, locale: string): Promise<string | null> {
  try {
    const res = await fetch(`${BASE_URL}/api/roadbook/${code}/map.png?locale=${locale}&source=${SOURCE_TAG}`, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok || !(res.headers.get("content-type") ?? "").startsWith("image/png")) {
      process.stderr.write(`[openvan-mcp] route map ${code}: HTTP ${res.status} ${res.headers.get("content-type")}\n`);
      return null;
    }
    return Buffer.from(await res.arrayBuffer()).toString("base64");
  } catch (e) {
    process.stderr.write(`[openvan-mcp] route map ${code}: ${e instanceof Error ? e.message : String(e)}\n`);
    return null;
  }
}

/** Что нужно plan_road_trip, чтобы спросить человека (elicitation), а не угадывать место. */
export type ElicitContext = {
  canElicit: boolean;
  /** Спросить человека прямо сейчас (соединения 2025-го года); undefined — не ответил, отказался или истекло время. */
  ask?: (message: string, requestedSchema: Record<string, unknown>) => Promise<Record<string, unknown> | undefined>;
  inputResponses?: Record<string, unknown>;
  requestState?: string;
};

type Candidate = { name: string; country_code: string; country: string; population: number; query: string };

const ASK_TEXT: Record<string, (place: string) => string> = {
  en: (p) => `Several places are called "${p}". Which one do you mean?`,
  ru: (p) => `«${p}» — так называется несколько мест. Какое вы имеете в виду?`,
  de: (p) => `Es gibt mehrere Orte namens „${p}“. Welchen meinen Sie?`,
  fr: (p) => `Plusieurs lieux s'appellent « ${p} ». Lequel voulez-vous dire ?`,
  es: (p) => `Hay varios lugares llamados «${p}». ¿Cuál quiere decir?`,
  pt: (p) => `Há vários lugares chamados «${p}». Qual deles?`,
  tr: (p) => `"${p}" adında birden fazla yer var. Hangisini kastediyorsunuz?`,
};

/** Ответы на прошлые вопросы — в requestState: в повторном запросе приходят только свежие ответы. */
function parseAnswers(state: string | undefined): Record<string, string> {
  try {
    const v = state ? JSON.parse(state) : {};
    return v && typeof v === "object" ? (v as Record<string, string>) : {};
  } catch {
    return {};
  }
}

/**
 * Неоднозначное место: «Valencia» — Испания или Венесуэла. Клиент умеет спрашивать
 * (elicitation) — спрашиваем человека; не умеет — отвечаем списком вариантов, и модель
 * спрашивает сама. Раньше сайт молча брал самый населённый город (Венесуэлу).
 */
async function createWithClarification(args: Args, locale: string, inputs: Record<string, unknown>, ectx?: ElicitContext) {
  const places = [...args.waypoints];
  const answers = parseAnswers(ectx?.requestState);
  const asked = new Set<string>();
  for (let round = 0; ; round++) {
    try {
      return { created: await createRoadbook(args, locale, inputs, places, true) };
    } catch (e) {
      const body = (e instanceof OpenVanApiError ? e.body : null) as { error?: string; failed?: string; candidates?: Candidate[] } | null;
      if (!(e instanceof OpenVanApiError) || e.status !== 409 || body?.error !== "ambiguous" || !body.candidates?.length || round > 10) throw e;
      const index = places.indexOf(body.failed ?? "");
      const key = `place_${index}`;
      const queries = body.candidates.map((c) => c.query);
      const view = inputResponse(ectx?.inputResponses, key);
      const given = answers[key] ?? (view.kind === "elicit" && view.action === "accept" ? String(view.content?.place ?? "") : "");
      if (index >= 0 && queries.includes(given)) {
        places[index] = given;
        answers[key] = given;
        continue;
      }
      const list = body.candidates.map((c) => `${c.name}, ${c.country}`).join("; ");
      if (index >= 0 && ectx?.ask && !asked.has(key)) {
        asked.add(key);
        const message = (ASK_TEXT[locale] ?? ASK_TEXT.en)(body.failed ?? "");
        const reply = await ectx
          .ask(message, { type: "object", properties: { place: { type: "string", enum: queries, description: list } }, required: ["place"] })
          .catch((err) => {
            console.error(`[plan_road_trip] elicitation: ${err instanceof Error ? err.message : String(err)}`);
            return undefined;
          });
        const picked = String(reply?.place ?? "");
        if (queries.includes(picked)) {
          places[index] = picked;
          answers[key] = picked;
          continue;
        }
      }
      if (index >= 0 && ectx?.canElicit && view.kind === "missing") {
        const message = (ASK_TEXT[locale] ?? ASK_TEXT.en)(body.failed ?? "");
        return {
          ask: inputRequired({
            inputRequests: {
              [key]: inputRequired.elicit({
                message,
                requestedSchema: z.object({ place: z.enum(queries as [string, ...string[]]).describe(list) }),
              }),
            },
            requestState: JSON.stringify(answers),
          }),
        };
      }
      const text = `"${body.failed}" matches several places: ${body.candidates.map((c) => c.query).join("; ")}. Ask the user which one they mean, then call plan_road_trip again with that exact name in waypoints.`;
      return {
        clarify: {
          content: [{ type: "text" as const, text }],
          structuredContent: { nodata: true, message: text, ambiguous: { place: body.failed, candidates: body.candidates }, locale },
        },
      };
    }
  }
}

// ------------------------------------------------------------------
// get_roadbook_build_status — только для карточки: ход сборки, как экран роудбука
// ------------------------------------------------------------------

export const roadbookBuildStatusInput = {
  ...planRoadTripInput,
  waypoints: planRoadTripInput.waypoints.optional(),
  code: z.string().regex(/^[a-z0-9]{5}$/).optional().describe("Roadbook code from a previous call."),
};

export async function getRoadbookBuildStatus(args: Partial<Args> & { code?: string }) {
  const locale = args.locale ?? "en";
  const rb = await roadbookTexts(locale);
  let code = args.code;
  let url: string | null = null;
  if (!code) {
    if (!args.waypoints?.length) {
      return { content: [{ type: "text" as const, text: "Pass code or waypoints." }], isError: true };
    }
    const full = { vehicle_class: "van", ...args } as Args;
    const { inputs } = tripInputs(full, rb, (args.currency ?? "EUR").toUpperCase());
    const created = await createRoadbook(full, locale, inputs);
    code = created.code;
    url = `${SITE}${created.url}`;
  }
  const st = await roadbookStatus(code).catch(() => ({ status: "pending", progress: null }));
  return {
    content: [{ type: "text" as const, text: `Roadbook ${code}: ${st.status}` }],
    structuredContent: {
      mode: "building",
      code,
      url,
      status: st.status,
      progress: st.progress ?? null,
      steps: rb.build_steps ?? null,
      title: rb.building_title ?? null,
    },
  };
}

export async function planRoadTrip(args: Args, ectx?: ElicitContext) {
  const locale = args.locale ?? "en";
  const currency = (args.currency ?? "EUR").toUpperCase();
  const rb = await roadbookTexts(locale);
  const { inputs, fuel, consumption, assumed, fuelUnknownWord } = tripInputs(args, rb, currency);

  // 1. Роудбук — тем же путём, что мастер на сайте.
  let created: Awaited<ReturnType<typeof createRoadbook>>;
  try {
    const r = await createWithClarification(args, locale, inputs, ectx);
    if (r.ask) return r.ask;
    if (r.clarify) return r.clarify;
    created = r.created!;
  } catch (e) {
    const body = (e instanceof OpenVanApiError ? e.body : null) as { message?: string; error?: string } | null;
    const reason = String(body?.message ?? body?.error ?? "error").replace(/\.$/, "");
    const hint = /another country/.test(reason) ? "" : /Place not found:.*,/.test(reason) ? " Pass the nearest town instead, or its coordinates as \"lat,lng\"." : " Add a country to an ambiguous place name.";
    return { content: [{ type: "text" as const, text: `The trip could not be planned: ${reason}.${hint}` }], isError: true };
  }
  const roadbookUrl = `${SITE}${created.url}`;

  // 2. Сборка маршрута идёт в очереди.
  let status = created.status;
  const deadline = Date.now() + BUILD_WAIT_MS;
  while (status !== "ready" && status !== "failed" && Date.now() < deadline) {
    await sleep(1500);
    status = (await roadbookStatus(created.code).catch(() => ({ status }))).status;
  }
  if (status === "failed") {
    // Куда легли названия: «нет дороги» почти всегда значит точку не в той стране (09.12: «Mora» → Камерун).
    const where = created.points.map((p) => `${p.name} (${p.country_code ?? "?"})`).join(", ");
    return { content: [{ type: "text" as const, text: `No road route between these places (sea crossing, closed border or no road network). Places were resolved as: ${where} — if one landed in the wrong country, add the country to its name and call plan_road_trip again. Roadbook: ${roadbookUrl}` }], isError: true };
  }
  if (status !== "ready") {
    return {
      content: [{ type: "text" as const, text: `The roadbook is still being built (long routes take up to a minute): ${roadbookUrl}. Call plan_road_trip again with the same arguments in a minute — it will return the finished plan.` }],
    };
  }

  // 3. Данные роудбука, тексты и визовые правила — те же, что получает страница.
  const [resp, texts, hazards] = await Promise.all([
    apiGet<{ payload: Record<string, unknown> & { route: { countries?: Array<{ cc: string }> }; visaPreload?: { key: string; data: unknown } } }>(`/api/roadbook/${created.code}/payload/${locale}`),
    Promise.resolve(rb.texts),
    // Обстановка у маршрута меняется каждый час — страница тоже берёт её отдельно (page.js).
    apiGet<Record<string, unknown>>(`/api/roadbook/${created.code}/hazards`).catch(() => ({ failed: true })),
  ]);
  const payload = resp.payload;
  payload.hazards = hazards;
  const norm = (payload.roadbook as { inputs?: Record<string, unknown> } | undefined)?.inputs ?? inputs;

  // Ключ визового запроса — в том же порядке, что loadVisa() на странице: совпал с visaPreload → готовый ответ.
  const params = new URLSearchParams({ t: [...new Set((payload.route.countries ?? []).map((c) => c.cc))].join(","), locale });
  if (norm.weight) params.set("w", String(norm.weight));
  if (Array.isArray(norm.travelers) && norm.travelers.length) params.set("p", norm.travelers.join(","));
  if (norm.plates) params.set("plate", String(norm.plates));
  let visa: unknown = { legs: [] };
  if (payload.visaPreload && payload.visaPreload.key === params.toString()) {
    visa = payload.visaPreload.data;
  } else {
    const v = await apiGet<{ success?: boolean; data?: unknown }>(`/api/visa/route?${params.toString()}`).catch(() => null);
    if (v?.success && v.data) visa = v.data;
  }

  // 4. План — движком роудбука.
  const result = await runPlan({ enginePath: enginePath(), payload, inputs: norm, visa, texts, units: rb.units ?? {}, locale, currency });
  if (!result.ok || !result.summary) {
    return { content: [{ type: "text" as const, text: `The roadbook is ready, but the plan could not be computed here (${result.error}). Open it: ${roadbookUrl}` }], isError: true };
  }
  const s = result.summary;

  // --- текст для модели ---
  const money = (n: number | null) => (n == null ? "—" : `${n} ${s.currency}`);
  const lines: string[] = [
    `Road trip ${args.waypoints.join(" → ")}${args.round_trip ? " and back" : ""}: ${s.distance_km} km, ~${s.hours} h of driving, ${s.drive_days} driving day(s)${s.trip_days ? `, ${s.trip_days} day(s) in total` : ""}${s.first_day ? `, ${s.first_day} – ${s.end_date}` : ""}.`,
  ];
  // Гостиницы или кемпинга нет на карте — маршрут идёт до их города, и человек должен это знать.
  const approx = created.points.filter((p) => p.approximate);
  if (approx.length) {
    lines.push(`NOT EXACT, tell the user: ${approx.map((p) => `"${p.requested}" is not on the map, the route goes to ${p.approximate}`).join("; ")}. For the exact spot pass its coordinates as "lat,lng".`);
  }
  if (s.totals) {
    lines.push(
      `Budget: fuel ${s.totals.fuel_unknown ? "unknown" : money(s.totals.fuel)}${assumed.cons ? ` (ASSUMED typical camper: ${fuel}, ${consumption} l/100 km — ask the user for their vehicle's consumption and call again)` : ""}, tolls ${money(s.totals.tolls)}, vignettes ${money(s.totals.vignettes)}, ferries ${money(s.totals.ferries)} — total ${s.totals.fuel_unknown ? "without fuel " : ""}${money(s.totals.total)}${s.totals.roads_unknown.length ? ` (no toll data for ${s.totals.roads_unknown.join(", ")})` : ""}.`
    );
  }
  if (s.totals?.fuel_notes?.length) lines.push(`FUEL PRICE REPLACED, tell the user: ${s.totals.fuel_notes.join(" ")}`);
  if (fuelUnknownWord) lines.push(`"${fuelUnknownWord}" is not a fuel this planner can price: the budget is for ${fuel}. Tell the user.`);
  if (s.alert) lines.push("", `MAIN WARNING: ${s.alert.title}. ${s.alert.text}`);
  lines.push("", "Countries:");
  for (const c of s.countries) {
    lines.push(`- ${c.name} (${c.cc}): ${c.km} km${c.cost != null ? `, ≈ ${money(c.cost)}` : ""}`);
    for (const r of c.rows) {
      lines.push(`    ${r.key}: ${r.big ?? ""}${r.lines.length ? ` — ${r.lines.join(" ")}` : ""}`);
      for (const x of r.items ?? []) lines.push(`      ${x.name}: ${x.text}${x.url ? ` (${x.url})` : ""}`);
    }
  }
  if (s.terms.length) {
    lines.push("", "Time limits:");
    for (const x of s.terms) lines.push(`- ${x.names.join(", ")}: you — ${x.you}; vehicle — ${x.car}`);
  }
  if (s.borders?.length) {
    lines.push("", "Border crossings:");
    for (const b of s.borders) {
      lines.push(`- ${b.code}${b.name ? ` ${b.name}` : ""}${b.day ? ` (${b.day})` : ""}: ${b.hours.length ? b.hours.join("; ") : b.hours_unknown ? "opening hours unknown" : ""}`);
      for (const c of b.checks) lines.push(`    ${c.s}: ${c.t}`);
    }
  }
  if (s.schengen) lines.push(`Schengen: ${s.schengen.used} of 90 days used by this trip, ${s.schengen.left} left${s.schengen.over ? " — OVER THE LIMIT" : ""}.`);
  if (s.nights.length) lines.push("", `Overnights: ${s.nights.map((n) => `day ${n.day} ${n.city ?? "?"} (${n.km} km)`).join("; ")}.`);
  for (const g of s.checklist) {
    const bad = g.items.filter((i) => i.s === "bad" || i.s === "warn");
    if (bad.length) lines.push(`${g.id}: ${bad.map((i) => i.t).join("; ")}`);
  }
  const mapUrl = `${SITE}/api/roadbook/${created.code}/map.png?locale=${locale}`;
  const gpxUrl = `${SITE}/api/roadbook/${created.code}/route.gpx?locale=${locale}`;
  lines.push(
    "",
    `Full roadbook (map, day by day, edit and share): ${roadbookUrl}`,
    `Route map (PNG): ${mapUrl}`,
    `GPX for a navigator: ${gpxUrl}`,
    "Estimates; visa data is reference only — verify with the consulate."
  );
  const map = await routeMapImage(created.code, locale);

  return {
    content: [
      ...(map ? [{ type: "image" as const, data: map, mimeType: "image/png" }] : []),
      { type: "text" as const, text: lines.join("\n") + ATTRIBUTION_FOOTER },
    ],
    structuredContent: {
      mode: "trip",
      title: created.points.map((p) => p.name).join(" → "),
      round_trip: Boolean(args.round_trip),
      ...s,
      vehicle: { fuel, consumption, assumed },
      // Аргументы вызова — карточка повторяет его с другим расходом/топливом (кнопка «Пересчитать»).
      args: { ...args },
      url: roadbookUrl,
      locale: args.locale ?? null,
      source: "OpenVan.camp roadbook (CC BY 4.0)",
    },
  };
}
