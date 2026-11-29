/**
 * Насекомые на ночёвках роудбука (Bug Season): строка карточки страны, баннер, пункт «Внимания»
 * и значок у ночёвки на ленте. Согласовано с владельцем 29.11.2026 (артефакт «Насекомые в роудбуке»).
 *
 * Оцениваются только ночёвки и финиш: кусают на стоянке, а не в машине. Уровень берётся на даты
 * ночёвки (все месяцы, которые она захватывает). Три степени:
 *  - bad   — хоть одна группа «невыносимо» (3);
 *  - warn  — «много» (2), и у этой группы сезон подтверждён наблюдениями (studied / signal);
 *  - quiet — «много» только по погодной модели: строка в карточке без тревоги.
 * Летом «много» по модели стоит почти на каждой ночёвке — без этого разделения предупреждение
 * висело бы на всём маршруте, и место вроде Волгограда в июле среди них терялось бы.
 *
 * Данные — /api/roadbook/bites (RoadbookBitesController): на точку 12 месяцев уровней, поэтому
 * смена даты выезда нового запроса не требует. Нет данных (MCP plan_road_trip, сбой) — строки нет.
 */
const CONFIRMED = new Set(['studied', 'signal']);
const RANK = { bad: 3, warn: 2, quiet: 1 };

/** Ключ точки — как её округляет сервер (2 знака), чтобы ответ находился по той же строке. */
export const bitesKey = (lat, lng) => `${Number(lat).toFixed(2)},${Number(lng).toFixed(2)}`;

/** Координата на километре маршрута по упрощённой линии (route.preview — [lng, lat]). */
function pointAtKm(line, totalKm, km) {
    if (!line?.length) {
        return null;
    }
    const cum = [0];
    for (let i = 1; i < line.length; i++) {
        const kx = Math.cos(((line[i][1] + line[i - 1][1]) / 2) * Math.PI / 180);
        cum.push(cum[i - 1] + Math.hypot((line[i][0] - line[i - 1][0]) * kx, line[i][1] - line[i - 1][1]));
    }
    const target = cum[cum.length - 1] * Math.max(0, Math.min(1, km / (totalKm || 1)));
    const i = Math.max(1, cum.findIndex(c => c >= target));
    const t = (target - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1);

    return { lat: line[i - 1][1] + t * (line[i][1] - line[i - 1][1]), lng: line[i - 1][0] + t * (line[i][0] - line[i - 1][0]) };
}

/**
 * Ночёвки поездки с датами: туда (включая лишние сутки остановки) и обратно (round).
 *
 * @param {Array} days       ходовые дни плана (date, stayTo, point, cc, city, last, to)
 * @param {Array} backNights [{ day, date }] — ночёвки обратной дороги: у какого дня «туда» и когда
 */
export function bitesStops(days, backNights, route, total) {
    const where = (x) => {
        if (x.last && route.waypoints?.length) {
            const w = route.waypoints[route.waypoints.length - 1];

            return { lat: w[1], lng: w[0] };
        }
        if (Number.isFinite(x.point?.lat) && Number.isFinite(x.point?.lng)) {
            return { lat: x.point.lat, lng: x.point.lng };
        }

        return pointAtKm(route.preview, total, x.to);
    };
    const out = [];
    days.forEach((x) => {
        const p = where(x);
        if (p) {
            out.push({ id: `t${x.d}`, day: x.d, back: false, name: x.stayCity || x.city, cc: x.cc, ...p, key: bitesKey(p.lat, p.lng), from: x.date, to: x.stayTo || x.date });
        }
    });
    backNights.forEach(({ day, date, d }) => {
        const p = where({ ...day, last: false });
        if (p) {
            out.push({ id: `b${d}`, day: d, back: true, name: day.city, cc: day.cc, ...p, key: bitesKey(p.lat, p.lng), from: date, to: date });
        }
    });

    return out;
}

/** Месяцы ночёвки: от первой до последней даты включительно (ночёвка на стыке месяцев — оба). */
function monthsOf(from, to) {
    const out = new Set();
    for (let d = new Date(from); d <= to; d.setDate(d.getDate() + 1)) {
        out.add(d.getMonth());
    }

    return [...out];
}

