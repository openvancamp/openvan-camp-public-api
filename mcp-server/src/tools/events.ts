import { z } from "zod";
import { apiGet, OpenVanApiError } from "../client.js";
import { SITE } from "../ui/bridge.js";
import { cardImage } from "../ui/widgets.js";

const EventSchema = z.object({
  slug: z.string(),
  event_name: z.string(),
  event_type: z.string().optional(),
  event_type_label: z.string().optional(),
  start_date: z.string().nullable().optional(),
  end_date: z.string().nullable().optional(),
  city: z.string().nullable().optional(),
  country_code: z.string().nullable().optional(),
  venue_name: z.string().nullable().optional(),
  official_url: z.string().nullable().optional(),
  status: z.string().optional(),
  url: z.string().optional(),
  image_url: z.string().nullable().optional(),
  country: z.object({ name: z.string().nullable().optional() }).nullable().optional(),
});

type EventRow = z.infer<typeof EventSchema>;

/** Событие для карточки: только то, что она рисует. */
function cardEvent(e: EventRow) {
  return {
    slug: e.slug,
    name: e.event_name,
    type: e.event_type ?? null,
    type_label: e.event_type_label ?? null,
    start: e.start_date ?? null,
    end: e.end_date ?? null,
    city: e.city ?? null,
    country_code: e.country_code ?? null,
    country_name: e.country?.name ?? null,
    venue: e.venue_name ?? null,
    image: cardImage(e.image_url),
    url: e.url ?? `${SITE}/en/event/${e.slug}`,
  };
}

const SOURCE = "OpenVan.camp (CC BY 4.0)";

const EventsResponseSchema = z.object({
  events: z.array(EventSchema),
  pagination: z
    .object({ total: z.number(), page: z.number(), limit: z.number() })
    .optional(),
});

export const listEventsInput = {
  status: z
    .enum(["upcoming", "ongoing", "past", "all"])
    .default("upcoming")
    .describe("Event time status."),
  type: z
    .enum(["expo", "festival", "forum", "meetup", "roadtrip"])
    .optional()
    .describe("Event type filter."),
  country: z
    .string()
    .length(2)
    .optional()
    .describe("ISO 3166-1 alpha-2 country code."),
  search: z
    .string()
    .optional()
    .describe("Free-text search in event name."),
  locale: z
    .enum(["en", "ru", "de", "fr", "es", "pt", "tr"])
    .default("en")
    .describe("Language of the conversation with the user: event names, cities and the card come in it. Always pass it when the user writes in one of these languages."),
  limit: z.preprocess((v) => (typeof v === "number" ? Math.min(Math.max(Math.round(v), 1), 50) : v), z.number().int().min(1).max(50)).default(15),
};

export async function listEvents(args: {
  status: string;
  type?: string;
  country?: string;
  search?: string;
  locale: string;
  limit: number;
}) {
  const raw = await apiGet("/api/events", {
    status: args.status,
    type: args.type,
    country: args.country,
    search: args.search,
    locale: args.locale,
    limit: args.limit,
  });
  const parsed = EventsResponseSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      content: [{ type: "text" as const, text: "Events endpoint returned unexpected data." }],
      isError: true,
    };
  }

  const { events, pagination } = parsed.data;
  if (events.length === 0) {
    return {
      content: [{ type: "text" as const, text: `No ${args.status} events match the filter.` }],
      structuredContent: { status: args.status, total: 0, events: [], locale: args.locale, source: SOURCE },
    };
  }

  const lines = events.map(
    (e) =>
      `• ${e.event_name}\n    ${formatWhen(e.start_date, e.end_date)} · ${[e.city, e.country_code].filter(Boolean).join(", ")} · ${e.event_type_label ?? e.event_type ?? ""}\n    ${e.url ?? e.official_url ?? ""}`
  );

  const header = pagination
    ? `${events.length} of ${pagination.total} ${args.status} events:`
    : `${events.length} ${args.status} events:`;

  return {
    content: [{ type: "text" as const, text: `${header}\n\n${lines.join("\n\n")}` }],
    structuredContent: {
      status: args.status,
      total: pagination?.total ?? events.length,
      events: events.map(cardEvent),
      locale: args.locale,
      source: SOURCE,
    },
  };
}

