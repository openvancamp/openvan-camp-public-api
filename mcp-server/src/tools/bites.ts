import { z } from "zod";
import { apiGet, OpenVanApiError } from "../client.js";
import { ATTRIBUTION_FOOTER } from "../config.js";
import { SITE } from "../ui/bridge.js";

/**
 * Bug Season — /api/bites/place: кто кусает в месте в выбранный месяц (18 групп, уровни 0–3 по месяцам).
 * Главная ловушка для модели: null и «скрытые» группы — «не изучено / не подтверждено», а не «насекомых нет».
 */

function text(value: string, isError = false) {
  return { content: [{ type: "text" as const, text: value }], ...(isError ? { isError: true } : {}) };
}

// Уровни — обычный сезон по прошлым годам, а не прогноз на этот год (решение владельца 29.11.2026): «бывает много / бывает невыносимо».
const LEVEL = ["usually none", "tolerable", "can be many", "can be unbearable"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const STATUS: Record<string, string> = {
  studied: "confirmed by 2+ independent sources",
  signal: "one source",
  model: "weather-model estimate (approximate)",
  records_only: "recorded here, season not studied",
};

export const getBitingInsectsInput = {
  place: z
    .string()
    .min(2)
    .max(120)
    .optional()
    .describe('Place name in any language, "City, Country" to disambiguate (e.g. "Kiruna", "Paris, France"). Omit when passing lat and lng.'),
  lat: z.number().min(-90).max(90).optional().describe("Latitude of any point, instead of a place name."),
  lng: z.number().min(-180).max(180).optional().describe("Longitude of any point, instead of a place name."),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD")
    .optional()
    .describe("Travel date YYYY-MM-DD, default today. Seasons are monthly: only the month is used."),
  locale: z.string().optional().describe("Language of names: en, ru, de, fr, es, pt, tr."),
};

type Group = {
  group: string;
  name: string;
  icon_url: string;
  active: string;
  status: string;
  scope: string | null;
  level: number | null;
  levels: Array<number | null> | null;
  peak_months: number[];
  year_round: boolean;
  sources: string[];
  source_notes?: string[];
  verified_at: string | null;
  hint: string | null;
  evidence: string;
  hotspot: string | null;
  variability: { varies_by_year: boolean; peak: { from: string; to: string } | null } | null;
};

type PlaceResponse = {
  date: string;
  place: { city: string; admin1: string | null; country_code: string; lat: number; lng: number };
  country: string;
  groups: Group[];
  hidden: Array<{ group: string; name: string; status: string; reason: string }>;
};

export async function getBitingInsects({ place, lat, lng, date, locale }: { place?: string; lat?: number; lng?: number; date?: string; locale?: string }) {
  if (lat === undefined || lng === undefined) {
    if (!place) {
      return text("Pass a place name, or lat and lng.", true);
    }
  }
  let d: PlaceResponse;
  try {
    d = await apiGet<PlaceResponse>("/api/bites/place", {
      ...(lat !== undefined && lng !== undefined ? { lat, lng } : { place }),
      ...(date ? { date } : {}),
      locale,
    });
  } catch (e) {
    if (e instanceof OpenVanApiError && e.status === 404) {
      const body = (e.body ?? {}) as { error?: string };
      return text(`${body.error ?? "No city near this place"}. Pass lat and lng of the place instead.`);
    }
    throw e;
  }

  const month = Number(d.date.slice(5, 7));
  const where = [d.place.city, d.place.admin1, d.country].filter(Boolean).join(", ");
  const lines = d.groups.map((g) => {
    const lvl = g.level === null ? "season not studied" : `${g.level} ${LEVEL[g.level]}`;
    const peak = g.year_round ? "year-round" : g.peak_months.length ? `peak ${g.peak_months.map((m) => MONTHS[m - 1]).join(", ")}` : "";
    const extra = [
      peak,
      STATUS[g.evidence] ?? g.status,
      g.scope === "country_hint" ? "whole-country data, rough" : "",
      g.hotspot ? `local hotspot: ${g.hotspot}` : "",
      g.variability
        ? g.variability.peak
          ? `strength varies by year, usual peak ${g.variability.peak.from}–${g.variability.peak.to}`
          : "strength varies by year"
        : "",
      g.hint === "near_large_river" ? "near a large river: more mosquitoes" : "",
      g.sources.length ? `sources: ${g.sources.slice(0, 2).join(" ")}` : "",
      ...(g.source_notes ?? []),
    ].filter(Boolean);
    return `- ${g.name}: ${lvl} (bites ${g.active})${extra.length ? ` — ${extra.join("; ")}` : ""}`;
  });

  const lang = locale ?? "en";
  const card = {
    mode: "bites",
    country_code: d.place.country_code,
    name: d.place.city,
    region: d.place.admin1,
    date: d.date,
    month,
    groups: d.groups.map((g) => ({
      group: g.group,
      name: g.name,
      icon_url: g.icon_url,
      level: g.level,
      levels: g.levels,
      evidence: g.evidence,
      peak_months: g.peak_months,
      year_round: g.year_round,
      hotspot: g.hotspot,
    })),
    hidden: d.hidden.length,
    url: `${SITE}/${lang}/tools/bug-season`,
    locale: locale ?? null,
    source: "OpenVan.camp Bug Season (CC BY 4.0)",
  };

  return {
    ...text(
      `Biting insects near ${where} in ${MONTHS[month - 1]} (${d.date}). Levels describe the usual season from past years, not a forecast for this year: 0 usually none, 1 tolerable, 2 can be many, 3 can be unbearable.\n` +
        (lines.length ? lines.join("\n") : "No group is confirmed at this place.") +
        (d.hidden.length
          ? `\n\n${d.hidden.length} more groups are not confirmed at this place (${d.hidden.map((h) => h.name).join(", ")}) — not confirmed is not the same as absent.`
          : "") +
        `\n\n"Season not studied" and an empty list mean OpenVan.camp has no data, never that there are no insects. Intensity varies from year to year and nobody can predict it: say "usually" / "can be", never promise a calm or a bad month. Weather-model estimates are approximate. Details: ${card.url}${ATTRIBUTION_FOOTER}`
    ),
    structuredContent: card,
  };
}
