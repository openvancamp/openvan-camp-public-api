# Changelog

## 2027-01-02

### Fixed — MCP v0.20.1, API 1.15.0
- `plan_road_trip` and `POST /api/route-cost`: a country without a price for the chosen fuel is now priced with the
  closest fuel for the same engine, or with the world median when there is none, and the answer says so
  (`totals.fuel_notes` in MCP; `notices`, `fuel_used` and `price_basis` in the API).
- Kilometres travelled on a ferry no longer count as fuel used (`ferry_km` in the API).
- `plan_road_trip`: `fuel` understands grade names such as `premium diesel` or `SP98`.

### Added — MCP v0.20.0
- `get_country_food_prices`: shop prices — a weekly basket for two and up to 20 products in local currency and USD, the
  change in a month and a year, prices by region, the official food price index.
- `compare_food_prices`: says where food is cheaper by current shop prices (the weekly basket, or the products known in
  both countries), and by the price level index only when there are no prices to compare. Product-by-product prices in USD.
- `rank_food_prices`: ranks by the weekly basket by default; `product` ranks by one product, `product=index` by the price
  level index as before.
- Only openly licensed price sources are used, and every answer names them.

### Added — MCP v0.19.0 (first published in 0.20.0)
- `get_fuel_prices`: `fuel` takes the word people use in the country (`motorin`, `gazole`, `nafta`, `95`) and answers which
  fuel it is and what it costs. Fuel answers show the name on the pump with its translation.

### Added — API 1.15.0
- `GET /api/vanbasket/countries` and `/compare`: `include=prices`; `GET /api/vanbasket/countries/{code}`:
  `include=prices,history,regions`.
- `GET /api/vanbasket/compare`: `verdict`, `verdict_diff_percent`, `verdict_basis`, `verdict_products`. The old fields
  `diff_percent`, `budget_100` and `cheaper` are unchanged and compare the price level index only.

### Added — API 1.14.0
- `GET /api/fuel/prices`: `fuel` (a local fuel word; `fuel_match` lists the price keys it means) and `fuel_names` — the name
  on the pump and its translation, in the language of `locale`.

## 2026-12-30

### Added — MCP v0.18.0
- `plan_road_trip`: optional `height` (1–5 m) and `length` (2–25 m). Tolls and ferries priced by vehicle size use the
  matching category in the budget. The sizes change the price only, not the route.

### Added — API 1.13.1, JS SDK 1.7.1
- `POST /api/roadbook/from-places`: `inputs.height` and `inputs.length` are documented and typed.

### Added — API 1.13.0
- `GET /api/tolls/route`: optional `height` (1–5 m) and `length` (2–25 m). Where the operator prices by height or
  length, the matching category is used. The sizes change the price only, not the route, and come back in
  `vehicle_dimensions`. Without them a `van` is a campervan 2.65 m high and 6 m long.

### Added — MCP v0.17.0
- `estimate_route_tolls`: the same optional `height` and `length`.

### Added — JS SDK 1.7.0, Python SDK 0.6.0
- Toll route estimate: `height` and `length`.

### Data
- Toll roads: six more priced sections in France and updated prices in Argentina.

### Fixed — MCP v0.16.1
- `get_ferry_schedule`: ferry ports are named in the language of the answer when OpenStreetMap or the nearest town has
  a name in it.
- `plan_road_trip`: the "Roads" row shows the known part of the tolls when only some of them could be checked; "no
  data" is left for countries where nothing is known.

### Data
- Ferries: more official operator and ticket sites and more vehicle fares; the Sarikei – Daro line (Sarawak,
  Malaysia) removed: a bridge has replaced it.

## 2026-12-29

### Added — API 1.12.0
- `GET /api/vansky/weather/{code}` and `/{code}/{city}`: `alerts` — official warnings of national weather services, in
  force or starting within 48 hours: type, severity (`caution`, `severe`), title in the requested language, start and
  end in local time, original text, issuer and link. An empty list does not mean there is no danger: not every service
  publishes its warnings.
- When a warning makes an awning unsafe (wind, thunderstorm, heavy rain and similar), a city's `awning_status` is
  `danger` and the advice says why.

### Added — MCP v0.16.0
- `get_country_travel_weather`, `get_city_travel_weather`, `get_country_travel_brief`: official weather warnings come
  with the weather and are shown on the weather card.

## 2026-12-28

### Fixed — MCP v0.15.7
- `plan_road_trip`, `estimate_route_tolls`: "Denver, CO", "Seattle, WA", "Calgary, AB" and other cities with a US,
  Canadian or Australian state code are found (the code was read as a country name); addresses with a house number too.
- The same tools: when a hotel, campsite or park is not on the map, the route goes to its town instead of being
  refused, and the answer says that the point is not exact.
- `get_route_visa_rules`, `check_visa_rules`: a large city ("Miami") is read as its country, and names that are not
  recognised are listed in the answer instead of being dropped silently.
- `list_events`: common other names of the status filter are understood.
- `get_license_plate_image`, `get_event`: malformed input gets a clear answer instead of a server error.

## 2026-12-15

### Fixed — MCP v0.15.6
- `get_city_travel_weather`, `get_city_climate`: other cities with the same name are listed with their country code
  ("Córdoba (Andalucía, España) country_code=ES"), so the agent can ask again for the right one; repeated names are
  shown once.
- `get_biting_insects`: our analysis of traveller reviews (Park4Night, iOverlander, GoVanLife) is named in words
  instead of a link to openvan.camp itself.
- `get_ferry_schedule`: berth numbers from OpenStreetMap terminal names are not shown in the line ends ("Dover", not
  "Dover 9").
- `estimate_route_tolls`, `plan_road_trip`: the Oslo toll ring (Fjellinjen) is charged; old roadbooks recalculate
  tolls when the calculation changes.

### Fixed — MCP v0.15.5
- `check_license_plate`, `get_license_plate_image`: a plate with the region in one string ("А123ВС 77" for Russia) is
  understood, and so is a separate `region` for countries that print the code first (Germany `region: "M"`); the region
  code is not repeated in the answer ("W 12345A", not "W 12345A W").
- `search_stories`: when no headline has all the words, the words that do match are used, else the rarest one
  ("karavan İspanya" finds the Spain stories).
