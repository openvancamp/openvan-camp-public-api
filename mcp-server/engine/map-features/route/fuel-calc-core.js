/**
 * Pure-функции расчёта стоимости топлива.
 *
 * Используется в:
 *  - resources/views/partials/fuel-calculator-js.blade.php  (Alpine mixin)
 *  - resources/js/maps2/index.js                            (route panel на /maps)
 *
 * Все расчёты ведутся в БАЗОВЫХ единицах: литры, километры, EUR. UI отвечает
 * за конверсию пользовательского ввода → база перед вызовом этих функций.
 *
 * 🔴 Единый источник правды для fuel-калькуляторов — изменения вносить ТОЛЬКО здесь.
 */

export const LITERS_PER_GAL     = 3.78541;   // 1 US gallon = 3.78541 litres
export const LITERS_PER_IMP_GAL = 4.54609;   // 1 imperial gallon (Кайманы и др. брит. территории)
export const KM_PER_MILE        = 1.60934;   // 1 mile = 1.60934 km
export const MPG_FACTOR         = 235.214583; // L/100km = MPG_FACTOR / mpg (US)

/**
 * Литров в объёмной единице. Зеркало FuelGradeCatalog::literFactors() (PHP).
 * Единица, которой здесь нет (kg, m3), пересчёту не подлежит — вызывающий код
 * оставляет такую цену как есть.
 */
export const LITERS_PER_UNIT = {
    liter: 1,
    gallon: LITERS_PER_GAL,
    imperial_gallon: LITERS_PER_IMP_GAL,
};

// ---------- Unit conversion helpers ----------

export function literToGallon(v) { return v == null ? null : v / LITERS_PER_GAL; }
export function gallonToLiter(v) { return v == null ? null : v * LITERS_PER_GAL; }
export function kmToMile(v)      { return v == null ? null : v / KM_PER_MILE; }
export function mileToKm(v)      { return v == null ? null : v * KM_PER_MILE; }

/**
 * Конверсия объёма в произвольных единицах.
 * @param {number|null} value
 * @param {'liter'|'gallon'} fromUnit
 * @param {'liter'|'gallon'} toUnit
 */
export function convertVolume(value, fromUnit, toUnit) {
    if (value == null || fromUnit === toUnit) return value;
    const from = LITERS_PER_UNIT[fromUnit];
    const to   = LITERS_PER_UNIT[toUnit];
    if (!from || !to) return value;
    return value * from / to;
}

/**
 * Конверсия ЦЕНЫ ЗА ЕДИНИЦУ (цена за галлон ↔ цена за литр).
 * Обратна convertVolume: объёма больше — цена за него выше.
 */
/** Плотность автомобильного LPG, кг/л. Зеркало FuelGradeCatalog::LPG_KG_PER_LITER (PHP). */
export const LPG_KG_PER_LITER = 0.51;

/**
 * Цена за ЛИТР для расчёта маршрута: объёмные единицы — точно, LPG за кг — по плотности
 * (≈; Таиланд, Пакистан, Гана, Зимбабве), метан за кг/м³ — null (в литры не переводится).
 * Зеркало FuelGradeCatalog::routePricePerLiter (PHP).
 */
export function routePricePerLiter(value, unit, grade) {
    if (value == null) return null;
    const u = unit || 'liter';
    if (LITERS_PER_UNIT[u]) return convertUnitPrice(value, u, 'liter');
    return (grade === 'lpg' && u === 'kg') ? value * LPG_KG_PER_LITER : null;
}

/** Цена переведена из кг по плотности — приблизительная (подписывать «≈»). */
export function isApproxRoutePrice(unit, grade) {
    return grade === 'lpg' && unit === 'kg';
}

export function convertUnitPrice(value, fromUnit, toUnit) {
    if (value == null || fromUnit === toUnit) return value;
    const from = LITERS_PER_UNIT[fromUnit];
    const to   = LITERS_PER_UNIT[toUnit];
    if (!from || !to) return value;
    return value / from * to;
}

/**
 * Конверсия расхода (volume per 100 distance) между парами единиц.
 * Например: 10 L/100km ↔ 2.64 gal/100km ↔ 4.25 gal/100mi ↔ 16.1 L/100mi.
 */
export function convertConsumption(value, fromVolU, toVolU, fromDistU, toDistU) {
    if (value == null) return value;
    if (fromVolU === toVolU && fromDistU === toDistU) return value;
    // Normalize to L/100km
    let lper100km = value;
    if (fromVolU  === 'gallon') lper100km *= LITERS_PER_GAL;
    if (fromDistU === 'miles')  lper100km /= KM_PER_MILE;
    // De-normalize to (toVolU, toDistU)
    let out = lper100km;
    if (toVolU  === 'gallon') out /= LITERS_PER_GAL;
    if (toDistU === 'miles')  out *= KM_PER_MILE;
    return out;
}

/** L/100km ↔ MPG (US): 235.214583 / X. */
export function lper100kmToMpg(v) { return v == null || v === 0 ? null : MPG_FACTOR / v; }
export function mpgToLper100km(v) { return v == null || v === 0 ? null : MPG_FACTOR / v; }

/** Привести расход (в выбранных единицах) к базе L/100km. */
export function consumptionToLper100km(value, volU, distU) {
    if (value == null) return null;
    let v = value;
    if (volU  === 'gallon') v *= LITERS_PER_GAL;
    if (distU === 'miles')  v /= KM_PER_MILE;
    return v;
}

// ---------- Расчёт сегмента ----------

/**
 * Сколько литров потратится на сегмент distKm километров.
 * @param {number} distKm  расстояние в km (базовая единица)
 * @param {number} lper100km расход в L/100km (базовая единица)
 */
import { loadCountryAt } from './country-at.js';


/**
 * Разбивка маршрута на страны с километрами — ЕДИНЫЙ источник для карты и калькулятора.
 *
 * Страну точки определяет country-coder прямо в браузере по границам, без сети. До этого
 * калькулятор спрашивал `/geocode/reverse` по 40 точкам и получал страну БЛИЖАЙШЕГО ГОРОДА:
 * у Женевы ближайший город швейцарский, и маршрут Рим→Париж, который идёт по французской
 * стороне, получал 89 км несуществующей Швейцарии (самое дорогое топливо в Европе), а Италия
 * теряла 270 км. Эталонный проход по всем 2719 точкам даёт Италию 804 км и Францию 616 км.
 *
 * Вес участка — его реальная длина: после упрощения геометрии точки расставлены неравномерно
 * (на прямой редко, на серпантине густо), и счёт по числу точек приписывал извилистым странам
 * лишние километры.
 *
 * @param {Array<[number, number]>} coords геометрия маршрута [[lng, lat], ...]
 * @param {number} totalKm длина маршрута по данным провайдера
 * @returns {Promise<Array<{cc: string, km: number}>>}
 */
export async function countrySegments(coords, totalKm) {
    if (!Array.isArray(coords) || coords.length < 2 || !(totalKm > 0)) { return []; }

    // Страна точки — с территориями «как на земле» (Северный Кипр, Курдистан), тем же
    // ответом, что у сервера: голый country-coder терял километры Северного Кипра.
    let countryAt;
    try {
        countryAt = await loadCountryAt();
    } catch (e) {
        return [];
    }

    // 400 сэмплов на маршрут в 3000 км — точка каждые 7 км. Граница страны при этом
    // определяется с точностью до нескольких километров, а стоит это миллисекунды.
    const nSamples = Math.min(400, coords.length);
    const step = Math.max(1, Math.floor(coords.length / nSamples));
    const samples = [];
    for (let i = 0; i < coords.length; i += step) { samples.push(coords[i]); }
    if (samples[samples.length - 1] !== coords[coords.length - 1]) { samples.push(coords[coords.length - 1]); }

    const rawLengths = [];
    let rawTotal = 0;
    for (let i = 0; i < samples.length - 1; i++) {
        const km = haversineKm(samples[i], samples[i + 1]);
        rawLengths.push(km);
        rawTotal += km;
    }
    // Ломаная по сэмплам короче настоящей дороги — приводим её к длине от провайдера.
    const scale = rawTotal > 0 ? totalKm / rawTotal : 1;

    const segments = [];
    for (let i = 0; i < samples.length - 1; i++) {
        let cc = null;
        try {
            cc = countryAt(samples[i]) || countryAt(samples[i + 1]);
        } catch (e) {
            cc = null;
        }
        if (!cc) { continue; }
        const km = rawLengths[i] * scale;
        const last = segments[segments.length - 1];
        if (last && last.cc === cc) { last.km += km; } else { segments.push({ cc, km }); }
    }

    return collapseBorderZigzags(segments);
}

