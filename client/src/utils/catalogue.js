import { btech, estimate, mtech, programmes } from './placements.js';

export const programmePatterns = { ...programmes.ug, ...programmes.pg, PhD: /^Ph\.D\./ };
export const placementSorts = {
    totalCTC: 'Official CTC', basePay: 'Annual base pay', estimate: 'Est. first-year total',
    hires: 'Reported hires', name: 'Company A–Z',
};
export const internSorts = { totalStipend: 'Monthly stipend', name: 'Company A–Z' };

function packages(role, programme, branch) {
    const matches = name => branch ? name === branch : programmePatterns[programme].test(name);
    const eligible = Object.values(role.hiringFor || {}).flat();
    const filtered = programme || branch;
    const names = filtered ? eligible.filter(matches) : eligible;
    if (filtered && !names.length) return [];
    if (!role.mtechPay) return [{ pay: role }];
    const options = [];
    const regular = names.filter(name => !mtech.test(name));
    if (regular.length) {
        options.push({ pay: role, label: regular.every(name => btech.test(name)) ? 'BTech' : 'Non-MTech' });
    }
    if (names.some(name => mtech.test(name))) options.push({ pay: role.mtechPay, label: 'MTech' });
    return options;
}

export function catalogueSections(companies, filters) {
    const ranked = rankCompanies(companies, filters);
    if (!filters.placement) return { results: ranked, unlisted: [] };
    // Missing base pay or vesting details don't invalidate a recorded role.
    return {
        results: ranked.filter(item => item.count > 0),
        unlisted: ranked.filter(item => item.count === 0),
    };
}

export function rankCompanies(companies, filters) {
    const { placement, season, sort, programme, branch, category, roleCategory, paid, search = '' } = filters;
    const query = search.trim().toLowerCase();
    const metric = ['name', 'hires'].includes(sort) ? (placement ? 'totalCTC' : 'totalStipend') : sort;
    const results = [];
    for (const company of companies) {
        if (category && category !== company.category) continue;
        if (!company.name.toLowerCase().includes(query)) continue;
        let best, hires = null, count = 0;
        const roles = placement ? company.placementRoles : company.roles;
        for (const role of roles || []) {
            if (placement && role.season !== season) continue;
            if (roleCategory && role.roleCategory !== roleCategory) continue;
            const offers = packages(role, programme, branch);
            if (!offers.length) continue;
            count++;
            // A split salary still represents a single role and hiring cohort.
            if (role.hireCount != null) hires = (hires ?? 0) + role.hireCount;
            for (const { pay, label } of offers) {
                const value = metric === 'estimate' ? estimate(pay).total : pay[metric];
                const amount = value > 0 ? value : null;
                if (!best || amount > best.amount) best = { amount, label, role: role.roleName };
            }
        }
        if (!count && (programme || branch || roleCategory)) continue;
        if (paid && best?.amount == null) continue;
        results.push({ ...company, ...best, count, hires, score: sort === 'hires' ? hires : best?.amount });
    }
    return results.sort((a, b) => (sort === 'name' ? 0 : (b.score ?? -1) - (a.score ?? -1))
        || a.name.localeCompare(b.name));
}