- Argument names agents guess: `country` in `get_fuel_prices`, `get_city_travel_weather` and `find_ferries`,
  `country_code` in `list_events`, and a list in `countries` of `get_route_visa_rules` now work instead of being
  ignored (a filter that was dropped returned every country or every event). These argument fixes now also apply to
  the npm package over stdio; before, only the hosted server applied them.

### Fixed — MCP v0.15.4
- `find_ferries`: `query` finds Greek lines written in Latin letters ("Bari", "Igoumenitsa" find "Μπάρι - Κέρκυρα",
  "Ηγουμενίτσα - Πάτρα"); port names from bookings are searched too.
- `get_ferry_schedule`: a pier without its own name is named after the nearby town in English, not in Russian
  ("Sámi" instead of "Возле Сами").
- `check_license_plate`: the region code at the start of the number is recognized (Germany "M AB 1234" → M, Munich;
  Austria, Poland), and `region: "M"` with `number: "AB 1234"` is checked as "M AB 1234".
- `search_stories`: several words are matched as words, not as one exact phrase ("vanlife Norway" finds the Norway
  stories); when no headline has all words, headlines with more of them come first.
- `get_biting_insects`: a season of twelve zeros from a model or search signal means "not studied", not "no insects":
  the group is shown as "found here" without levels or hidden.
- `estimate_route_tolls`, `plan_road_trip`: a bridge or ferry is charged for every passage (a loop over the Øresund
  Bridge pays twice); stretches under 0.5 km are no longer listed.

### Fixed — MCP v0.15.3
- `plan_road_trip`, `estimate_route_tolls`: a smaller town with the same name next to the rest of the trip wins over a
  bigger namesake far away ("Mora" between Trondheim and Jönköping is Mora, Sweden, not Mora, Cameroon). Before, the
  trip went to Africa and could not be built. "London, Paris" still means France.
- `plan_road_trip`: waits up to 60 s for the roadbook; when no road route exists, the answer lists where each place
  resolved (name and country) so the assistant can add a country to the wrong one.
- `estimate_route_tolls`: when the routing engine fails, the answer lists where the places resolved instead of only
  "temporarily unavailable".
- `compare_fuel_prices` with `fuel_type: "all"` for one country returns all fuel prices of that country
  (`get_fuel_prices`).

## 2026-12-07

### Fixed — MCP v0.15.2
- `get_event`: a slug without the year (`cmt-stuttgart`) returns the nearest upcoming edition (or the only one), and
  the event page URL works as a slug. When nothing matches, the answer lists up to 5 similar events to call again.
  The schema example is a real slug (`caravan-salon-duesseldorf-2027`).
- `get_event`: 429 and 5xx from the API are reported as "retry in a minute", not as "event not found".
- `plan_road_trip`: "City, Region, Country" is found ("Санкт-Петербург, Флорида, США" = St. Petersburg, FL);
  before, a country after the region made the place "not found".
- API: `GET /api/event/{slug}` adds `matched_from` when it answered for a slug without the year; its 404 carries
  `suggestions`.

## 2026-12-06

### Fixed — MCP v0.15.1
- `plan_road_trip`: the other places of a trip settle an ambiguous name without a question also when every place is
  ambiguous or far away (Valencia + Barcelona, Valencia + Lyon = Spain; Tripoli + Beirut = Lebanon).
- `plan_road_trip`: a place with a region of another country after a comma is now found there
  ("Санкт-Петербург, Флорида" = St. Petersburg, FL) instead of being reported as not found.
- `plan_road_trip`: on 2025-era connections the question about an ambiguous place waits at most 25 s; then the
  answer lists the candidates (before, the call hung until the client timed out).
- `plan_road_trip`: one checklist item for an entry condition shared by several countries (Schengen visa C was listed
  once per country); the 1968 driving permit lists every country on the route that accepts it.
- Links in answers and cards follow `locale` in every tool (`/ru/…`, not `/en/…`).
- Fuel tools: country names in the answer language (no abbreviations such as "Bih"); XN = Northern Cyprus,
  KU = Iraqi Kurdistan.

### Added — MCP v0.15.0
- `plan_road_trip` returns a PNG map of the route inline (it shows in any chat client, not only where the interactive
  cards work) and links to the map and to a GPX file of the route for a navigator.
- `plan_road_trip` asks which place is meant when a name is shared by large cities in several countries
  (Valencia: Spain or Venezuela), through MCP elicitation when the client supports it; otherwise it answers with the
  candidates so the assistant can ask. Another place of the same trip settles the country without a question
  (Valencia + Madrid = Spain). A place with a region after a comma that is found only in another country
  ("Санкт-Петербург, Флорида") is reported as not found instead of being placed in the wrong country.
- Every answer ends with a link to the matching page on openvan.camp (fuel prices of the country, visa pair,
  food prices, license plates…).
- Reference lists as MCP resources (`resources/list`, `resources/read`): `openvan://reference/fuel-types`,
  `openvan://reference/fuel-regions`, `openvan://reference/countries`, `openvan://reference/currency-rates`.
- API: `POST /api/roadbook/from-places` takes `ambiguity: "ask"` (409 with candidates).
- README: the licenses are stated separately — code MIT, data CC BY 4.0.

### Fixed — MCP v0.14.7
- The hosted server (`mcp.openvan.camp`) accepts more argument names that agents guess (MCP log 29.11–04.12);
  before, such calls failed with an input validation error.
  - `get_currency_rate`: `currency`, `source_currency`, `quote`, `quote_currency` are accepted next to `base` /
    `target` / `base_currency` / `target_currency`; `to` is optional (USD, or EUR when converting from USD).
  - `compare_fuel_prices`: `country` and `country_code` mean `country_codes`; a single country works.
- `find_cheapest_fuel`: European sub-regions `western_europe`, `northern_europe`, `southern_europe`,
  `eastern_europe`, `central_europe`, `balkans`, `scandinavia` return only their countries, not the whole of
  Europe (`nordics` on the hosted server means `scandinavia`).
- `diesel_regular` is removed from the fuel types: no country has it, so it always answered "no data". The hosted
  server reads it as `diesel`, and `autogas` / `gpl` as `lpg`.
- `get_fuel_prices` takes `region` and `currency`: one region of a country with regional prices (US states, Russian
  regions) by name, code or city, prices in local and the user's currency; the answer for one country is compact.
- Road trips: fuel in the USA is priced by state along the route; parking "nearby on the way" stays within half a
  day's drive of the night stop.
- `get_active_fires`: the `repeat` field marks repeated hotspots; trip warnings name only likely fires.

## 2026-12-02