function formatWhen(start?: string | null, end?: string | null): string {
  if (!start) return "TBA";
  if (!end || end === start) return start;
  return `${start} → ${end}`;
}

// ------------------------------------------------------------------
// get_event — single event details
// ------------------------------------------------------------------

export const getEventInput = {
  slug: z.string().describe("Event slug from list_events, e.g. caravan-salon-duesseldorf-2027. A slug without the year (cmt-stuttgart) or the event page URL also works."),
  locale: z
    .enum(["en", "ru", "de", "fr", "es", "pt", "tr"])
    .default("en")
    .describe("Language of the conversation with the user. Always pass it when the user writes in one of these languages."),
};

/** Ссылка на страницу события вместо slug (журнал MCP, 25.11): «https://openvan.camp/en/event/outventure-berlin-2026». */
function slugFromInput(value: string): string {
  const v = value.trim();
  const m = v.match(/\/event\/([^/?#]+)/);
  return m ? decodeURIComponent(m[1]) : v;
}

type Suggestion = { slug: string; event_name: string; start_date?: string | null; status?: string };

export async function getEvent({ slug: input, locale }: { slug: string; locale: string }) {
  const slug = slugFromInput(input);
  try {
    const raw = await apiGet(`/api/event/${encodeURIComponent(slug)}`, { locale });
    const parsed = EventSchema.extend({
      description: z.string().nullable().optional(),
      summary: z.string().nullable().optional(),
      organizer: z.string().nullable().optional(),
      admission_price: z.string().nullable().optional(),
      latitude: z.number().nullable().optional(),
      longitude: z.number().nullable().optional(),
    }).safeParse(raw);

    if (!parsed.success) {
      return {
        content: [{ type: "text" as const, text: `Unexpected shape for event "${slug}".` }],
        isError: true,
      };
    }

    const e = parsed.data;
    const matchedFrom = (raw as { matched_from?: string }).matched_from;
    const lines = [
      `${e.event_name}`,
      matchedFrom ? `(No event "${matchedFrom}" — this is the matching edition, slug ${e.slug}.)` : null,
      `Type: ${e.event_type_label ?? e.event_type ?? "—"}`,
      `When: ${formatWhen(e.start_date, e.end_date)}`,
      `Where: ${[e.venue_name, e.city, e.country_code].filter(Boolean).join(", ")}`,
      e.organizer ? `Organizer: ${e.organizer}` : null,
      e.admission_price ? `Price: ${e.admission_price}` : null,
      e.official_url ? `Official: ${e.official_url}` : null,
      e.url ? `On OpenVan.camp: ${e.url}` : null,
      e.summary ? `\n${e.summary}` : null,
      e.description && !e.summary ? `\n${e.description}` : null,
    ].filter(Boolean);

    return {
      content: [{ type: "text" as const, text: lines.join("\n") }],
      structuredContent: {
        event: {
          ...cardEvent(e),
          organizer: e.organizer ?? null,
          price: e.admission_price ?? null,
          official_url: e.official_url ?? null,
          summary: (e.summary ?? e.description ?? "").slice(0, 600) || null,
        },
        locale,
        source: SOURCE,
      },
    };
  } catch (err) {
    // 429/5xx — общий текст «повторите позже» в withAttribution, а не «не найдено».
    // 400 — nginx не принял адрес («../..» в slug): такого события тоже нет.
    if (err instanceof OpenVanApiError && err.status !== 404 && err.status !== 400) throw err;
    // Не найдено: сайт присылает похожие события (slug из тех же слов, предстоящие первыми).
    const suggestions = ((err instanceof OpenVanApiError ? (err.body as { suggestions?: Suggestion[] } | null)?.suggestions : null) ?? []).slice(0, 5);
    const hint = suggestions.length
      ? `\nSimilar events (call get_event with one of these slugs):\n${suggestions.map((e) => `- ${e.slug}: ${e.event_name}${e.start_date ? `, ${e.start_date}` : ""}${e.status ? ` (${e.status})` : ""}`).join("\n")}`
      : "\nFind the slug with list_events (search by name, country or dates).";
    return {
      content: [{ type: "text" as const, text: `Event "${slug}" not found.${hint}` }],
      isError: true,
    };
  }
}