/** Непрерывные отрезки месяцев (через Новый год) → «сентябрь — март». */
function monthRanges(flags, names) {
    if (flags.every(Boolean)) {
        return [`${names[0]} — ${names[11]}`];
    }
    const start = flags.findIndex((f, i) => !f && flags[(i + 1) % 12]);
    const out = [];
    let run = null;
    for (let k = 1; k <= 12; k++) {
        const m = (start + k) % 12;
        if (flags[m]) {
            run = run ? [run[0], m] : [m, m];
        } else if (run) {
            out.push(run);
            run = null;
        }
    }
    if (run) {
        out.push(run);
    }

    return out.map(([a, b]) => (a === b ? names[a] : `${names[a]} — ${names[b]}`));
}

/**
 * Оценка ночёвок по ответу сервера. Ночёвки, где насекомых меньше «много», в список не попадают.
 *
 * @returns {{ status: 'absent'|'pending'|'failed'|'ready', stops: Array }}
 */
export function bitesEval(stops, data, fmt) {
    // Данных нет совсем (MCP plan_road_trip не грузит их) — строки нет; страница ставит pending до ответа.
    if (data === undefined || data === null) {
        return { status: 'absent', stops };
    }
    if (data.pending || data.failed) {
        return { status: data.failed ? 'failed' : 'pending', stops };
    }
    const locale = fmt.locale || 'en';
    const lower = s => (locale === 'de' ? s : s.toLocaleLowerCase(locale));
    const dayMonth = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' });
    const monthNames = Array.from({ length: 12 }, (_, m) => new Intl.DateTimeFormat(locale, { month: 'long' }).format(new Date(2024, m, 15)));
    // Несколько ночей подряд — «21–23 июля» (formatRange сам склеивает общий месяц).
    const dateText = (a, b) => (a.getTime() === b.getTime() ? dayMonth.format(a) : dayMonth.formatRange(a, b));

    const out = stops.map((s) => {
        const place = data.points?.[s.key];
        // undefined — точку ещё грузят (ночёвки сменились), null — города рядом нет.
        if (!place) {
            return { ...s, known: false, missing: place === undefined, sev: null };
        }
        const months = monthsOf(s.from, s.to);
        const groups = place.groups.map((g) => {
            const known = months.map(m => g.levels[m]).filter(v => v !== null && v !== undefined);

            return { ...g, L: known.length ? Math.max(...known) : null };
        });
        const hits = groups.filter(g => g.L >= 2);
        const sev = hits.some(g => g.L === 3) ? 'bad'
            : hits.some(g => CONFIRMED.has(g.evidence)) ? 'warn'
                : hits.length ? 'quiet' : null;
        const top = hits.length ? Math.max(...hits.map(g => g.L)) : null;
        const lead = hits.filter(g => g.L === top);
        // Весь год у места: худший уровень месяца по всем группам — для полоски в баннере и «спокойнее всего».
        const year = Array.from({ length: 12 }, (_, m) => {
            const known = place.groups.map(g => g.levels[m]).filter(v => v !== null && v !== undefined);

            return known.length ? Math.max(...known) : null;
        });
        const calm = monthRanges(year.map(v => v !== null && v <= 1), monthNames);

        return {
            ...s, known: true, sev, top, city: place.city || s.name, url: place.url || null,
            date: dateText(s.from, s.to), month: s.from.getMonth(), year,
            calm: year.some(v => v !== null && v <= 1) ? calm.join(', ') : '',
            groups: hits.sort((a, b) => b.L - a.L).map(g => ({ name: lower(g.name), L: g.L, ev: g.evidence, active: g.active, advice: g.advice })),
            leadNames: lead.map(g => lower(g.name)).join(', '),
            advice: (lead.find(g => CONFIRMED.has(g.evidence)) || lead[0])?.advice || '',
        };
    });

    return { status: 'ready', stops: out };
}