### Fixed — MCP v0.14.6
- `find_cheapest_fuel`: `asia` and `south_america` always answered "no data", because the fuel API splits them
  into smaller regions (`middle_east`, `east_asia`, `south_asia`, `southeast_asia`, `central_asia`, `latam`).
  Now `asia` covers all of them plus Armenia, Azerbaijan, Georgia, Kazakhstan, Kyrgyzstan, Tajikistan and
  Uzbekistan; `south_america` covers South America; `north_america` adds Central America and the Caribbean.
- `rank_food_prices`: `north_america` and `south_america` always answered "no data" (the food API has one
  `americas` region); `asia` now includes the Middle East, as in `list_best_weather_countries`.
- The hosted server accepts `base_currency` / `target_currency` in `get_currency_rate`, and `worldwide`,
  `global`, `all`, `any` for the `world` region.

## 2026-11-30

### Fixed — MCP v0.14.5
- The hosted server (`mcp.openvan.camp`) accepts `base` / `target` for `from` / `to` in `get_currency_rate`, and
  more region names in `find_cheapest_fuel`, `rank_food_prices` and `list_best_weather_countries`: `balkans`,
  `scandinavia`, `nordics`, `baltics`, `iberia` mean `europe`; `australia`, `new_zealand`, `australasia` mean
  `oceania`. Before, such calls failed with an input validation error.

## 2026-11-29

### Changed — MCP v0.14.4
- `get_biting_insects`: levels are now worded as the usual season from past years, not a forecast for this year —
  `0` usually none, `1` tolerable, `2` can be many, `3` can be unbearable. Intensity varies from year to year and nobody
  can predict it, so the answer tells the model to say "usually" / "can be" and never promise a calm or a bad month.
  The tool description, the connector instructions and the card (7 languages) say the same.
  The API glossary `/api/bites/groups` → `definitions.level` and the new `definitions.usual_season` match it.
- Roadbook engine synced with the site (biting insects at overnight stops; `plan_road_trip` does not load them yet).

### Changed — MCP v0.14.3
- The `get_biting_insects` card links to the new Bug Season world map (`/{locale}/tools/bug-season`): month slider,
  filters by group and the season of any place on a click.

### Changed — MCP v0.14.2
- `plan_road_trip` annotations now match what it does: every call saves a new anonymous roadbook on openvan.camp
  and returns its link, so `readOnlyHint` and `idempotentHint` are `false` (`destructiveHint` stays `false`: nothing
  existing is changed or deleted). The description says so. The other 32 tools stay read-only.

### Fixed — MCP v0.14.1
- `get_biting_insects` no longer fails with "Cannot read properties of null" at places where a group's strength
  varies by year without a usual peak (black flies in Finnish Lapland): the answer says "strength varies by year".
- `plan_road_trip` and `get_route_visa_rules` accept `passports` as an array (`["DE"]`) as well as `"DE,RU"`.
- `region` names such as `western_europe` or `southern_europe` read as `europe` in `find_cheapest_fuel`,
  `rank_food_prices` and `list_best_weather_countries`.

### Added — Bug Season API, MCP v0.14.0, SDK JS 1.6.0 / Python 0.5.0, plugin 1.0.7
- Bug Season in the public API (`/api/bites/*`, OpenAPI 1.11.0): which biting, stinging and burning insects (and
  ticks and scorpions) to expect at a place in a given month — 18 groups for every country and its regions, level
  `0` none … `3` unbearable for each month, peak months, how the season is known (`status`, `methods`, `sources`,
  `verified_at`). `level: null` means "not studied", never "no insects"; a group in `hidden` is not confirmed at
  that place, not absent.
  - `GET /api/bites/place` — a point (`lat`, `lng`), a place name (`place`, any language) or a GeoNames id, and a date;
  - `GET /api/bites/route` — up to 25 dated stops (30 requests/minute);
  - `GET /api/bites/countries/{code}`, `GET /api/bites/coverage`;
  - `GET /api/bites/groups` — the 18 groups with icons and `definitions`, a glossary of every field.
- MCP: new tool `get_biting_insects` (33 read-only tools) with an interactive card: levels by group and a
  12-month strip.
- SDK: `ov.bites` in JavaScript (`place`, `route`, `country`, `groups`, `coverage`) and Python.
- Skills: `openvan-api` and `openvan-travel` explain the "not studied is not absent" rule.

## 2026-11-28

### Fixed — MCP v0.13.3
- The hosted server accepts more argument forms that AI agents send instead of the schema ones, so these calls no
  longer fail with "Input validation error":
  - `UK` and `EL` as country codes (mapped to `GB` and `GR`);
  - `country` instead of `country_code` in country tools, `query` / `q` instead of `search` in `search_stories`;
  - story categories in words (`Law & Regulations` → `law`); an unknown category is dropped and the text search
    does the work;
  - `order: "desc"` / `"asc"` in `rank_food_prices`;
  - `bbox` with spaces (`22, 36, 27, 40`) in `get_active_fires` and `find_ferries`;
  - dates as `DD.MM.YYYY` or with a time part in `plan_road_trip` (`start_date`) and `get_holidays` (`from`, `to`);
  - `waypoints` as one string (`"Munich to Venice"`, `"Milan → Rome"`) in `plan_road_trip` and `estimate_route_tolls`;
  - a date passed as `from` in `get_customs_rules` (the optional country of departure) is ignored.
- Roadbook engine in the npm package synced with the site: school holidays shared by all regions are one line,
  and the weather marks every day of a stay.

## 2026-11-27

### Fixed — MCP v0.13.2
- `plan_road_trip` computes the plan again on the hosted server. Since 2026-11-25 the roadbook engine takes its
  fuel calculations from a module shared with the site map (`@map-features`, a bundler alias) that Node could not
  resolve, and every trip came back as "the plan could not be computed here". The npm package now ships these
  files in `engine/map-features/`.
- When a tool returns text only, its card shows that text instead of staying on the loading placeholder.
- A trip whose plan could not be computed is reported as an error (`isError`), not as a normal answer.

## 2026-11-25

### Fixed — MCP v0.13.1
- The hosted server again answers clients that put a 2026-07-28 style `_meta` envelope into requests of revision
  2024-11-05 to 2025-11-25 (for example `notifications/initialized` and `tools/list` with
  `io.modelcontextprotocol/protocolVersion: 2025-06-18`). v0.13.0 rejected them with "Unsupported protocol
  version"; the envelope is now dropped and the request is served as in v0.12.
