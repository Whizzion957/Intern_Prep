import { seasonLabel } from '../utils/placements';

export const content = {
    company: 'Company profiles', role: 'Roles & eligibility', pay: 'Compensation',
    question: 'Interviews & other questions', oa: 'Online assessments',
    solution: 'Solutions & notes', tip: 'Company tips', resource: 'Resources',
};
export const appearance = {
    credits: 'Names & enrollment numbers', cover: 'Cover page', contents: 'Table of contents',
    logos: 'Company logos', images: 'Embedded images',
};
export const presets = ['Complete handbook', 'Placements', 'Internships', 'Questions & solutions'];
export function defaults(preset = presets[0]) {
    const questions = preset === presets[3];
    const settings = Object.fromEntries(Object.keys({ ...content, ...appearance }).map(key =>
        [key, !questions || !content[key] || ['question', 'oa', 'solution'].includes(key)]));
    return { ...settings, preset, title: preset === presets[0] ? 'Career Preparation Handbook' : preset,
        internship: preset !== presets[1], placement: preset !== presets[2], seasons: [], years: [] };
}

const byAuthor = person => person?.fullName ? ' · ' + person.fullName : '';
const trackLabel = (track, year) => track === 'placement'
    ? 'Placements · ' + seasonLabel(year) : 'Internships' + (year ? ' · ' + year : '');

export function catalogue(data) {
    const entries = [];
    const companies = new Map(data.company.map(company => [company._id, company]));
    function add(kind, doc, fields) {
        const company = companies.get(kind === 'company' ? doc._id : doc.company);
        const row = {
            kind, id: doc._id, version: doc.updatedAt, key: kind + doc._id, type: kind,
            group: company?.name || 'Other experiences', category: company?.category || 'Uncategorized',
            section: 'Company', company: company?._id, roles: [], ...fields,
        };
        entries.push(row);
        return row;
    }
    for (const company of data.company) {
        if (company.hasDescription || company.hasNotes) {
            add('company', company, { label: 'Profile & recruitment notes', notesOnly: !company.hasDescription });
        }
        for (const track of ['placement', 'internship']) {
            for (const role of company[track === 'placement' ? 'placementRoles' : 'roles'] || []) {
                add('company', company, { type: 'role', track, year: role.season, key: 'role' + role._id,
                    section: trackLabel(track, role.season), roles: [role.roleName], label: role.roleName,
                    role: role._id, score: Math.max(role.totalCTC || role.totalStipend || 0, role.mtechPay?.totalCTC || 0) });
            }
        }
    }
    const items = new Map();
    for (const q of data.question) {
        const track = q.track || 'internship';
        const year = q.placement?.season ?? q.year;
        const info = { track, year, section: trackLabel(track, year), number: q.questionNumber };
        const roles = q.placement?.roles || [];
        if (q.assessment) {
            for (const [index, item] of q.assessment.items.entries()) {
                const keys = item.roleKeys ?? q.assessment.legacyRoleKeys ?? roles.map(r => r.key);
                const names = roles.filter(role => keys.includes(role.key)).map(role => role.name);
                const row = add('question', q, { ...info, type: 'oa', key: 'item' + item._id, item: item._id,
                    roles: names, oaYear: q.assessment.year ?? q.placement.rounds[0]?.year ?? year,
                    label: 'OA #' + q.questionNumber + ' · Experience ' + (index + 1) + byAuthor(item.author) });
                items.set(item._id, row);
            }
        } else {
            const type = q.type === 'oa' && !q.placement ? 'oa' : 'question';
            add('question', q, { ...info, roles: roles.map(r => r.name), type,
                label: (q.placement ? 'Placement experience' : q.otherType || (type === 'oa' ? 'OA' : 'Interview')) +
                    ' #' + q.questionNumber + byAuthor(q.submittedBy) });
        }
    }
    for (const doc of data.solution) {
        const parent = items.get(doc.item);
        if (parent) add('solution', doc, { group: parent.group, category: parent.category, company: parent.company,
            track: parent.track, year: parent.year, section: parent.section, roles: parent.roles,
            parent: parent.key, label: 'Solution or note' + byAuthor(doc.author) });
    }
    for (const doc of data.tip) add('tip', doc, { section: 'Tips', parent: doc.parentTip ? 'tip' + doc.parentTip : null,
        label: (doc.parentTip ? 'Reply' : 'Company tip') + byAuthor(doc.author) });
    for (const doc of data.resource) add('resource', doc, { group: 'Resources', category: doc.category,
        section: doc.category, label: doc.title || 'Untitled resource' });
    return entries;
}

export function included(entries, options) {
    return entries.filter(row => {
        if (row.notesOnly && !options.placement) return false;
        if (row.type === 'solution' && !options.oa) return false;
        if (!options[row.type] || (row.track && !options[row.track])) return false;
        const years = row.track === 'placement' ? options.seasons : options.years;
        return !row.year || !years.length || years.includes(row.year);
    });
}

export function chapters(entries, categories) {
    const groups = new Map();
    for (const row of entries) {
        const key = row.company || row.group;
        if (!groups.has(key)) groups.set(key, { name: row.group, category: row.category, id: row.company,
            resource: row.type === 'resource', score: 0, rows: [] });
        const group = groups.get(key);
        group.rows.push(row);
        if (row.track === 'placement' && row.role) {
            group.placementScore = Math.max(group.placementScore || 0, row.score);
        }
        group.score = group.placementScore || Math.max(group.score, row.score || 0);
    }
    const order = ['company', 'role', 'oa', 'question', 'solution', 'tip', 'resource'];
    const track = row => row.track === 'placement' ? 1 : row.track === 'internship' ? 2 : row.type === 'tip' ? 3 : 0;
    for (const group of groups.values()) {
        group.rows.sort((a, b) => track(a) - track(b) || (b.year || 0) - (a.year || 0) ||
            a.section.localeCompare(b.section) || order.indexOf(a.type) - order.indexOf(b.type));
    }
    return [...groups.values()].sort((a, b) => Number(a.resource) - Number(b.resource) ||
        categories.indexOf(a.category) - categories.indexOf(b.category) || b.score - a.score || a.name.localeCompare(b.name));
}
