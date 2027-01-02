/**
 * Строка «Топливо» карточки страны. Вынесено из buildPlan (рефакторинг 02.10.2026).
 */
import { segmentLiters, segmentCostEur } from '../../fuel-calc-core.js';
import { DAY, FUEL_TREND_WEEKS, FUEL_TREND_MIN, FUEL_TREND_MAX, FUEL_TREND_SHOW } from '../plan/util.js';

/** Цена в следующей стране дороже на столько процентов — стоит залить полный бак. */
const FILL_TIP_PCT = 8;

/**
 * Строка «Топливо»: цена литра выбранного топлива, литры и деньги на участке страны с поправкой
 * на темп цен к дню проезда, совет «залить полный бак до границы».
 */
export function fuelRow(ctx) {
    const { ranges, i, r, priceEur, localPrice, cons, roundK, payload, fuelKey, env, p, round, backInfo, fmt } = ctx;
    const next = ranges[i + 1];
    const price = priceEur(r.cc, r);
    const nextPrice = next ? priceEur(next.cc, next) : null;
    const diff = price && nextPrice ? Math.round((nextPrice / price - 1) * 100) : 0;
    const driveKm = Math.max(0, r.km - (r.ferryKm || 0));
    const liters = cons ? segmentLiters(driveKm * roundK, cons) : null;
    const fuel = payload.countries[r.cc]?.fuel;
    const statesLines = stateLines(r, fuel, fuelKey, fmt);
    // Цена «сегодня», а едут позже: каждая дорога считается с поправкой на темп цен к её дню.
    const litersOne = cons ? segmentLiters(driveKm, cons) : null;
    const trend = fuel?.trend?.[fuelKey] || null;
    const fuelAt = (when) => {
        const ahead = Math.max(0, (when - env.today) / (7 * DAY));
        const raw = trend ? Math.min(FUEL_TREND_MAX, Math.max(FUEL_TREND_MIN, 1 + trend.weekly * Math.min(ahead, FUEL_TREND_WEEKS))) : 1;
        const k = Math.abs(raw - 1) >= FUEL_TREND_SHOW && ahead >= 1 ? raw : 1;

        return { k, pct: Math.round((k - 1) * 100), ahead: Math.round(ahead), costEur: price && litersOne !== null ? segmentCostEur(litersOne, price * k) : null };
    };
    const fuelThere = fuelAt(p.entry);
    const fuelBack = round ? fuelAt(p.back ? p.back.entry : backInfo.date) : null;
    const costEur = fuelThere.costEur === null ? null : fuelThere.costEur + (fuelBack ? fuelBack.costEur : 0);
    const signed = n => (n > 0 ? `+${n}` : `−${Math.abs(n)}`);
    const trendParts = [
        fuelThere.pct ? fmt.t(round ? 'fuel_trend_there' : 'fuel_trend_trip', { ahead: fuelThere.ahead, pct: signed(fuelThere.pct) }) : null,
        fuelBack?.pct ? fmt.t('fuel_trend_back', { ahead: fuelBack.ahead, pct: signed(fuelBack.pct) }) : null,
    ].filter(Boolean);
    const trendLine = trendParts.length && costEur !== null
        ? fmt.t(trend.weekly > 0 ? 'fuel_trend_up' : 'fuel_trend_down', {
            weeks: Math.round(trend.weeks), weekly: fmt.num(Math.round(Math.abs(trend.weekly) * 1000) / 10), parts: trendParts.join(', '),
        })
        : null;
    let tip = null;
    if (next && price && nextPrice && diff >= FILL_TIP_PCT) {
        // Остаток топлива неизвестен: точный объём дозаправки рассчитать нельзя.
        tip = { s: 'ok', t: fmt.t('fuel_fill_here_nol', { country: fmt.countryIn(next.cc), pct: diff }) };
    } else if (next && price && nextPrice && diff <= -FILL_TIP_PCT) {
        tip = { s: 'warn', t: fmt.t('fuel_fill_min', { country: fmt.countryIn(next.cc), pct: -diff }) };
    }
    return {
        key: 'fuel',
        s: !fuelKey || price === null ? 'none' : tip ? tip.s : 'ok',
        local: fuelKey ? localPrice(r.cc, r) ?? null : null, localCurrency: (fuelKey && fuel?.currencies?.[fuelKey]) || fuel?.currency || null, price,
        lines: !fuelKey ? [fmt.t('fuel_pick_type')]
            : price === null ? [fmt.t('fuel_no_price')]
                : liters === null ? [fmt.t('fuel_pick_cons')]
                    : [
                        fmt.t('fuel_need', { liters: Math.round(liters), km: driveKm * roundK }),
                        // Вида топлива в стране нет: чем заменили (RoadbookPayload::fuelFor).
                        ...(fuel?.subs?.[fuelKey] ? [fuel.subs[fuelKey]] : []),
                        ...statesLines,
                        ...(trendLine ? [trendLine] : []),
                        // Страна в «приблизительных ценах» — та же оговорка, что на странице цен топлива.
                        ...(fuel?.approx ? [fmt.t('fuel_approx')] : []),
                        // LPG за кг (Таиланд и др.): цена за литр — по плотности, приблизительно.
                        ...(fuel?.per_kg?.includes(fuelKey) ? [fmt.t('fuel_lpg_per_kg')] : []),
                    ],
        tip, cmp: next && price && nextPrice ? { cc: next.cc, diff } : null, costEur, liters,
        // Расход по дорогам — каждая с поправкой на темп цен к своему дню.
        costThere: fuelThere.costEur, back: fuelBack, trend: !!trendLine,
        // Во сколько раз расход в стране больше, чем «литры × сегодняшняя цена» (для суммы в местной валюте).
        costK: fuelBack ? (fuelThere.k + fuelBack.k) / 2 : fuelThere.k,
        // Цены топлива страны — кнопка «все цены»; ссылка из пакета (RoadbookPayload::countryLinks)
        url: fuel ? payload.countryLinks?.[r.cc]?.fuel || null : null,
    };;
}

/**
 * Строки про штаты (США): по каким штатам посчитана цена и где на пути заправляться дешевле.
 * Штаты без цены выбранного топлива в список не попадают — их километры шли по средней по стране.
 */
function stateLines(r, fuel, fuelKey, fmt) {
    if (!fuelKey || !fuel?.states || !r.states?.length) {
        return [];
    }
    const priced = r.states.filter(st => fuel.states[st.code]?.prices?.[fuelKey] != null);
    const names = [...new Set(priced.map(st => st.name || fuel.states[st.code]?.name || st.code))];
    if (!names.length) {
        return [];
    }
    const lines = [fmt.t('fuel_by_states', { states: names.join(', ') })];
    let km = 0;
    let sum = 0;
    priced.forEach((st) => { km += st.km; sum += st.km * fuel.states[st.code].prices[fuelKey]; });
    const cheap = priced.reduce((a, b) => (fuel.states[b.code].prices[fuelKey] < fuel.states[a.code].prices[fuelKey] ? b : a));
    const pct = km > 0 ? Math.round((1 - fuel.states[cheap.code].prices[fuelKey] / (sum / km)) * 100) : 0;
    if (names.length > 1 && pct >= 3) {
        lines.push(fmt.t('fuel_cheapest_state', { state: cheap.name || fuel.states[cheap.code].name, pct }));
    }

    return lines;
}