- The server declares the MCP Apps extension (`io.modelcontextprotocol/ui`) in `capabilities.extensions` of
  `server/discover` and `initialize`, so 2026-07-28 clients know the tools come with interactive cards.

### Added — MCP v0.13.0
- MCP protocol revision 2026-07-28: `server/discover` and per-request `_meta` on the hosted server
  (`mcp.openvan.camp`) and over stdio. Clients that send `MCP-Protocol-Version: 2026-07-28` were rejected with
  HTTP 400 and had to fall back to `initialize`; now they connect on the first request.
- Revisions 2025-06-18 and 2025-11-25 (`initialize`) work as before: same 32 tools, same answers, plain JSON
  responses.

### Changed — MCP v0.13.0
- Built on MCP TypeScript SDK v2 (`@modelcontextprotocol/server` 2.4.0, `@modelcontextprotocol/node` 2.1.2)
  instead of `@modelcontextprotocol/sdk` 1.x. The npm package now needs Node.js 20 or later (was 18).

### Fixed — MCP v0.12.6
- `compare_fuel_prices` accepts 1 to 30 countries (was 2 to 10): a single country returns its price instead of an
  input validation error, and a longer list is no longer rejected.
- The hosted server (`mcp.openvan.camp`) also accepts `places` for `waypoints` in `plan_road_trip` and a numeric
  string for `amount` in `get_currency_rate` (`"100"`).
- `prompts/list` returns an empty list instead of "Method not found" (the server has no prompts; some clients
  ask for them on connect).

## 2026-11-24

### Fixed — MCP v0.12.5
- The hosted server (`mcp.openvan.camp`) accepts the argument names and values agents often guess instead of
  rejecting the call: `countries` (also as a comma-separated string) and `fuel` in `compare_fuel_prices`,
  `fuel` in `find_cheapest_fuel`, `from_currency` / `to_currency` in `get_currency_rate`; `petrol`, `gas`,
  `benzin`, `unleaded` as `gasoline`; a region in any case or with spaces (`Europe`, `North America`);
  `Exhibition` and other plural or spelled-out event types in `list_events`. Before, such a call failed with an
  input validation error and the user got no answer.
- No tool changes.

## 2026-11-20

### Fixed — MCP v0.12.4
- A `locale` outside the supported seven no longer rejects the call: `it`, `uk` and other languages fall back to
  English, and regional or upper-case forms are understood (`pt-BR` → `pt`, `RU` → `ru`). Before, such a call
  failed with an input validation error and the user got no answer.
- No tool changes.

## 2026-11-19

### Changed — MCP v0.12.3 (roadbook engine)
- `plan_road_trip`: equipment required only for vehicles over 3.5 t (wheel chocks in DE, CZ, SK, HU, CH, HR) is
  listed only for heavy vehicles; the Norwegian studded-tyre season ends on the Sunday after Easter Monday of the
  trip year; studded tyres in Switzerland come with the 80 km/h limit.
- When no passport is given, the vehicle section no longer assumes the traveller lives in the country.
- No tool changes.

### Changed — MCP v0.12.2 (roadbook engine)
- `plan_road_trip` gets the current roadbook engine, with the corrections from a fact-check of the road rules:
  - Entry by land: where a visa on arrival or an e-visa is not valid at land borders, the trip now says a visa is
    needed in advance; where it is valid only at some crossings, the crossings are listed (Russian e-visa, Vietnam,
    Laos, Myanmar, Egypt, Jordan, Thailand); Canada's eTA is not needed by land.
  - Vehicle registered in the same customs union as the country (EU plates in the EU, EAEU plates in the EAEU)
    no longer gets a temporary-import time limit.
  - Alcohol limit for vehicles over 3.5 t where it differs; winter rules: chains as an alternative to winter tyres,
    tread depth per country, separate rules over 3.5 t where they differ; regional winter rules (US, Canada) no
    longer claim to apply on your route.
  - "No holidays or school breaks" is no longer stated for countries without school-holiday data.
- No tool changes.

### Added — identify your integration
- Responses to requests without `?source=` now carry a reminder in `_attribution.identify` and an
  `X-OpenVan-Identify` header. The data is unchanged; requests with your own `source` get neither.
- A contact can go in the User-Agent: `MyApp/1.0 (+https://myapp.com; dev@myapp.com)`. Only the
  OpenVan.camp team sees it; we use it to warn you before a breaking change.
- The API stays free and keyless, and the limits stay the same. If the server is ever overloaded,
  requests with `source` are served first and requests without it may receive `503` with `Retry-After`.
- SDKs: set your own `source`; the defaults `openvan-sdk` / `openvan-python` don't identify your app.

## 2026-11-08

### Changed — MCP v0.12.1, plugin 1.0.6
- MCP: the package no longer reads anything from disk. Telemetry is used only by the hosted server at
  mcp.openvan.camp and gets its token from the `OPENVAN_LOG_TOKEN` environment variable; the `telemetry.token`
  file fallback is gone. Without the variable telemetry stays off, as before. No tool changes.
- MCP: the npm package gets the current roadbook engine.
- Plugin: `assets/logo.svg` is now a plain SVG (no `<style>`, XML prolog or `xlink`), so plugin directories accept it.
- Coverage figures: tolls 110+ countries (README, skill `openvan-api`).

## 2026-10-29

### Added — API 1.10.0: ferries
- `GET /api/ferries?bbox=&zoom=`: ferry and river crossing lines and their ports from OpenStreetMap as GeoJSON,
  simplified for the zoom; vehicle access from OSM tags, hand-checked operator sites (`website_verified`) and
  confirmed online booking links (`booking_url`). At most 1400 features, `truncated` asks to zoom in. ODbL 1.0.
- `GET /api/ferries/{id}`: one line or port with both ends (country, nearest town and port).
- `GET /api/ferries/{id}/schedule`: timetable digest from open GTFS feeds whose license allows reuse (Entur,
  OVapi, gtfs.de and others): next departures, weekdays, day and night rhythm, travel time, sailings with arrival;
  local operator time and the license of each feed.

### Added — MCP v0.12.0, JS SDK 1.5.0, Python SDK 0.4.0, plugin 1.0.5: ferries everywhere
- MCP: `find_ferries` (crossings in a bounding box, narrowed by port, operator or country; cars carried, crossing
  time, verified operator site, booking link, whether an open timetable exists) and `get_ferry_schedule` (one
  line: ends, operator site, next departures in local time, rhythm, weekdays, crossing time), both with an
  interactive card in 7 languages. 32 read-only tools. The npm package also gets the current roadbook engine
  (passports by trip type, toll coverage flags).
