export const groups = { ug: 'UG', pg: 'PG', phd: 'PhD' };
export const btech = /^(B\.Tech\.|Integrated M\.Tech\.)/;
export const mtech = /^M\.\s*Tech\b/;

export const programmes = {
    ug: {
        BTech: btech,
        'BS-MS': /^BS-MS/,
        'B.Arch': /^B\.Arch\./,
        'B.Des': /^B\.Des\./,
    },
    pg: {
        MTech: mtech,
        'M.Sc': /^M\.Sc\./,
        'M.Arch': /^M\.Arch\./,
        'M.Des': /^M\.Des\./,
        MBA: /^MBA$/,
        MCA: /^MCA$/,
    },
};

export function programmeLabel(label) {
    return ['BTech', 'MTech', 'BS-MS', 'M.Sc'].includes(label) ? label + ' All' : label;
}

export function canSplitPay({ ug = [], pg = [] }) {
    return ug.some(name => btech.test(name)) && pg.some(name => mtech.test(name));
}

export function basePackageLabel({ ug = [], pg = [], phd = [] }) {
    const others = ug.some(name => !btech.test(name)) || pg.some(name => !mtech.test(name)) || phd.length;
    return others ? 'BTech and other eligible programmes except MTech' : 'BTech';
}
export const timings = {
    annual: 'Annual', first: 'Year one only', later: 'After year one',
    split: 'Multiple years', unknown: 'Timing unknown', vesting: 'Vesting',
};
export const terms = {
    winterInternship: 'Mandatory winter internship', ppoTerms: 'PPO conditions', bondTerms: 'Service bond',
};
export const seasonLabel = year => year + '–' + String(Number(year) + 1).slice(-2);
export const present = value => value != null && value !== '';
export function validHiresUrl(value) {
    try {
        const url = new URL(value);
        return url.protocol === 'https:' && !url.username && !url.password;
    } catch {
        return false;
    }
}
export const money = (value, currency = 'INR') => new Intl.NumberFormat(
    currency === 'USD' ? 'en-US' : 'en-IN', { style: 'currency', currency, minimumFractionDigits: 0, maximumFractionDigits: 2 }
).format(value);

export function compact(value) {
    if (!present(value)) return '—';
    if (value >= 1e7) return money(value / 1e7) + ' Cr';
    if (value >= 1e5) return money(value / 1e5) + ' L';
    return money(value);
}

export function summarizeBranches(selected = [], options = [], group) {
    const names = [...new Set(selected)];
    const choices = new Set(options);
    if (choices.size && names.length && names.every(name => choices.has(name))) {
        const excluded = [...choices].filter(name => !names.includes(name));
        if (!excluded.length) return { prefix: 'All', names: [] };
        if (excluded.length <= 2) return { prefix: 'All except', names: excluded };
    }
    const remaining = new Set(names);
    const grouped = [];
    for (const [label, pattern] of Object.entries(programmes[group] || {})) {
        const members = [...choices].filter(name => pattern.test(name));
        if (!members.length) continue;
        const missing = members.filter(name => !remaining.has(name));
        if (!missing.length) {
            grouped.push(programmeLabel(label));
        } else if (missing.length <= 2 && members.length - missing.length > missing.length + 1) {
            grouped.push(programmeLabel(label) + ' except ' + missing.join(', '));
        } else {
            continue;
        }
        members.forEach(name => remaining.delete(name));
    }
    return { prefix: '', names: [...grouped, ...remaining] };
}

export const usesVesting = kind => kind === 'stock' || kind === 'esop';

// Keep entered percentages in the editor while the checkbox is toggled.
// Both the preview and saved role use null for each undisclosed year.
export function normalizeVesting({ vestingUnknown, ...item }) {
    if (!usesVesting(item.kind)) return { ...item, vesting: undefined };
    const unknown = item.kind === 'stock' && vestingUnknown;
    const vesting = (item.vesting || []).map(v => unknown || !present(v) ? null : Number(v));
    return { ...item, vesting };
}

export function vestingSummary(schedule = []) {
    if (!schedule.length) return 'Vesting schedule unknown';
    if (!schedule.some(present)) {
        return schedule.length + (schedule.length === 1 ? ' year' : ' years') + ' · Vesting percentages unknown';
    }
    return schedule.map((v, i) => 'Y' + (i + 1) + ': ' + (present(v) ? v + '%' : 'Unknown')).join(' · ');
}

export function grantValue(item) {
    if (present(item.amount)) return Number(item.amount);
    if (item.kind !== 'esop' || ![item.optionCount, item.exercisePrice, item.sharePrice].every(present)) return null;
    return item.optionCount * Math.max(0, item.sharePrice - item.exercisePrice);
}

function firstYear(item, rate) {
    if (item.timing === 'later') return 0;
    if (item.timing === 'unknown') return null;
    let value = grantValue(item);
    if (usesVesting(item.kind)) {
        if (!present(item.vesting?.[0])) return null;
        if (Number(item.vesting[0]) === 0) return 0;
        if (value == null) return null;
        value *= item.vesting[0] / 100;
    } else if (item.timing === 'split') {
        if (!present(item.firstYear)) return null;
        value = Number(item.firstYear);
    }
    if (value == null) return null;
    if (item.currency === 'USD' && value) {
        if (!(rate > 0)) return null;
        value *= rate;
    }
    return Math.round(value * 100) / 100;
}

export function estimate(role) {
    const rows = (role.components || []).map(item => {
        const row = normalizeVesting(item);
        return { ...row, inr: firstYear(row, role.usdRate) };
    });
    const sum = items => {
        if (!present(role.basePay) || items.some(item => item.inr == null)) return null;
        return items.reduce((total, item) => total + item.inr, Number(role.basePay));
    };
    return { rows, cash: sum(rows.filter(item => item.kind === 'cash')), total: sum(rows) };
}

export const validNotice = url => /^https:\/\/channeli\.in\/noticeboard\/notice\/[0-9]+\/?$/.test(url);