/**
 * Дорога вдоль пограничной реки у перехода (Lalamor: Эквадор → Перу) по упрощённым
 * границам «прыгает» туда-обратно: A 804, B 19, A 12, B 2311 — в панели две лишние строки.
 * Схлопываем только шаблон A·B·A·B с двумя короткими серединами: страна сменилась один раз.
 * Настоящий короткий транзит (Неум: HR · BA 9 км · HR) так не выглядит и остаётся строкой.
 */
const ZIGZAG_MAX_KM = 30;
const ZIGZAG_SLIVER_KM = 3;
const ZIGZAG_LONG_MAX_KM = 60;
function collapseBorderZigzags(segments) {
    let changed = true;
    while (changed) {
        changed = false;
        for (let i = 1; i + 2 < segments.length; i++) {
            const a = segments[i - 1], b = segments[i], a2 = segments[i + 1], b2 = segments[i + 2];
            // Вторая форма: одна середина — сшивка в 1–2 км, другая длиннее (Белград → Сараево:
            // RS 138 · BA 32 · RS 1 · BA 127). Через два перехода за километр дорога не ходит.
            const short = Math.min(b.km, a2.km), long = Math.max(b.km, a2.km);
            if (a.cc === a2.cc && b.cc === b2.cc
                && ((b.km < ZIGZAG_MAX_KM && a2.km < ZIGZAG_MAX_KM) || (short < ZIGZAG_SLIVER_KM && long < ZIGZAG_LONG_MAX_KM))) {
                a.km += a2.km;
                b2.km += b.km;
                segments.splice(i, 2);
                changed = true;
                break;
            }
        }
    }
    return segments;
}

/**
 * @param {[number, number]} a [lng, lat]
 * @param {[number, number]} b [lng, lat]
 */