- JS SDK: `ov.ferries.window()`, `.get()`, `.schedule()`; `ov.stories.search()` and `.digest()`.
- Python SDK: `ov.ferries.window()`, `.get()`, `.schedule()`; `ov.stories.digest()`; `ov.roadbook.create()`,
  `.status()`, `.plan()` — the same surface as the JS SDK.
- Skills: ferries in `openvan-travel` (which tool) and `openvan-api` (endpoints, ODbL attribution).
- Coverage figures refreshed: fuel 170+ countries, tolls 80+, holidays 210+, power plugs 220+.

## 2026-10-26

### Added — API 1.9.0: VanSky rankings and methodology
- `GET /api/vansky/weather/{code}/{city}` now returns the city as on its page: `today_score` and `week_score` with
  labels, the place among the cities of the country this week (`rank`), `comfortable_days`, `worst_day`,
  `best_window`, and for every forecast day the score breakdown (`sub_scores`, `weighted_score`, `adjustments`).
  `include=hourly` adds 3-hour steps and sea data.
- `GET /api/vansky/weather/{code}/cities`: cities of a country ranked by the week score (as on the site) or by today
  (`sort=today`), with `limit` and `offset`.
- `GET /api/vansky/ranking`: countries ranked by the week score or by today (`by=today`), optionally in one region.
- `GET /api/vansky/methodology`: the VanSky formula as data (curves, weights, penalties, night and heat rules,
  bonuses, week score, country score), enough to recompute any score; a test keeps it equal to the calculator.

### Changed — MCP server v0.11.0
- `get_city_travel_weather` adds the city's place among the cities of its country, comfortable days, the best
  stretch and the worst day, today's score breakdown, a forecast with day and night temperature and rain, and
  advice as text; the card shows the place in the country.
- `list_best_weather_countries` takes `period=week` (the OpenVan.camp ranking) and reads the light
  `/api/vansky/ranking` instead of every country.
- Fixed: `region=north_america`, `south_america` and `asia` returned no countries. New regions `middle_east` and `cis`.

### Added — JS SDK v1.4.0, Python SDK v0.3.0
- `weather.cities(code, …)`, `weather.ranking({ by, region, limit })`, `weather.methodology()` and
  `weather.city(code, slug, locale, { hourly: true })` in JS; `weather.city`, `weather.cities`,
  `weather.ranking`, `weather.methodology` in Python.

### Changed — plugin v1.0.4
- Skills mention the week ranking (`period=week`) and the new endpoints.

### Changed — API 1.8.1: VanSky day and week scores
- `van_score` (today) now equals the first forecast day (`forecast[0].van_score`): both are computed the same way,
  with sea temperature on every day and air quality on day 0. Before, today and the first day could differ by a point.
- `precip_prob_max`: where the weather model gives no probability, it is estimated from the precipitation amount.
  Before, such days came with 0 % even when rain was forecast, so rainy days scored too high; scores of rainy days
  and weeks are lower now.
- `sunrise` / `sunset` are the local time of the place with its UTC offset (`2026-10-26T07:38+04:00`). Some
  country responses used to carry UTC times without an offset.
- `GET /api/vansky/weather/{code}` takes `locale`; each recommendation has `text` in that language (numbers in
  °C, km/h, m) next to the translation `key`.
- Forecast over Europe, the Mediterranean, North Africa and the Middle East now uses the 7 km ICON-EU model;
  temperatures near the coast are closer to the land.

## 2026-10-25

### Added — API 1.8.0: typical weather (climate)
- `GET /api/vansky/climate?lat=&lng=&date=MM-DD` and `GET /api/vansky/climate/{code}/{city}`: what the weather is
  usually like on any day of the year, anywhere on Earth. Each value is the median of 35 archive days (the date
  ±3 days over 2021–2025) from the ERA5 reanalysis, counted in local solar days on a 0.25° grid. The day gives day
  and night temperature, on how many of the 35 days there was precipitation (≥ 1.5 mm), the usual sky by daylight
  cloud cover, sea or large-lake water temperature, solar radiation (p25/median/p75) and the VanSky climate index;
  every response also has the 12 months (average clear / cloudy / overcast / precipitation days, temperatures,
  water, index) and the best month. Without `date` you get all 366 days as column arrays.
- Data: ERA5, Copernicus Climate Change Service (C3S), CC BY 4.0; responses carry `data_license`.

### Added — MCP server v0.10.0
- New tool `get_city_climate` (30 read-only tools): the typical weather on a date in a city or at any point, the
  12 months and the best month, with an interactive card. Use it for dates beyond the 7-day forecast and for
  "when is the best time to go"; `get_city_travel_weather` stays for today and this week.

### Added — JS SDK v1.3.0, Python SDK v0.2.0
- `weather.climate(lat, lng, { date })` and `weather.cityClimate(code, slug, { date, locale })` in JS;
  `weather.climate(lat, lng, date)` and `weather.city_climate(code, slug, date, locale)` in Python.

### Changed — plugin v1.0.3
- `openvan-travel` routes later dates and "best time to go" to `get_city_climate`; `openvan-api` lists the climate
  endpoints.

## 2026-10-23

### Fixed — JS SDK v1.2.1, Python SDK v0.1.1
- `fuel.cheapest()` normalised gallons by the country's `unit` instead of the grade's `units[grade]`. Colombia's record
  says liters while diesel and petrol are sold per gallon, so Colombia ranked 170th of 171 for cheap diesel instead of 18th.
- JS types: `FuelCountry.units`.

### Fixed — MCP server v0.9.7
- The npm package now plans trips with the same roadbook engine as the hosted server: visa counting windows and
  dated entry rules, toll and vignette fixes, speed rules and disclosed coverage gaps (engine synced from openvan.camp).
- Dependencies: MCP SDK 1.32 on the hosted server too; `npm audit` reports 0 issues.

### Changed — plugin v1.0.2
- `openvan-travel`: source links are offered where they help the user, instead of an instruction to end every answer with one.