/** Строка «Насекомые» карточки страны; null — у страны нет ночёвок (строки нет). */
export function bitesRow(ev, cc, start, fmt) {
    const mine = ev ? ev.stops.filter(s => s.cc === cc) : [];
    if (!ev || ev.status === 'absent' || !mine.length) {
        return null;
    }
    if (!start) {
        return { key: 'bites', s: 'none', hint: true, items: [], lines: [fmt.t('bites_pick_dates')] };
    }
    if (ev.status === 'pending' || mine.some(s => s.missing)) {
        return { key: 'bites', s: 'none', pending: true, items: [], lines: [fmt.t('bites_loading')] };
    }
    if (ev.status === 'failed') {
        return { key: 'bites', s: 'none', nodata: true, items: [], lines: [fmt.t('bites_unavailable')] };
    }
    if (!mine.some(s => s.known)) {
        return { key: 'bites', s: 'none', nodata: true, items: [], lines: [fmt.t('bites_nodata')] };
    }
    const items = mine.filter(s => s.sev).sort((a, b) => a.from - b.from).map(s => ({
        id: s.id, sev: s.sev, title: `${s.city} · ${s.date}`, level: fmt.t(`bites_level_${s.top}`), url: s.url,
        groups: s.groups.map(g => `${g.name} (${fmt.t(`bites_ev_${g.ev}`)})`),
    }));
    const worst = items.reduce((w, x) => (RANK[x.sev] > RANK[w] ? x.sev : w), 'quiet');
    const advice = mine.filter(s => s.sev && s.sev !== 'quiet').map(s => s.advice).find(Boolean) || '';

    return {
        key: 'bites',
        // Только «много» по погодной модели — серый, не зелёный: насекомых много, но тревоги нет.
        s: !items.length ? 'ok' : worst === 'bad' ? 'bad' : worst === 'warn' ? 'warn' : 'none',
        items,
        lines: items.length ? [] : [fmt.t('bites_calm')],
        // Уровни — климат места, а не прогноз: строка говорит это прямо (решение владельца 29.11.2026).
        notes: [advice, items.length ? fmt.t('bites_usual_note') : ''].filter(Boolean),
    };
}

/** Самая тревожная ночёвка поездки (bad важнее warn, раньше — важнее позже) или null. */
export function bitesWorst(ev) {
    if (!ev || ev.status !== 'ready') {
        return null;
    }

    return ev.stops.filter(s => s.sev === 'bad' || s.sev === 'warn')
        .sort((a, b) => RANK[b.sev] - RANK[a.sev] || a.from - b.from)[0] || null;
}

/** Баннер под заголовком (vm.alert). */
export function bitesAlert(stop, fmt) {
    return {
        s: stop.sev, key: 'bites', cc: stop.cc, url: stop.url,
        title: fmt.t('bites_alert_title', { city: stop.city, date: stop.date, groups: stop.leadNames, level: fmt.t(`bites_level_${stop.top}`) }),
        text: [stop.advice ? `${stop.advice}.` : '', fmt.t('bites_alert_text'), stop.calm ? fmt.t('bites_alert_calm', { months: stop.calm }) : ''].filter(Boolean).join(' '),
        year: stop.year, month: stop.month,
    };
}

/** Пункты «Внимания»: каждая ночёвка с bad / warn. */
export function bitesAttention(ev, fmt) {
    if (!ev || ev.status !== 'ready') {
        return [];
    }

    return ev.stops.filter(s => s.sev === 'bad' || s.sev === 'warn').sort((a, b) => a.from - b.from).map(s => ({
        id: `bites-${s.id}-${s.key}-${s.from.getTime()}`, s: s.sev, tag: 'bites', c: [s.cc], url: s.url || undefined,
        // Совета у группы может не быть — тогда без хвоста «. » после уровня.
        t: fmt.t('bites_check', { city: s.city, date: s.date, groups: s.leadNames, level: fmt.t(`bites_level_${s.top}`), advice: s.advice }).replace(/[.\s]+$/, ''),
    }));
}

/** Значок у ночёвки на ленте: id ночёвки → { s, text } (только bad / warn). */
export function bitesMarks(ev, fmt) {
    const out = {};
    if (!ev || ev.status !== 'ready') {
        return out;
    }
    ev.stops.filter(s => s.sev === 'bad' || s.sev === 'warn').forEach((s) => {
        out[s.id] = { s: s.sev, text: fmt.t('bites_ribbon', { groups: s.leadNames, level: fmt.t(`bites_level_${s.top}`) }) };
    });

    return out;
}