function haversineKm(a, b) {
    const R = 6371;
    const lat1 = a[1] * Math.PI / 180;
    const lat2 = b[1] * Math.PI / 180;
    const dLat = lat2 - lat1;
    const dLng = (b[0] - a[0]) * Math.PI / 180;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;

    return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/**
 * Километры каждого участка на пароме или автопоезде: машина едет на борту и топливо не тратит.
 * ferries — участки from_km…to_km от начала маршрута (ответ /api/map/directions).
 */
export function ferryKmBySegment(segments, ferries) {
    let pos = 0;
    return (segments || []).map((seg) => {
        const from = pos;
        pos += seg.km || 0;
        const sea = (ferries || []).reduce((sum, f) => f && f.from_km != null && f.to_km != null
            ? sum + Math.max(0, Math.min(pos, f.to_km) - Math.max(from, f.from_km)) : sum, 0);
        return Math.min(seg.km || 0, sea);
    });
}

export function segmentLiters(distKm, lper100km) {
    if (!distKm || !lper100km) return 0;
    return (distKm * lper100km) / 100;
}

/**
 * Стоимость сегмента в EUR.
 * @param {number} liters       литры топлива
 * @param {number} priceEurPerL цена за литр в EUR
 */
export function segmentCostEur(liters, priceEurPerL) {
    if (!liters || priceEurPerL == null) return 0;
    return liters * priceEurPerL;
}

// ---------- Оптимизация заправки ----------

/**
 * Стратегия «когда заправляться чтобы было дешевле» (жадная, как у водителя с картой цен).
 *
 * На каждом сегменте: сначала покрываем дефицит топлива на саму страну, затем на выезде
 * смотрим вперёд:
 *  - если впереди (в пределах маршрута) есть страна ДЕШЕВЛЕ текущей — берём ровно
 *    столько, чтобы до неё доехать (но не больше бака);
 *  - если дешевле впереди нет — выезжаем с полным баком (min(топливо до финиша, бак)).
 * Итог: в страну с более дорогим топливом въезжаем с полным баком. В стране, где нужно
 * несколько заправок, последняя — у границы, поэтому «куплено в стране» может быть
 * больше бака; флаг tankFullAtExit говорит UI, что перед границей нужен полный бак.
 *
 * Страна с неизвестной ценой не считается «дешевле» — через неё едем на запасе.
 *
 * @param {Array<{cc:string, km:number, literNeed?:number}>} segments
 * @param {Record<string, number|null>}   pricesEurPerL  по коду страны
 * @param {number}                        tankCapacityLiters
 * @returns {Array<{cc:string, km:number, litersBought:number, costEur:number, priceEurPerL:number|null, tankFullAtExit:boolean}>}
 */
export function calcOptimalFillStrategy(segments, pricesEurPerL, tankCapacityLiters) {
    const n = segments.length;
    const fuels = [];
    const prices = [];
    for (let i = 0; i < n; i++) {
        fuels[i]  = segments[i].literNeed != null ? segments[i].literNeed : 0;
        prices[i] = pricesEurPerL[segments[i].cc] ?? null;
    }
    let tankLevel = 0;
    const result = [];
    for (let i = 0; i < n; i++) {
        const fuelNeeded = fuels[i];
        const priceEur   = prices[i];
        let litersBought = 0;
        let costEur      = 0;
        let tankFullAtExit = false;
        // 1) Покрыть дефицит для текущего сегмента
        if (tankLevel < fuelNeeded) {
            const deficit = fuelNeeded - tankLevel;
            litersBought = deficit;
            if (priceEur != null) costEur = deficit * priceEur;
            tankLevel = 0;
        } else {
            tankLevel -= fuelNeeded;
        }
        // 2) На выезде: топлива до ближайшей более дешёвой страны (или до финиша)
        if (priceEur != null && i + 1 < n) {
            let fuelToCheaper = 0;
            for (let j = i + 1; j < n; j++) {
                if (prices[j] != null && prices[j] < priceEur) break;
                fuelToCheaper += fuels[j];
            }
            const target = Math.min(fuelToCheaper, tankCapacityLiters);
            const toFill = target - tankLevel;
            if (toFill > 0.5) {
                litersBought += toFill;
                costEur      += toFill * priceEur;
                tankLevel    += toFill;
            }
            tankFullAtExit = target >= tankCapacityLiters - 0.5;
        }
        result.push({
            cc: segments[i].cc,
            km: segments[i].km,
            litersBought,
            costEur,
            priceEurPerL: priceEur,
            tankFullAtExit,
        });
    }
    return result;
}

/**
 * Классификация заправки в стране для подписи-действия под строкой:
 *  'reserve' — ничего не покупаем, едем на запасе из бака;
 *  'full'    — заливаем (почти) полный бак (дешёвая страна, берём про запас);
 *  'topup'   — частичный долив (запаса из бака не хватило);
 *  'multi'   — топлива на участок нужно больше одного бака (несколько заправок);
 *              в этом случае :litersBought — суммарный расход по стране, а НЕ объём
 *              одной заправки, поэтому подпись «залейте полный бак» неприменима.
 *
 * @param {number} litersBought      сколько куплено в стране (в тех же единицах, что и tank)
 * @param {number} tankCapacity
 * @returns {'reserve'|'full'|'topup'|'multi'}
 */
export function classifyFill(litersBought, tankCapacity) {
    if (!litersBought || litersBought <= 0.5) return 'reserve';
    if (tankCapacity > 0 && litersBought > tankCapacity + 0.5) return 'multi';
    if (tankCapacity > 0 && litersBought >= tankCapacity - 0.5) return 'full';
    return 'topup';
}

/**
 * Оценка числа заправок для участка, который не помещается в один бак.
 * Минимум 2 (раз litersBought > бака — одной заправки точно мало).
 *
 * @param {number} litersBought
 * @param {number} tankCapacity
 * @returns {number}
 */
export function estimateRefuels(litersBought, tankCapacity) {
    if (!(tankCapacity > 0)) return 1;
    return Math.max(2, Math.round(litersBought / tankCapacity));
}

// ---------- Electricity (EV) tariff resolution — ЕДИНЫЙ ИСТОЧНИК ----------
// Используется и в калькуляторе /tools/* (Alpine mixin), и в роут-панели /maps (maps2/index.js).
// Любые изменения режимов/дефолта/разрешения цены — ТОЛЬКО здесь.

/** Режимы EV-тарифа из нашей базы (в порядке отображения). key — ключ в prices_eur.
 *  «Своя цена» — отдельный глобальный чекбокс (для любого топлива), НЕ режим EV. */
export const EV_MODES = [
    { id: 'home', key: 'home_avg'  },
    { id: 'dc',   key: 'public_dc' },
];

/** Режим по умолчанию: DC быстрая (реалистичная дорожная цена, лучшее покрытие). */
export const DEFAULT_EV_MODE = 'dc';

/**
 * Единый приоритет цены за единицу (EUR): своя цена → EV-режим базы → локальная цена страны.
 * Используется и в калькуляторе, и на карте — НЕ дублировать приоритет в другом месте.
 * @param {Object} o
 * @param {boolean} o.customEnabled  включён глобальный чекбокс «Своя цена»
 * @param {number|null} o.customEur   введённая цена EUR/единица (литр для жидкого, кВт·ч для EV)
 * @param {boolean} o.isEv            топливо = электричество
 * @param {Object} o.evData           карта cc → prices_eur (для EV)
 * @param {string} o.cc               код страны
 * @param {string} o.evMode           home | dc
 * @param {number|null} o.localEur     локальная цена страны EUR/единица (для жидкого; уже сконвертирована)
 * @returns {number|null} EUR/единица или null если цена неизвестна
 */
export function resolveUnitPriceEur(o) {
    if (o.customEnabled) { return o.customEur != null ? o.customEur : null; }
    if (o.isEv) { return evPriceEurFor(o.evData, o.cc, o.evMode, null); }
    return o.localEur != null ? o.localEur : null;
}

/**
 * Чем считать, если цены на выбранное топливо в стране нет (02.01.2027, решение владельца: человек
 * не должен видеть «—» вместо стоимости). Сначала обычное топливо того же мотора, затем соседние
 * марки. Газовые машины и E85 ездят и на бензине — их считаем по бензину.
 * Зеркало App\\Services\\Map\\Route\\RouteFuelPrice::FALLBACK (PHP).
 */
export const FUEL_FALLBACK = {
    kerosene: ['diesel', 'diesel_regular', 'diesel_premium'],
    diesel: ['diesel_regular', 'diesel_premium'],
    diesel_regular: ['diesel', 'diesel_premium'],
    diesel_premium: ['diesel', 'diesel_regular'],
    gasoline: ['gasoline_premium', 'gasoline_regular', 'gasoline_super'],
    gasoline_regular: ['gasoline', 'gasoline_premium', 'gasoline_super'],
    gasoline_premium: ['gasoline', 'gasoline_super', 'gasoline_regular'],
    gasoline_super: ['gasoline_premium', 'gasoline', 'gasoline_regular'],
    lpg: ['gasoline', 'gasoline_regular', 'gasoline_premium', 'gasoline_super'],
    cng: ['gasoline', 'gasoline_regular', 'gasoline_premium', 'gasoline_super'],
    e85: ['gasoline', 'gasoline_regular', 'gasoline_premium', 'gasoline_super'],
};

/** Первая известная цена: выбранное топливо, затем замены. eurOf(grade) → EUR за литр или null. */
export function resolveFuelGrade(grade, eurOf) {
    for (const g of [grade].concat(FUEL_FALLBACK[grade] || [])) {
        const eur = eurOf(g);
        if (eur != null && isFinite(eur) && eur > 0) { return { eur, grade: g }; }
    }
    return null;
}

/** Медиана цен: средний вариант, который не сдвигают страны с почти бесплатным топливом. */
export function medianPrice(values) {
    const v = (values || []).filter(x => x != null && isFinite(x) && x > 0).sort((a, b) => a - b);
    if (!v.length) { return null; }
    const m = v.length >> 1;
    return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

function currencyAmount(value, currency, symbols, suffixCurrencies, decimals) {
    if (value == null || !isFinite(value)) { return null; }
    const sym = (symbols && symbols[currency]) || currency;
    const sep = sym.length > 1 ? '\u00a0' : '\u00a0';
    const val = value.toFixed(decimals == null ? 2 : decimals);
    return (suffixCurrencies || []).indexOf(currency) >= 0 ? val + sep + sym : sym + val;
}

function convertCurrency(value, fromCurrency, toCurrency, rates) {
    if (value == null || !fromCurrency || !toCurrency) { return null; }
    if (fromCurrency === toCurrency) { return value; }
    const fromRate = fromCurrency === 'EUR' ? 1 : rates && rates[fromCurrency];
    const toRate = toCurrency === 'EUR' ? 1 : rates && rates[toCurrency];
    if (!fromRate || !toRate) { return null; }
    return (value / fromRate) * toRate;
}

function applyUnit(value, nativeUnit, displayUnit) {
    if (value == null) { return null; }
    return convertUnitPrice(value, nativeUnit || 'liter', displayUnit || 'liter');
}

function unitSuffix(displayUnit, labels) {
    if (displayUnit === 'gallon') { return (labels && labels.gallon) || 'gal'; }
    if (displayUnit === 'kwh') { return (labels && labels.kwh) || 'kWh'; }
    return (labels && labels.liter) || 'L';
}

/**
 * Единый формат цены за единицу для route UI: selected/unit (local · USD · EUR).
 * Работает для всех fuel grades и EV; source может быть native local price или EUR-price.
 */
export function formatUnitPriceBreakdown(opts) {
    const rates = opts.rates || {};
    const displayCurrency = opts.displayCurrency || 'EUR';
    const displayUnit = opts.displayUnit || 'liter';
    const nativeUnit = opts.nativeUnit || displayUnit;
    const symbols = opts.currencySymbols || {};
    const suffixCurrencies = opts.suffixCurrencies || [];
    const decimals = opts.decimals == null ? 2 : opts.decimals;
    const localCurrency = opts.localCurrency || opts.currency || 'EUR';
    const localPriceRaw = opts.localPriceRaw;
    const eurPriceRaw = opts.eurPriceRaw;

    let eurPerUnit = eurPriceRaw != null ? applyUnit(eurPriceRaw, 'liter', displayUnit) : null;
    if (displayUnit === 'kwh') { eurPerUnit = eurPriceRaw; }

    if (eurPerUnit == null && localPriceRaw != null) {
        const localPerDisplayUnit = applyUnit(localPriceRaw, nativeUnit, displayUnit);
        eurPerUnit = convertCurrency(localPerDisplayUnit, localCurrency, 'EUR', rates);
    }

    if (eurPerUnit == null) { return null; }

    const localPerUnit = localPriceRaw != null
        ? applyUnit(localPriceRaw, nativeUnit, displayUnit)
        : convertCurrency(eurPerUnit, 'EUR', localCurrency, rates);
    const selectedPerUnit = displayCurrency === localCurrency && localPerUnit != null
        ? localPerUnit
        : convertCurrency(eurPerUnit, 'EUR', displayCurrency, rates);

    const primary = currencyAmount(selectedPerUnit, displayCurrency, symbols, suffixCurrencies, decimals);
    if (!primary) { return null; }

    const secondary = [];
    const pushed = new Set([displayCurrency]);
    const pushCurrency = function (currency, value) {
        if (!currency || pushed.has(currency)) { return; }
        const text = currencyAmount(value, currency, symbols, suffixCurrencies, decimals);
        if (!text) { return; }
        pushed.add(currency);
        secondary.push(text);
    };

    pushCurrency(localCurrency, localPerUnit);
    pushCurrency('USD', convertCurrency(eurPerUnit, 'EUR', 'USD', rates));
    pushCurrency('EUR', eurPerUnit);

    const suffix = '/' + unitSuffix(displayUnit, opts.unitLabels);
    return {
        primary: primary,
        secondary: secondary.join(' · '),
        unit: unitSuffix(displayUnit, opts.unitLabels),
        text: primary + suffix + (secondary.length ? ' (' + secondary.join(' · ') + ')' : ''),
    };
}

/** id режима → ключ в prices_eur (home_avg/public_dc); custom/неизвестный → null. */
export function evModeKey(mode) {
    const m = EV_MODES.find((x) => x.id === mode);
    return m ? m.key : null;
}

/**
 * Цена EV в EUR/кВт·ч для страны по режиму. Источник — наша база EvCharging.
 * home/dc → per-country из prices_eur (fallback public_ac); custom → цена пользователя.
 * @param {Object} evData  карта cc → { prices_eur: {home_avg, public_ac, public_dc} }
 * @param {string} cc      код страны
 * @param {string} mode    home | dc | custom
 * @param {number|null} customEur  цена пользователя (для custom и как fallback при отсутствии данных)
 * @returns {number|null}  EUR/кВт·ч или null
 */
export function evPriceEurFor(evData, cc, mode) {
    const pe = evData && evData[cc] && evData[cc].prices_eur;
    if (!pe) { return null; }
    const k = evModeKey(mode);
    if (k && pe[k] != null) { return pe[k]; }
    return pe.public_ac != null ? pe.public_ac : null;
}

/**
 * Средняя цена базы EV по списку стран (для подсказки «средняя по маршруту» в режимах home/dc).
 * @returns {number|null} средняя EUR/кВт·ч или null
 */
export function evDbAvgEur(evData, ccList, mode) {
    const k = evModeKey(mode);
    const vals = [];
    for (const cc of ccList || []) {
        const pe = evData && evData[cc] && evData[cc].prices_eur;
        if (!pe) { continue; }
        const v = k && pe[k] != null ? pe[k] : (pe.public_ac != null ? pe.public_ac : null);
        if (v != null) { vals.push(v); }
    }
    if (!vals.length) { return null; }
    return vals.reduce((a, b) => a + b, 0) / vals.length;
}

/** Известна ли цена EV по стране для режима (home/dc — есть запись в базе; custom — всегда да). */
export function evPriceKnown(evData, cc, mode) {
    const pe = evData && evData[cc] && evData[cc].prices_eur;
    if (!pe) { return false; }
    const k = evModeKey(mode);
    return (k && pe[k] != null) || pe.public_ac != null;
}

// ---------- Cross-border hints (паромы + разница цен) ----------

/**
 * Известные паромные переправы между странами. Ключи — отсортированная пара "AA-BB".
 * Используется и в панели маршрута на /maps, и в калькуляторе /tools/fuel-cost-calculator —
 * любые изменения вносить ТОЛЬКО здесь.
 */
export const FERRY_ROUTES = {
    'ES-MA': { route: 'Tarifa → Tanger Med',            durationMin: 60 },
    'ES-DZ': { route: 'Almería → Alger',            durationMin: 480 },
    'FR-GB': { route: 'Calais → Dover',                  durationMin: 90 },
    'IE-GB': { route: 'Dublin → Holyhead',               durationMin: 195 },
    'IE-FR': { route: 'Rosslare → Cherbourg',            durationMin: 1020 },
    'ES-IE': { route: 'Bilbao → Rosslare',               durationMin: 1800 },
    'GB-NL': { route: 'Harwich → Hook of Holland',       durationMin: 420 },
    'EE-FI': { route: 'Tallinn → Helsinki',              durationMin: 120 },
    'FI-SE': { route: 'Helsinki → Stockholm',            durationMin: 660 },
    'DE-SE': { route: 'Rostock → Trelleborg',            durationMin: 360 },
    'DK-SE': { route: 'Helsingør → Helsingborg',     durationMin: 20 },
    'DE-DK': { route: 'Puttgarden → Rødby',         durationMin: 45 },
    'DE-FI': { route: 'Travemünde → Helsinki',      durationMin: 1800 },
    'DK-NO': { route: 'Hirtshals → Kristiansand',        durationMin: 195 },
    'PL-SE': { route: 'Świnoujście → Ystad',     durationMin: 420 },
    'LV-SE': { route: 'Ventspils → Nynäshamn',      durationMin: 1500 },
    'LT-SE': { route: 'Klaipėda → Karlshamn',       durationMin: 840 },
    'GR-IT': { route: 'Patras → Bari',                   durationMin: 870 },
    'HR-IT': { route: 'Split → Ancona',                  durationMin: 660 },
    'AL-IT': { route: 'Durrës → Bari',              durationMin: 540 },
    'ME-IT': { route: 'Bar → Bari',                      durationMin: 540 },
    'ES-IT': { route: 'Barcelona → Civitavecchia',       durationMin: 1200 },
    'IT-TN': { route: 'Civitavecchia → Tunis',           durationMin: 1440 },
    'GR-TR': { route: 'Lesbos → Ayvalık',           durationMin: 90 },
    'DK-FO': { route: 'Hirtshals → Tórshavn',       durationMin: 2160 },
    'FO-IS': { route: 'Tórshavn → Seyðisfjörður', durationMin: 1080 },
};

export function getFerryBetween(cc1, cc2) {
    if (!cc1 || !cc2 || cc1 === cc2) return null;
    return FERRY_ROUTES[cc1 + '-' + cc2] || FERRY_ROUTES[cc2 + '-' + cc1] || null;
}

/**
 * Время в пути «138 ч 5 мин» из секунд. Сначала округляем ОБЩЕЕ число минут, потом делим:
 * раньше минуты округлялись от остатка отдельно от часов и выходило «137 ч 60 мин» (10.12.2026).
 * @param {number} sec — секунд
 * @param {string} hShort — локализованный «ч» / «h»
 * @param {string} minShort — локализованный «мин» / «min»
 * @returns {string|null} null, если времени нет
 */
export function formatDurationHM(sec, hShort, minShort) {
    if (!sec) return null;
    const total = Math.round(Math.abs(sec) / 60);
    const h = Math.floor(total / 60);
    const m = total % 60;
    const hL = hShort || 'h', mL = minShort || 'min';
    return h > 0 ? (h + '\u00a0' + hL + (m > 0 ? ' ' + m + '\u00a0' + mL : '')) : (m + '\u00a0' + mL);
}

/**
 * Форматирует длительность парома в локализованную строку.
 * @param {number} min — минут
 * @param {string} hShort — локализованный "ч" / "h" / "Std" / "sa"
 * @param {string} minShort — локализованный "мин" / "min" / "Min" / "dk"
 */
export function formatFerryDuration(min, hShort, minShort) {
    if (!min || min <= 0) return '';
    if (min < 60) return min + ' ' + (minShort || 'min');
    const h = Math.round(min / 60);
    return h + ' ' + (hShort || 'h');
}

/**
 * Заполнить шаблон вида "Паром :route · ~:duration".
 */
export function formatFerryHintText(ferry, tmpl, hShort, minShort) {
    const durStr = formatFerryDuration(ferry.durationMin, hShort, minShort);
    return (tmpl || 'Ferry :route · ~:duration')
        .replace(':route', ferry.route)
        .replace(':duration', durStr);
}

/* ── Паромы и высоты маршрута: одна логика для панели /maps и калькулятора /tools (06.12.2026).
   До этого калькулятор держал свою копию подсказок и искал паром по словарю пар стран. ── */

/** Паром из ответа сервера (FerryRouteMatcher) → подсказка. Текст — без HTML, экранирует вызывающий. */
export function ferryHintFromLeg(f) {
    let route = f.from && f.to ? f.from + ' → ' + f.to : (f.name || '');
    if (f.operators && f.operators.length) {
        // «Scandlines, Scandlines GmbH» — одна компания под двумя подписями OSM: оставляем короткую.
        const ops = f.operators.filter((op, i, all) => !all.some((other, j) => j !== i && other.length < op.length && op.indexOf(other) === 0)
            && all.indexOf(op) === i);
        route += ' (' + ops.slice(0, 2).join(', ') + ')';
    }
    return {
        id: f.id || null, fare: f.fare && f.fare.prices ? f.fare : null, route, durationMin: f.duration_min,
        train: f.kind === 'shuttle_train', free: f.free === true, season: f.season || null, fares: f.motorhome_fares || null,
        buy: /^https:\/\//.test(f.booking_url || '') ? f.booking_url : null,
        fromKm: typeof f.from_km === 'number' ? f.from_km : null, toKm: typeof f.to_km === 'number' ? f.to_km : null,
        fromPoint: Array.isArray(f.from_point) ? f.from_point : null, toPoint: Array.isArray(f.to_point) ? f.to_point : null,
        // Для карточки страны v2: переправа между странами — отдельный узел на линии, внутри страны — строка карточки.
        fromCc: f.from_cc || null, toCc: f.to_cc || null,
        place: f.from && f.to ? f.from + ' — ' + f.to : (f.name || ''),
        ops: (f.operators || []).filter((op, i, all) => !all.some((other, j) => j !== i && other.length < op.length && op.indexOf(other) === 0)
            && all.indexOf(op) === i).slice(0, 2),
        lengthKm: typeof f.length_km === 'number' ? f.length_km : null,
    };
}

/** Паромы, отходящие из страны i (countries: [{cc, km}] по порядку маршрута): страна причала и его километр. */
export function ferriesFromCountry(ferries, countries, i) {
    if (!Array.isArray(ferries) || !countries[i]) { return []; }
    const starts = [];
    let acc = 0;
    countries.forEach(c => { starts.push(acc); acc += c.km || 0; });
    return ferries.filter(f => {
        const cc = f.from_cc;
        let idx = -1;
        countries.forEach((c, j) => { if ((!cc || c.cc === cc) && starts[j] <= f.from_km + 1) { idx = j; } });
        if (idx === -1) { idx = countries.findIndex(c => c.cc === cc); }
        if (idx === -1) { idx = 0; }
        return idx === i;
    }).map(ferryHintFromLeg);
}

/** «Паром A → B (перевозчик) · ~20 мин · бесплатно · только летом … · кемпер от …» — без цены и билетов. */
export function ferryHintPlainText(hint, T, locale) {
    const day = mmdd => {
        const p = String(mmdd || '').split('-');
        return p.length === 2 ? new Date(2000, +p[0] - 1, +p[1]).toLocaleDateString(locale, { day: 'numeric', month: 'short' }) : '';
    };
    let camper = '';
    const prices = !hint.fare && hint.fares && hint.fares.rows ? hint.fares.rows.map(r => r.single).filter(v => v > 0) : [];
    if (prices.length) {
        const money = new Intl.NumberFormat(locale, { style: 'currency', currency: hint.fares.currency }).format(Math.min(...prices));
        camper = ' · ' + (T.route_ferry_camper || 'campervan from :price').replace(':price', money);
    }
    // Челнок Евротоннеля — поезд, а не паром: своя подпись («Поезд-челнок Фолкстон → Кале · ~35 мин»).
    return formatFerryHintText(hint, hint.train ? (T.route_shuttle || T.route_ferry) : T.route_ferry, T.duration_h_short, T.duration_min_short)
        + (hint.free ? ' · ' + (T.route_ferry_free || 'free') : '')
        + (hint.season && hint.season.from ? ' · ' + (T.route_ferry_summer || 'summer only, :from – :to')
            .replace(':from', day(hint.season.from)).replace(':to', day(hint.season.to)) : '')
        + camper;
}

/**
 * Цена переправы для своей машины: из сводки платных (тогда она уже в сумме «Платные дороги»),
 * иначе из справочника по классу машины. ratesPerEur — курсы за 1 EUR (для перевода в евро).
 */
export function ferryLegPrice(hint, tollItems, vehicleClass, ratesPerEur) {
    if (!hint || !hint.fare) { return null; }
    const item = (tollItems || []).find(it => it.meta && it.meta.kind === 'ferry' && it.meta.slug === hint.fare.slug);
    const toEur = (amount, currency) => currency === 'EUR' ? amount : (ratesPerEur && ratesPerEur[currency] ? amount / ratesPerEur[currency] : null);
    if (item) { return { amount: item.amount_local, currency: item.currency, eur: item.amount_eur != null ? item.amount_eur : toEur(item.amount_local, item.currency), inTotal: true }; }
    const v = hint.fare.prices[vehicleClass] || hint.fare.prices.van || hint.fare.prices.car;
    return v ? { amount: v, currency: hint.fare.currency, eur: toEur(v, hint.fare.currency), inTotal: false } : null;
}

/** «переправа ≈ $50 (52 000 CLP) — уже в сумме платных дорог»: крупно валюта читателя, в скобках — местная. */
export function ferryPriceText(price, T, locale, formatEur, userCurrency) {
    if (!price) { return ''; }
    let local;
    try {
        local = new Intl.NumberFormat(locale, { style: 'currency', currency: price.currency, maximumFractionDigits: price.amount % 1 ? 2 : 0 }).format(price.amount);
    } catch (e) { local = price.amount + ' ' + price.currency; }
    const money = price.eur != null && userCurrency !== price.currency ? '≈ ' + formatEur(price.eur) + ' (' + local + ')' : local;
    const tpl = price.inTotal ? (T.route_ferry_price_in_total || 'crossing :price, included in tolls') : (T.route_ferry_price || 'crossing :price');
    return tpl.replace(':price', money);
}

/** Километры вдоль линии [[lng, lat], …] от её начала. */
export function lineKmAt(coords) {
    const R = 6371, rad = Math.PI / 180, kmAt = [0];
    for (let i = 1; i < coords.length; i++) {
        const a = coords[i - 1], b = coords[i];
        const dLat = (b[1] - a[1]) * rad, dLng = (b[0] - a[0]) * rad;
        const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLng / 2) ** 2;
        kmAt.push(kmAt[i - 1] + 2 * R * Math.asin(Math.sqrt(h)));
    }
    return kmAt;
}

/**
 * Высшая точка каждой страны маршрута: из высших точек кусков линии (road.elev_points, [lng, lat, м])
 * по километру точки на линии относим её к стране (countries: [{km}], в сумме — длина маршрута).
 * Результат по индексу страны: {m, lng, lat, at} (at — индекс вершины линии).
 */
export function countryPeaks(elevPoints, coords, countries) {
    if (!Array.isArray(elevPoints) || !elevPoints.length || !coords || coords.length < 2 || !countries || !countries.length) { return []; }
    const rad = Math.PI / 180, kmAt = lineKmAt(coords);
    let total = 0;
    const ends = [];
    countries.forEach(c => { total += c.km || 0; ends.push(total); });
    const scale = total > 0 ? kmAt[kmAt.length - 1] / total : 1;
    const best = [];
    let from = 0;
    for (const pt of elevPoints) {
        // Точки идут по порядку линии: ближайшую вершину ищем вперёд от прошлой находки.
        let bi = from, bd = Infinity;
        for (let j = from; j < coords.length; j++) {
            const dx = (coords[j][0] - pt[0]) * Math.cos(pt[1] * rad), dy = coords[j][1] - pt[1];
            const d = dx * dx + dy * dy;
            if (d < bd) { bd = d; bi = j; }
            if (bd < 1e-8) { break; }
        }
        if (bd > 0.0025) { continue; }
        from = bi;
        const km = kmAt[bi] / scale;
        let idx = 0;
        while (idx < ends.length - 1 && km > ends[idx]) { idx++; }
        if (!best[idx] || pt[2] > best[idx].m) { best[idx] = { m: pt[2], lng: pt[0], lat: pt[1], at: bi }; }
    }
    return best;
}

/**
 * Строка страны для каждой точки маршрута (points: [{lat, lng}] по порядку) — по километру
 * ближайшей вершины линии. Точка относится к ОДНОЙ строке: вторая Франция в Лион → Женева → Турин
 * не получает «(Лион)». Нет линии — первая и последняя точки к первой и последней строке.
 */
export function waypointRows(points, coords, countries) {
    const n = (countries || []).length;
    if (!n || !points || !points.length) { return []; }
    if (!coords || coords.length < 2) { return points.map((p, k) => k === 0 ? 0 : (k === points.length - 1 ? n - 1 : -1)); }
    const rad = Math.PI / 180, kmAt = lineKmAt(coords);
    let total = 0;
    const ends = [];
    countries.forEach(c => { total += c.km || 0; ends.push(total); });
    const scale = total > 0 ? kmAt[kmAt.length - 1] / total : 1;
    let from = 0;
    return points.map(pt => {
        let bi = from, bd = Infinity;
        for (let j = from; j < coords.length; j++) {
            const dx = (coords[j][0] - pt.lng) * Math.cos(pt.lat * rad), dy = coords[j][1] - pt.lat;
            const d = dx * dx + dy * dy;
            if (d < bd) { bd = d; bi = j; }
        }
        from = bi;
        const km = kmAt[bi] / scale;
        let idx = 0;
        while (idx < ends.length - 1 && km > ends[idx]) { idx++; }
        return idx;
    });
}

/**
 * Возвращает целое число процентов разницы цен (next дороже prev) если разница >5%,
 * иначе null. Используется для подсказки "заправьтесь до полного".
 */
export function pctMoreExpensive(prevPriceEur, nextPriceEur) {
    if (prevPriceEur == null || nextPriceEur == null || prevPriceEur <= 0) return null;
    if (nextPriceEur <= prevPriceEur * 1.05) return null;
    return Math.round((nextPriceEur / prevPriceEur - 1) * 100);
}

/**
 * Заполнить шаблон вида "Заправьтесь до полного в :country — в :next топливо на :percent% дороже".
 */
export function formatFillupHintText(tmpl, countryName, nextName, percent) {
    return (tmpl || 'Fill up in :country — fuel is :percent% more expensive in :next')
        .replace(':country', countryName)
        .replace(':next', nextName)
        .replace(':percent', percent);
}

/**
 * Совет по заправке в стране i: что сделать и почему — одной фразой (панель /maps, калькулятор,
 * «Копировать»). optCosts — стратегия в единицах человека: [{fuelBought, priceEur, tankFullAtExit}];
 * o: {unit, tankCapacity (в тех же единицах), name(j), nameIn(j) — «в Грузии»}.
 * @returns {{skip: boolean, main: string, reason: string}|null}
 */
export function tankAdvice(i, optCosts, T, o) {
    var opt = optCosts && optCosts[i];
    if (!opt || opt.priceEur === null) { return null; }
    var unit = o.unit, rpTankCapacity = o.tankCapacity;
    var n = optCosts.length;
    var place = function (tpl, key, j) {
        return tpl.replace(':' + key + '_in', o.nameIn(j)).replace(':' + key, o.name(j));
    };
    var liters = function (tpl, l) { return tpl.replace(':liters', Math.round(l)).replace(':unit', unit); };
    var bought = function (j) { return optCosts[j] ? optCosts[j].fuelBought : 0; };
    // Сравнения стран — только по настоящим ценам, не по средней по миру.
    var real = function (j) { return optCosts[j] && !optCosts[j].estimated ? optCosts[j].priceEur : null; };
    var kind = classifyFill(opt.fuelBought, rpTankCapacity);

    if (kind === 'reserve') {
        var src = -1;
        for (var b = i - 1; b >= 0; b--) { if (bought(b) > 0.5) { src = b; break; } }
        if (src < 0) { return null; }
        var why = place(T.route_tank_why_skip || 'the fuel from :src will last', 'src', src);
        var dearer = pctMoreExpensive(real(src), real(i));
        if (dearer !== null && T.route_tank_why_here_pricier) { why += '; ' + T.route_tank_why_here_pricier.replace(':percent', dearer); }
        return { skip: true, main: T.route_tank_action_skip || "Don't refuel here", reason: why };
    }

    var main;
    if (kind === 'multi') {
        main = liters(T.route_tank_action_route || 'Buy here: :liters :unit', opt.fuelBought);
    } else if (kind === 'full') {
        main = liters(T.route_tank_action_full || 'Fill up the tank: :liters :unit', opt.fuelBought);
    } else {
        main = liters((opt.tankFullAtExit && T.route_tank_action_topup_full) || T.route_tank_action_topup || 'Top up: :liters :unit', opt.fuelBought);
    }

    var parts = [];
    if (kind === 'multi') {
        parts.push((T.route_tank_action_refuels || 'tank :cap :unit · ~:stops fill-ups')
            .replace(':cap', Math.round(rpTankCapacity)).replace(':unit', unit)
            .replace(':stops', estimateRefuels(opt.fuelBought, rpTankCapacity)));
        if (opt.tankFullAtExit && i + 1 < n && T.route_tank_why_full_at_border) { parts.push(T.route_tank_why_full_at_border); }
    }
    if (i + 1 < n) {
        var next = -1;
        for (var k = i + 1; k < n; k++) { if (bought(k) > 0.5) { next = k; break; } }
        if (next < 0 && T.route_tank_why_to_finish) {
            parts.push(T.route_tank_why_to_finish);
        } else if (next > i + 1 && T.route_tank_why_next_stop) {
            parts.push(place(T.route_tank_why_next_stop, 'next', next));
        }
        // Самая дорогая из стран дальше — до следующей заправки включительно — главная
        // причина брать здесь: «в Грузии дороже на 84%».
        var worst = null, worstAt = -1;
        for (var w = i + 1; w <= (next < 0 ? n - 1 : next); w++) {
            var pct = pctMoreExpensive(real(i), real(w));
            if (pct !== null && (worst === null || pct > worst)) { worst = pct; worstAt = w; }
        }
        if (worstAt >= 0 && T.route_tank_action_pricier) {
            parts.push(place(T.route_tank_action_pricier, 'next', worstAt).replace(':percent', worst));
        } else if (next === i + 1) {
            var nextPrice = real(i) !== null ? real(next) : null;
            if (!opt.tankFullAtExit && nextPrice !== null && nextPrice < opt.priceEur * 0.95 && T.route_tank_why_cheaper_next) {
                parts.push(place(T.route_tank_why_cheaper_next, 'next', next)
                    .replace(':percent', Math.round((1 - nextPrice / opt.priceEur) * 100)));
            } else if (opt.tankFullAtExit && T.route_tank_why_not_cheaper) {
                parts.push(place(T.route_tank_why_not_cheaper, 'next', next));
            }
        }
    }

    return { skip: false, main: main, reason: parts.join('; ') };
}

/**
 * План заправки страны i для карточки страны (features.countryCard, 07.12.2026): те же решения,
 * что у tankAdvice, но данными, а не фразой — карточка сама решает, что крупно, что бейджем.
 * @returns {null|{skip: true, src: number}|{skip: false, kind: string, liters: number, stops: number,
 *   border: 'full'|'only'|'finish'|null, badge: null|{at: number, pct: number, up: boolean}}}
 */
export function fuelCardPlan(i, optCosts, tankCapacity) {
    const opt = optCosts && optCosts[i];
    if (!opt || opt.priceEur === null) { return null; }
    const n = optCosts.length;
    const bought = (j) => (optCosts[j] ? optCosts[j].fuelBought : 0);
    const real = (j) => (optCosts[j] && !optCosts[j].estimated ? optCosts[j].priceEur : null);
    const kind = classifyFill(opt.fuelBought, tankCapacity);
    if (kind === 'reserve') {
        let src = -1;
        for (let b = i - 1; b >= 0; b--) { if (bought(b) > 0.5) { src = b; break; } }
        return src < 0 ? null : { skip: true, src };
    }
    const plan = {
        skip: false, kind, liters: opt.fuelBought,
        stops: kind === 'multi' ? estimateRefuels(opt.fuelBought, tankCapacity) : 1,
        border: null, badge: null,
    };
    if (i + 1 >= n) { return plan; }
    let next = -1;
    for (let k = i + 1; k < n; k++) { if (bought(k) > 0.5) { next = k; break; } }
    let worst = null, worstAt = -1;
    for (let w = i + 1; w <= (next < 0 ? n - 1 : next); w++) {
        const pct = pctMoreExpensive(real(i), real(w));
        if (pct !== null && (worst === null || pct > worst)) { worst = pct; worstAt = w; }
    }
    if (worstAt >= 0) {
        plan.badge = { at: worstAt, pct: worst, up: true };
        plan.border = opt.tankFullAtExit ? 'full' : (next < 0 ? 'finish' : null);
        return plan;
    }
    const nextPrice = real(i) !== null ? real(i + 1) : null;
    if (next === i + 1 && !opt.tankFullAtExit && nextPrice !== null && nextPrice < opt.priceEur * 0.95) {
        plan.border = 'only';
        plan.badge = { at: i + 1, pct: Math.round((1 - nextPrice / opt.priceEur) * 100), up: false };
    } else if (opt.tankFullAtExit) {
        plan.border = 'full';
    } else if (next < 0) {
        plan.border = 'finish';
    }
    return plan;
}

/**
 * Разбивка «Сэкономлено»: где берём впрок и где за счёт этого не платим дорого.
 * Разница по стране = (куплено − сожжено) × цена этой страны. needs[j] — расход участка в тех же единицах.
 * o: {unit, name(j), formatCost(eur)} → строки без разметки.
 */
export function savingsLines(optCosts, needs, T, o) {
    const lines = [];
    (optCosts || []).forEach((so, j) => {
        if (!so || so.priceEur === null) { return; }
        const diff = so.fuelBought - (needs[j] || 0);
        if (Math.abs(diff) < 1) { return; }
        const tpl = diff > 0 ? T.route_tank_savings_more : T.route_tank_savings_less;
        if (!tpl) { return; }
        lines.push(tpl.replace(':country', o.name(j))
            .replace(':liters', Math.round(Math.abs(diff))).replace(':unit', o.unit)
            .replace(':price', o.formatCost(so.priceEur) + '/' + o.unit));
    });
    return lines;
}

/**
 * Цена страны по регионам маршрута (штаты США): средняя цен регионов, взвешенная по км, как
 * роудбук (plan.js localPrice). Региона или вида топлива нет в ценах — его км идут по средней
 * по стране. states: [{code: 'US-CA', km}] из /api/map/directions (us_states).
 */
export function stateAveragePrices(nationalPrices, subdivisions, states) {
    const byCode = {};
    (subdivisions || []).forEach(sub => { byCode[sub.code] = sub.prices || {}; });
    const prices = {};
    Object.keys(nationalPrices || {}).forEach(grade => {
        const national = nationalPrices[grade];
        if (national == null) { prices[grade] = national; return; }
        let km = 0, sum = 0;
        (states || []).forEach(st => {
            const sp = byCode[st.code] || {};
            const v = grade === 'premium' ? (sp.gasoline_super != null ? sp.gasoline_super : sp.gasoline_premium) : sp[grade];
            sum += st.km * (v != null ? v : national);
            km += st.km;
        });
        prices[grade] = km > 0 ? sum / km : national;
    });
    return prices;
}

// ---------- Sharing / copy ----------

/** ISO-2 страна → emoji-флаг (🇬🇪). */
export function codeToFlag(code) {
    if (!code || code.length !== 2) return '';
    return [...code.toUpperCase()].map(c => String.fromCodePoint(0x1F1E6 - 65 + c.charCodeAt(0))).join('');
}

/**
 * Единый билдер «скопировать результат» для всех страниц с топливным калькулятором.
 * Унифицирует формат на /maps, /tools/fuel-cost-calculator, /tools/fuel-prices,
 * /tools/fuel-prices/{country}.
 *
 * Изменения формата вносить ТОЛЬКО здесь.
 *
 * @param {object} opts
 * @param {?{fromName:string, toName:string}} opts.summary — шапка "From → To" (необяз.)
 * @param {?{fuelLabel:string, consumption, consumptionUnit:string, tankCapacity, tankCapacityUnit:string}} opts.params
 * @param {Array<{cc:string, name:string, city?:string, distance, distanceUnit:string, cost:string, skipped:boolean, action?:string}>} opts.segments
 * @param {Array<{afterIndex:number, type:'ferry'|'fillup', text:string}>} opts.hints
 * @param {{distance, distanceUnit:string, costFormatted:string, liters?, litersUnit?:string, perKm?, perKmUnit?:string, hours?, hoursUnit?:string}} opts.totals
 * @param {?{costFormatted:string}} opts.savings — экономия от tank-opt (необяз.)
 * @param {?{distance?, distanceUnit?:string, rangeFormatted:string, grandTotalFormatted?:string,
 *           byCountry?:Array<{name:string, amount:string}>, vignettes?:Array<{name:string, amount:string, period:string}>,
 *           partial?:boolean, partialNote?:string}} opts.tolls — плата за платные дороги (необяз.)
 * @param {string} opts.url — текущий URL страницы для футера
 * @param {object} opts.t — переводы (route_share_params, route_share_breakdown, route_share_savings,
 *                          route_share_route, route_share_total, route_share_footer, route_tank_skip,
 *                          ferry_flag_template для "⛴️ 🇪🇸→🇲🇦 ...")
 * @returns {string}
 */
export function buildShareableRouteText(opts) {
    const lines = [];
    const t = opts.t || {};
    const hintByIdx = {};
    if (opts.hints) {
        for (const h of opts.hints) hintByIdx[h.afterIndex] = h;
    }

    // Шапка From → To
    if (opts.summary && opts.summary.fromName && opts.summary.toName) {
        lines.push(opts.summary.fromName + ' → ' + opts.summary.toName);
        lines.push('');
    }

    // Параметры расчёта (топливо · расход · бак)
    if (opts.params && t.route_share_params) {
        const p = opts.params;
        const header = t.route_share_params
            .replace(':fuel', p.fuelLabel || '')
            .replace(':cons', p.consumption != null ? p.consumption : '')
            .replace(':consUnit', p.consumptionUnit || '')
            .replace(':tank', p.tankCapacity != null ? p.tankCapacity : '')
            .replace(':tankUnit', p.tankCapacityUnit || '');
        lines.push(header);
        lines.push('');
    }

    // Список сегментов с inline-подсказками
    let hasSkipped = false;
    for (let i = 0; i < opts.segments.length; i++) {
        const s = opts.segments[i];
        const flag = codeToFlag(s.cc);
        const city = s.city ? ' (' + s.city + ')' : '';
        const star = s.skipped ? '*' : '';
        let tail = '';
        const hint = hintByIdx[i];
        if (hint) {
            if (hint.type === 'ferry') {
                const fromFlag = codeToFlag(s.cc);
                const toFlag = i + 1 < opts.segments.length ? codeToFlag(opts.segments[i + 1].cc) : '';
                tail = ' (⛴️ ' + (fromFlag && toFlag ? fromFlag + '→' + toFlag + ' ' : '') + hint.text + ')';
            } else {
                tail = ' (⛽ ' + hint.text + ')';
            }
        }
        if (s.action) {
            tail += ' (⛽ ' + s.action + ')';
        }
        if (s.note) {
            tail += ' (❓ ' + s.note + ')';
        }
        if (s.toll) {
            tail += ' (\u{1F6E3} ' + s.toll + ')';
        }
        lines.push(`${i + 1}. ${flag} ${s.name}${city} — ${s.distance} ${s.distanceUnit} · ${s.cost}${star}${tail}`);
        if (s.skipped) hasSkipped = true;
    }
    lines.push('');

    // Итоги
    if (opts.totals) {
        const labelRoute = t.route_share_route || 'Route';
        const labelTotal = t.route_share_total || 'Total';
        lines.push(labelRoute + ': ' + opts.totals.distance + ' ' + opts.totals.distanceUnit);
        lines.push(labelTotal + ': ' + opts.totals.costFormatted);
        // Сводка-аналитика (литры · ₽/км · часы в пути) — только если переданы все поля
        if (t.route_share_breakdown && opts.totals.liters != null && opts.totals.perKm != null && opts.totals.hours != null) {
            const bd = t.route_share_breakdown
                .replace(':liters', opts.totals.liters)
                .replace(':litersUnit', opts.totals.litersUnit || '')
                .replace(':perKm', opts.totals.perKm)
                .replace(':perKmUnit', opts.totals.perKmUnit || '')
                .replace(':hours', opts.totals.hours)
                .replace(':hoursUnit', opts.totals.hoursUnit || '');
            lines.push(bd);
        }
    }

    // Плата за дороги: отдельной строкой под итогом по топливу, диапазоном — в закрытых
    // системах цена зависит от съездов, и точную цифру мы назвать не можем.
    if (opts.tolls && opts.tolls.rangeFormatted) {
        const tolls = opts.tolls;
        const tollLine = tolls.distance != null && t.route_share_tolls
            ? t.route_share_tolls
                .replace(':distance', (tolls.distance + ' ' + (tolls.distanceUnit || '')).trim())
                .replace(':amount', tolls.rangeFormatted)
            : (t.route_share_tolls_short || 'Toll roads: :amount').replace(':amount', tolls.rangeFormatted);
        lines.push('\u{1F6E3} ' + tollLine);

        if (tolls.vignettes && tolls.vignettes.length && t.route_share_vignettes) {
            const list = tolls.vignettes
                .map((v) => v.name + ' ' + v.amount + (v.period ? ' (' + v.period + ')' : ''))
                .join(' \u00b7 ');
            lines.push('\u{1F9FE} ' + t.route_share_vignettes.replace(':list', list));
        }

        if (tolls.grandTotalFormatted && t.route_share_grand_total) {
            lines.push('\u{1F4B0} ' + t.route_share_grand_total.replace(':amount', tolls.grandTotalFormatted));
        }
    }

    // Экономия от оптимизации (если применимо)
    if (opts.savings && opts.savings.costFormatted && t.route_share_savings) {
        lines.push(t.route_share_savings.replace(':amount', opts.savings.costFormatted));
    }

    // Предупреждение о неполноте — последним среди цифр, чтобы его прочли вместе с ними.
    if (opts.tolls && opts.tolls.partial && opts.tolls.partialNote) {
        lines.push('\u26A0\uFE0F ' + opts.tolls.partialNote);
    }

    // Footnote для skipped стран
    if (hasSkipped && t.route_tank_skip) {
        lines.push('* ' + t.route_tank_skip);
    }

    // Footer с URL
    if (t.route_share_footer && opts.url) {
        lines.push('');
        lines.push(t.route_share_footer + ' \u{1F449} ' + opts.url);
    }

    return lines.join('\n');
}

// ---------- City search (единый geocoding) ----------
// Единый источник параметров поиска: length>=2, limit=6, БЕЗ types-filter, БЕЗ cyrillic-filter.
// Используется и /maps (doWpSearch) и /tools/* (Alpine searchCity).
// Возвращает Promise<Array<{name, fullName, lat, lng, context, raw}>>
// Возвращает null если запрос был отменён (AbortError).
// strict: сбой сети или сервера — ошибка, а не пустой список («ничего не нашли» и «нет связи» — разное).
// Адреса сервера. По умолчанию — OpenVan.camp; другая карта (ParkX) задаёт свои через configureFuelCalcEndpoints.
const ENDPOINTS = { geocodeSearch: '/geocode/search', routeFailure: '/api/map/route-failure' };
export function configureFuelCalcEndpoints(options) {
    for (const key of Object.keys(options || {})) { if (options[key] !== undefined) { ENDPOINTS[key] = options[key]; } }
}

let _searchAbortCtrl = null;
export async function searchCity(query, opts) {
    opts = opts || {};
    const minLen = opts.minLen || 2;
    if (!query || query.length < minLen) return [];
    if (_searchAbortCtrl) { try { _searchAbortCtrl.abort(); } catch (e) {} }
    _searchAbortCtrl = new AbortController();
    const locale = opts.locale || 'en';
    // Геокодинг через наш прокси /geocode/search (Nominatim) — замена MapTiler Geocoding.
    const url = ENDPOINTS.geocodeSearch + '?q=' + encodeURIComponent(query) + '&lang=' + locale;
    try {
        const res  = await fetch(url, { signal: _searchAbortCtrl.signal });
        if (opts.strict && !res.ok) { throw new Error('geocode ' + res.status); }
        const data = await res.json();
        return (data.features || []).map(f => ({
            name:     f.text || (f.place_name || '').split(',')[0],
            fullName: f.place_name || f.text || '',
            lat:      f.center ? f.center[1] : null,
            lng:      f.center ? f.center[0] : null,
            context:  (f.context || []).map(c => c.text).join(', '),
            raw:      f,
        }));
    } catch (e) {
        if (e && e.name === 'AbortError') return null;
        if (opts.strict) { throw e; }
        return [];
    }
}

/**
 * Единый источник user-visible текста для всех routing-ошибок от /api/map/directions.
 * Используется и /maps, и всеми fuel-calc страницами (/tools/fuel-cost-calculator,
 * /tools/fuel-prices, /tools/fuel-prices/{country} и др.).
 *
 * Добавление нового error-кода: (1) добавить ключ `maps.route_error_<code>` в 7
 * lang/{locale}/maps.php; (2) добавить ветку switch здесь. Никаких правок в Blade
 * или maps2/index.js не нужно — всё пройдёт через эту функцию.
 *
 * @param {string} backendCode  Код от backend: 'same_point' | 'not_found' | 'too_far' | 'unavailable' | другое
 * @param {Object} t            Объект переводов { route_error_*: string }, обычно из MAPS_CONFIG.translations или fuel-calc mapsTranslations
 * @param {number|null} crowKm  Расстояние по прямой в км (только для too_far) — для подстановки {km}
 * @returns {string}            Готовый локализованный текст или пустую строку если t пустой
 */
export function routeErrorText(backendCode, t, crowKm, data) {
    // Сервер сам разобрал, какая точка стоит не там (RouteFailureDiagnosis), и прислал
    // готовый текст на языке страницы — он точнее общего текста по коду.
    if (data && typeof data.message === 'string' && data.message) {
        return data.message;
    }
    const T = t || {};
    const get = (key) => T[key] || '';
    switch (backendCode) {
        case 'same_point':
            return get('route_error_same_point') || 'Start and end points are the same.';
        case 'not_found':
            return get('route_error_not_found') || 'No road route exists between these points.';
        case 'too_far': {
            const tpl = get('route_error_too_far') || 'This route is too long ({km}k km in a straight line).';
            const km = crowKm ? Math.round(crowKm / 1000) : '';
            return tpl.replace('{km}', km);
        }
        case 'no_toll_free_route':
            // Человек просил объехать платные дороги, а мы не смогли: сказать «маршрута
            // нет» было бы неправдой — маршрут есть, просто платный.
            return get('route_error_no_toll_free_route') || 'Could not build a route avoiding toll roads.';
        case 'closed_border':
            // Дорога есть, но только через закрытую границу Россия↔Украина — такие
            // маршруты не строим (MapsController::CLOSED_BORDERS).
            return get('route_error_closed_border') || 'The only road between these points crosses a closed border.';
        case 'unavailable':
        case 'network':
        default:
            return get('route_error_unavailable') || 'Routing service is temporarily unavailable.';
    }
}

/**
 * Пояснение к маршруту «без платных»: где объехать не вышло и сколько там километров.
 *
 * Сервер строит объезд всегда и не отказывает целиком: кусок, где платной дороге нет
 * альтернативы, остаётся платным, и человек должен знать, в какой он стране. Пустая
 * строка — всё объехали, показывать нечего.
 *
 * @param {{unavoidable?: Array<{cc: string, km: number}>, unchecked?: boolean}|null} tollFree
 * @param {Object} t переводы maps.*
 * @param {(cc: string) => string} countryName
 */
export function tollFreeNoticeText(tollFree, t, countryName) {
    if (!tollFree) return '';
    const T = t || {};
    const parts = [];
    const items = (tollFree.unavoidable || []).map((item) =>
        (T.route_toll_unavoidable_item || '{country} ≈ {km}')
            .replace('{country}', (countryName && countryName(item.cc)) || item.cc)
            // км → единицы человека (мили для США); без VanlifeUnits — метрика с подписью
            .replace('{km}', (typeof window !== 'undefined' && window.VanlifeUnits) ? window.VanlifeUnits.fmt('distance', item.km, { digits: 0 }) : item.km + ' km'));
    if (items.length) {
        parts.push((T.route_toll_unavoidable || 'Toll sections remain: {list}.').replace('{list}', items.join(', ')));
    }
    if (tollFree.unchecked) {
        parts.push(T.route_toll_unchecked || 'Part of the route could not be checked for toll roads.');
    }
    return parts.join(' ');
}

/**
 * Сообщить серверу, что маршрут не построился в браузере.
 *
 * Оборванный на клиенте запрос не оставляет на сервере ни строчки: человек
 * видит «сервис временно недоступен», а в логах пусто и чинить нечего.
 * Маячок ничего не ждёт и ничего не ломает — телеметрия не должна мешать
 * работе страницы.
 *
 * Точки и параметры расчёта сервер кладёт в route_attempt_logs рядом с серверными
 * отказами — по ним потом видно, какие маршруты не строятся.
 *
 * @param {string} reason
 * @param {?{coordinates?:Array<[number,number]>, fuel?:string, tank?:?number, currency?:string, cons?:?number, dist?:string, vol?:string}} route
 */
export function reportRouteFailure(reason, route) {
    try {
        fetch(ENDPOINTS.routeFailure, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(Object.assign({}, route || {}, {
                reason: String(reason || '').slice(0, 200),
                page: location.pathname,
            })),
            keepalive: true,
        }).catch(function () {});
    } catch (e) {
        // Телеметрия не работает — это не повод ронять расчёт маршрута.
    }
}