### Added — plugin v1.0.1 for Claude Code and Codex
- The repository installs as a plugin: the hosted MCP server plus two agent skills. `openvan-travel` tells an agent
  which tool answers which travel question and that "no data" never means "nothing applies"; `openvan-api` helps it
  write code on this API — visible attribution, `source`, per-grade fuel units and currencies, caching, async roadbooks.
- Claude Code: `/plugin install openvan-camp --marketplace openvancamp/openvan-camp-public-api`. Codex:
  `codex plugin marketplace add openvancamp/openvan-camp-public-api`. Skills only: `npx skills add openvancamp/openvan-camp-public-api`.
- CI validates the skills against the Agent Skills spec and keeps the plugin manifests on one version.
- Codex reads the MCP server from the root `mcp.json` (`streamable-http`); `.mcp.json` stays for Claude Code.

## 2026-10-18

### Fixed — MCP server v0.9.6
- Cards in hosts that pass only the text of a result (MCP inspectors, catalogs) no longer show a "No data for this
  request" header above real data; the header stays for errors and empty answers.

### Changed — MCP server v0.9.5
- The internal `get_roadbook_build_status` tool is no longer listed in `tools/list` for clients without cards (Glama and
  other catalogs); the trip card can still call it.
- Food prices: country names and links follow the user's language.

### Changed — MCP server v0.9.4
- MCP Registry name moved to the organization: `io.github.openvancamp/openvan-travel` (was `io.github.Kopaev/openvan-travel`,
  now deprecated). No changes to tools or the endpoint `https://mcp.openvan.camp/mcp`.

## 2026-10-13

### Added — MCP server v0.9.3
- `get_country_travel_brief` — one call and one card for a country: entry rules and allowed stay for your passport,
  weather, fuel, road rules, public holidays for the next 30 days, safety, power plugs, customs, food prices and the
  country's licence-plate code (7 languages).
- `list_best_weather_countries` takes `region` and `sort` ("where is it warmer"); `rank_food_prices` ranks countries by
  food prices.
- `plan_road_trip` accepts `kids` and `pets`: documents for children and animals reach the checklist. The trip answer and
  card add road rules for your vehicle, winter rules, international driving permit model (UN 1949/1968 conventions),
  emergency numbers, city entry rules (German Umweltplakette, French Crit'Air and low-emission zones) and Russian border
  crossings with opening hours and passport checks.

### Fixed — MCP server v0.9.3
- Country names are normalised to ISO codes on input for every client (`Armenia`, `Турция`, `Deutschland`,
  comma-separated lists); obsolete codes (DD, SU) are not accepted.
- `null` for an optional argument means "not set" (OpenAI strict mode and Python wrappers send `locale: null`).
- A `limit` above the maximum is clamped instead of rejected.
- Clients that do not send `Accept: text/event-stream` no longer get HTTP 406.
- Holidays: countries without traffic-specific data return public holidays as traffic days instead of "no holidays".
- Tool descriptions no longer use internal product names.

### Added — MCP server v0.9.2
- `find_cheapest_fuel` takes `order=most_expensive` (with its own card in 7 languages).
- Tool descriptions say when to call each tool in plain words — the same for Claude, ChatGPT and the Telegram bot.

### Fixed — MCP server v0.9.2
- `get_active_fires`: bounding box is longitude-first, as documented.

### Fixed — MCP server v0.9.1
- The service is called "OpenVan.camp" everywhere (card buttons in 7 languages, tool answers, connector title).
- New card URI version, so hosts load the updated card texts.

## 2026-10-11

### Added — MCP server v0.9.0
- Server `instructions`, `title`, `websiteUrl` and icons in the initialize result: the model is told to call
  `plan_road_trip` first for an A→B trip and to always pass `locale`.
- Every tool declares an `outputSchema` and returns `structuredContent`.
- "No data" answers (unknown country, event or city, missing customs/holiday/toll data, no road route) are normal results
  with `structuredContent.nodata` instead of `isError`; errors are kept for rate limits, outages and invalid arguments.
- When the model omits `locale`, ChatGPT's `openai/locale` request meta is used.
- `_meta.ui.domain` is sent to ChatGPT only (Claude derives the card domain from the connector URL).
- Trip card: passport chips (recalculates visas for another passport), full-screen mode where the host supports it,
  recalculations are reported to the model (`ui/update-model-context`, ChatGPT widget state) and survive a re-render.
- Fuel card remembers the chosen currency.

### Fixed — MCP server v0.8.3
- Card templates now live at versioned URIs (`ui://openvan/<version>/…`): hosts cache a card's HTML by its URI, so
  card updates did not reach users who connected earlier.
- `locale` is the first argument of every tool with one clear description (the card's language and units follow it).
- Localization: place names in trip and toll-route cards come in the conversation language; territories without an ISO
  name (Northern Cyprus, Iraqi Kurdistan); visa confidence; event cards follow `locale`; English-only source texts are
  hidden on other languages; numbers are formatted for the conversation language.
- Readable errors instead of `HTTP 404 from /api/…`; cards no longer hang on "building" when the tool fails; empty
  event/news results get a card; a vehicle class without tariff data says so instead of showing nothing.
- City search ranks bigger places first (Paris → France, London → England).

### Changed — MCP server v0.8.2
- Trip card: currency switch (EUR, USD and the currencies of the countries on the way); switching re-runs
  `plan_road_trip` with that currency. The typical-camper fuel estimate stays marked until the user sets their own
  consumption or fuel.

### Changed — MCP server v0.8.1
- `plan_road_trip` without a consumption estimates fuel for a typical camper (the same default as the OpenVan roadbook
  wizard, diesel 10 l/100 km) instead of leaving the fuel cost empty; the assumption is marked in the card and in the text.
- The trip card has a **Your vehicle** panel: fuel type and consumption, and **Recalculate** re-runs `plan_road_trip`
  from the card.
- While the roadbook is being built, the trip card shows the build steps (route, tolls, borders and cities, campsites,
  weather, news) with what was found — the same progress as the roadbook page. Powered by `get_roadbook_build_status`,
  a helper tool visible only to the card (`_meta.ui.visibility: ["app"]`).

## 2026-10-10

### Added — MCP server v0.8.0
- **Interactive cards** ([MCP Apps](https://modelcontextprotocol.io/docs/extensions/apps)) for every tool, rendered right in
  the chat by Claude and ChatGPT: country and city weather with the best and toughest cities of the coming week and how the
  index works, fuel and toll tables with a currency / vehicle-class switch, visa terms with a leave-by date, event and news
  carousels, holidays, hazards, plugs, customs, license plates, and the whole trip. Hosts without MCP Apps get text as before.
  Cards take the conversation language from the new optional `locale` argument.
- **`plan_road_trip`** — a whole trip between 2–10 places built with the OpenVan roadbook: day-by-day plan with overnights,
  budget (fuel, tolls, vignettes, ferries), per-country entry and vehicle rules for the given passports and plates (Schengen
  90/180 counter), holidays on the trip dates, safety, power, customs, the main warning, a checklist and a link to the
  shareable roadbook. The plan is computed by the roadbook's own engine (`engine/`, copied by `npm run sync-engine`).
- **`get_city_travel_weather`** — travel weather of one city or town (score today and for the coming 7 days).
- `get_country_travel_weather` now also returns the 3 best and 3 toughest cities for the coming week.
- 27 tools total.

### Fixed
- Currency and fuel tools reported the rates as updated "recently": the date is now read from `meta.updated_at`.

### Added — API (spec 1.7.0, 43 paths)
- `POST /api/roadbook/from-places` and `GET /api/roadbook/{code}/status` — roadbook from place names.
- `GET /api/vansky/weather/{code}/{city}` — VanSky weather of one city.

### Added — SDK v1.2.0
- `ov.roadbook.create()`, `.status()`, `.plan()` and `ov.weather.city()`.

## 2026-10-06

### Changed — MCP server v0.7.1
- `search_stories`: `category` is now a fixed list of the real categories (the old description listed slugs that never
  existed); each summary is cut to 300 characters; `limit` max 20. The tool returns only a headline, a short summary
  and a link to the story page on openvan.camp, which credits the original publishers — never full article text.

### Changed — MCP server v0.7.0
- **Clearer tool names** (internal brand names replaced with what the tool does):
  `get_vansky_weather` → `get_country_travel_weather`, `list_vansky_top` → `list_best_weather_countries`,
  `get_vanbasket` → `get_country_food_prices`, `compare_vanbasket` → `compare_food_prices`.
  The hosted server at `mcp.openvan.camp` still accepts the old names; update scripts that call them.
- `get_license_plate_image` draws only a country's standard civilian plate: the `type` and `custom` parameters
  are removed. `check_license_plate` still validates any plate type. The REST API is unchanged.
- `estimate_route_tolls`: `waypoints` are cities or countries, not street addresses.
- Fuel tools: price units and currencies per fuel grade (imperial gallon, kg/m³ for gas grades are no longer
  compared per liter).

## 2026-10-04

### Added
- **License plate types in the MCP server (v0.6.2)**: `check_license_plate` and `get_license_plate_image` take
  `type` — e.g. on Russian plates `diplomatic` (red), `police` (blue), `military` (black), `taxi_bus` (yellow).
  `get_license_plate_country` lists the country's plate types with example numbers. An unknown type or a number
  outside the type's format returns a clear error instead of a bare 422.
- **API**: `GET /api/plates/{code}/random` and `/validate` now return `type` — the plate type the number was
  generated or checked as (the requested key, or the country's default). `openapi.yaml` updated.

## 2026-10-03

### Added
- **Release workflow** (`.github/workflows/release.yml`): pushing `mcp-server-vX.Y.Z` or `sdk-vX.Y.Z`
  publishes the package to npm with provenance, the MCP server to the official MCP Registry, and
  creates the GitHub Release. Can be re-run for an existing tag.
- README: npm / license / Glama badges and a **Built with OpenVan** section listing public projects
  that use the API, with a badge snippet for your own README.
- MCP Registry: `io.github.Kopaev/openvan-travel` 0.6.0 published.

- **Python SDK** [`openvan`](./python-sdk) 0.1.0 — the same 13 resources as the JavaScript SDK in
  snake_case, standard library only, Python 3.9+. Released with the `python-vX.Y.Z` tag through PyPI
  Trusted Publishing.
- **CI** (`.github/workflows/ci.yml`): Python SDK unit tests on 3.9 and 3.13, builds of the JS SDK and
  the MCP server.

### Fixed (MCP server v0.6.1)
- **`npx -y @openvancamp/mcp-server` failed with "could not determine executable to run"** in every
  earlier version: the package had two binaries (`openvan-mcp`, `openvan-mcp-sse`) and npx could not
  pick one. A `mcp-server` binary matching the package name is added, so the documented command and
  Claude Desktop / Cursor configs work. The old binary names still work.

### Fixed (SDK v1.1.1)
- `weather.top()` called `/api/vansky/top`, which does not exist, and always failed with 404. It now
  ranks `/api/vansky/weather` by `van_score`.
- `weather.score(code)` sent `?country=`, which the API ignores, and returned all 164 countries. It now
  calls `/api/vansky/weather/{code}` and returns one country.
- New `weather.all()`.

## 2026-10-02

### Added
- **Holidays API**: `/api/holidays/countries`, `/api/holidays/countries/{code}` — public holidays,
  school holidays (regional, with ISO 3166-2 codes) and official peak traffic days, 212 countries.
- **Travel hazards API**: `/api/hazards/countries/{code}` (UK FCDO advice level + current GDACS
  disasters) and `/api/hazards/fires?bbox=` (NASA FIRMS fires of the last 48 hours).
- **Power plugs API**: `/api/electricity/countries`, `/api/electricity/countries/{code}` — plug types,
  voltage, frequency and campsite hook-up connector, 229 countries.
- **Customs API**: `/api/customs/countries`, `/api/customs/countries/{code}?from=` — rules on entry by
  car, each with a verbatim official quote and source link.
- `/api/plates/{code}/types` — plate types of a country.
- `openapi.yaml` regenerated — spec 1.6.0, 40 paths.
- **MCP server v0.6.0** — five new read-only tools: `get_holidays`, `get_travel_hazards`,
  `get_active_fires`, `get_power_plugs`, `get_customs_rules`, 25 tools total.
- **SDK v1.1.0** — new resources `tolls`, `visa`, `plates`, `holidays`, `hazards`, `electricity`,
  `customs`, plus `fuel.routeCost()`. `OpenVanError` now carries the API's message and `body`.
- Examples cover every section of the API.

### Fixed
- **SDK `fuel.cheapest()` and all fuel examples** converted every grade with the country currency;
  now they use the per-grade `currencies` map (Venezuela: diesel in USD, gasoline in VES), normalize
  gallons to liters and skip currencies without a rate instead of comparing local prices as EUR.

## 2026-09-29

### Added
- **Toll roads API**: `/api/tolls/countries`, `/api/tolls/countries/{code}`, `/api/tolls/route`.
  Per-km rates by vehicle class (car, van up to 3.5 t, heavy over 3.5 t), vignettes, concession sections,
  toll bridges and tunnels, each with verification date and source; route estimate from place names as a
  EUR range with a `partial` flag. `openapi.yaml` regenerated — spec 1.4.0, 31 paths.
- **MCP server v0.5.0** — two new read-only tools: `get_toll_rates`, `estimate_route_tolls`, 20 tools total.

### Fixed (MCP server v0.5.1)
- **Fuel prices**: new `currencies` map — the currency of each grade. Venezuela prices diesel in USD and
  gasoline in VES; converting every grade with the country `currency` gave €376/l instead of €0.44.
  MCP fuel tools now convert per grade.
- **Toll route estimate**: a country with no toll data is reported in `unknown_countries` (with
  `partial: true`) instead of a confident €0; new `unchecked_countries`, `route_countries` and `points`
  (where each place name resolved). Ambiguous names now resolve to the largest city (Athens → Greece).
  Clear `422`/`503` errors with a `message`.
- **MCP**: every tool answer carries the CC BY 4.0 attribution; API error messages reach the agent
  instead of a bare `HTTP 404`.

## 2026-09-28

### Changed
- **Repository moved** to `github.com/openvancamp/openvan-camp-public-api`. The old
  `github.com/Kopaev/openvan-camp-public-api` URL redirects, so existing clones and links keep working.
- **MCP server v0.4.1** and **SDK v1.0.3** — repository URL updated; no functional changes.
  The MCP registry name stays `io.github.Kopaev/openvan-travel`.
- `smithery.yaml` brought up to date: 18 tools, `@openvancamp/mcp-server`.
- README: endpoint table now lists route cost, weather, visa rules and news search; coverage numbers refreshed.

## 2026-09-27

### Added
- **License plates API**: `/api/plates`, `/api/plates/{code}`, `/api/plates/{code}/validate`,
  `/api/plates/{code}/random`, `/api/plates/{code}/plate.svg`, `/api/plates/{code}/plate.png`.
  Plate images are drawn by the same engine as openvan.camp (typeface as vector outlines, no fonts to
  install); `custom=1` draws any text in the plate layout. `openapi.yaml` regenerated — spec 1.3.0, 28 paths.
- **MCP server v0.4.0** — four new read-only tools: `list_license_plate_countries`,
  `get_license_plate_country`, `check_license_plate`, `get_license_plate_image` (PNG inline + SVG/PNG
  links), 18 tools total.

## 2026-09-01

### Added
- **Visa & border rules API** documented in `openapi.yaml`: `/api/visa/check`, `/api/visa/route`,
  `/api/visa/passport/{code}`, `/api/visa/map/{code}`, `/api/visa/rank`, `/api/visa/vehicle/{place}`,
  `/api/visa/history`. The endpoints have been live since July; only the published contract lagged.
- **MCP server v0.3.0** — three new read-only tools: `check_visa_rules`, `get_route_visa_rules`,
  `get_vehicle_import_rules` (14 tools total). Visa answers carry `confidence` and the source layer.
- Also documented: `/api/news/search` (semantic search), `/api/news/digest`, `POST /api/route-cost`,
  `/api/event/{slug}/articles`, `/api/vanbasket/countries/{code}`, `/api/vansky/weather/{code}`.

### Changed
- `openapi.yaml` is now generated from `https://openvan.camp/.well-known/openapi.json` — one source of
  truth instead of three specs drifting apart. It listed 10 of 22 public endpoints before this.
- Fuel coverage figures corrected across the docs: 121 → 169 countries.

## 2026-07-27

### Fixed
- **MCP server v0.2.5** — `npx -y @openvancamp/mcp-server` now resolves a binary (added `mcp-server` bin alias). npm `0.2.3` and `0.2.4` were both published from trees with issues (missing bin alias, then a stale hardcoded `VERSION` constant in the User-Agent string) — both deprecated in favor of `0.2.5`.
- Gallon-priced countries (US/EC/DO/HN/SV) now normalize to EUR/liter in `compare_fuel_prices` and `cheapest_fuel` tools.

### Added
- `mcp-server/Dockerfile` for Glama build evaluation.

## 2026-05-22

### Changed
- **MCP server v0.2.3** — `server.json` description now explicitly mentions `openvan.camp` and links to `https://openvan.camp/en/developers`. Catalogs (Glama, Agenstry, PulseMCP, Smithery) render the description field, so this gives us a backlink from every downstream listing.

## 2026-04-08

### Added
- **Stories API** — new endpoints for vanlife news stories:
  - `GET /api/stories` — paginated list with `locale`, `category`, `country`, `search` filters
  - `GET /api/story/{slug}` — full story with `sources[]` array containing direct publisher links, source names, publication dates, and language codes
  - 8200+ stories in 7 languages (en, ru, de, fr, es, pt, tr)

### Fixed
- `GET /api/vanbasket/countries` was returning `500 Internal Server Error` — fixed
- `GET /api/events` without `?locale=` was returning Russian content (inherited from web middleware) — now correctly defaults to `en`
- Invalid `?locale=xx` silently falls back to `en` instead of returning Russian (documented)

### Changed
- Fuel prices coverage expanded: 87 → 121 countries
- VanBasket coverage: 92 countries (stable)
- Total events in database: 695

---

## 2026-03-28

### Added
- `sources` array per country in `/api/fuel/prices` — lists the data sources used for weighted averages
- Coverage expanded to 87 countries (added Pakistan, Nepal, Ghana)

### Changed
- Replaced single `source` field with `sources` array (array of strings)
- `country_name` now always returns English regardless of client locale

---

## 2026-03-20

### Removed
- Redundant fields `prices_eur` and `local_prices` from fuel prices response
  — use `prices` combined with `/api/currency/rates` to convert

---

## 2026-01-15

### Added
- `price_changes` — weekly delta for each fuel type
- `is_excluded` — flag for heavily subsidized countries (Venezuela, Libya, etc.)
- `sources_count` — number of sources used for this country's weighted average
- `total_countries` in metadata is now dynamic

---

## 2025-12-01

### Initial release
- `GET /api/fuel/prices` — 40 countries
- `GET /api/currency/rates` — 150+ currencies
- CC BY 4.0 license