// Глобальный экспорт для не-модульных скриптов (Alpine inline JS из .blade.php).
if (typeof window !== 'undefined') {
    window.FuelCalc = {
        LITERS_PER_GAL, LITERS_PER_IMP_GAL, LITERS_PER_UNIT, KM_PER_MILE, MPG_FACTOR,
        convertVolume, convertConsumption, consumptionToLper100km,
        lper100kmToMpg, mpgToLper100km,
        ferryKmBySegment, segmentLiters, segmentCostEur, calcOptimalFillStrategy, classifyFill, estimateRefuels,
        countrySegments,
        EV_MODES, DEFAULT_EV_MODE, evModeKey, evPriceEurFor, evDbAvgEur, evPriceKnown, resolveUnitPriceEur, FUEL_FALLBACK, resolveFuelGrade, medianPrice, formatUnitPriceBreakdown,
        literToGallon, gallonToLiter, kmToMile, mileToKm, convertUnitPrice, routePricePerLiter, isApproxRoutePrice, LPG_KG_PER_LITER,
        FERRY_ROUTES, getFerryBetween, formatFerryDuration, formatFerryHintText,
        tankAdvice, savingsLines, stateAveragePrices, waypointRows,
        ferryHintFromLeg, ferriesFromCountry, ferryHintPlainText, ferryLegPrice, ferryPriceText, lineKmAt, countryPeaks,
        pctMoreExpensive, formatFillupHintText,
        codeToFlag, buildShareableRouteText,
        searchCity,
        routeErrorText,
        tollFreeNoticeText,
        reportRouteFailure,
    };
}
