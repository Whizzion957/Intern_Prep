import { rich } from './rich.js';
import { estimate, grantValue, money, seasonLabel, summarizeBranches, terms, timings,
    usesVesting, vestingSummary, present, basePackageLabel } from '../utils/placements.js';

const navy = '#132f4c';
const orange = '#c84a19';
const muted = '#536b80';
const join = values => values.filter(present).join('  ·  ');
const amount = (value, currency) => present(value) ? money(value, currency) : 'Unavailable';
const heading = text => ({ text, style: 'heading', headlineLevel: 2 });
const label = text => ({ text: text.toUpperCase(), style: 'label', headlineLevel: 2 });
const note = text => ({ text, style: 'note' });
const link = (text, url) => ({ text, link: url, color: '#225496', decoration: 'underline' });
function date(month, year) {
    return month && year ? new Date(year, month - 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) : year;
}

function table(rows, title) {
    const body = rows.filter(([, value]) => present(value)).map(([key, value]) => [
        { text: key, color: muted, bold: true }, typeof value === 'object' ? value : { text: String(value) },
    ]);
    if (!body.length) return [];
    if (title) body.unshift([{ text: title, colSpan: 2, fillColor: '#eaf0f6', color: navy, bold: true }, '']);
    return [{ margin: [0, 3, 0, 10], fontSize: 9.5,
        table: { widths: [146, '*'], headerRows: title ? 1 : 0, keepWithHeaderRows: body.length <= 7 && JSON.stringify(body).length < 1400 ? body.length - (title ? 1 : 0) : 1, body },
        layout: { hLineWidth: () => .55, hLineColor: () => '#d9e1ea', vLineWidth: () => 0,
            paddingTop: () => 5, paddingBottom: () => 5, paddingLeft: () => 7, paddingRight: () => 7 } }];
}

function pay(role, title) {
    const { rows, cash, total } = estimate(role);
    return table([
        ['Official CTC', amount(role.totalCTC)],
        ['Annual base', present(role.basePay) ? amount(role.basePay) : 'Official breakdown unavailable'],
        ...rows.map(item => [item.label, join([
            amount(grantValue(item), item.currency), item.conditional && 'Conditional' || '',
            usesVesting(item.kind) ? vestingSummary(item.vesting) : timings[item.timing],
            item.optionCount ? item.optionCount + ' options' : '',
            present(item.exercisePrice) ? 'Strike ' + amount(item.exercisePrice, item.currency) : '',
            present(item.sharePrice) ? 'Share price ' + amount(item.sharePrice, item.currency) : '',
            present(item.inr) ? 'Year one ' + amount(item.inr) : '', item.notes,
        ])]),
        ['USD exchange rate', role.usdRate ? amount(role.usdRate) + ' / USD' : null],
        ['Est. year-one gross cash', amount(cash)],
        ['Est. incl. stock & benefits', amount(total)],
    ], title);
}

function roleDetails(role, branches, showPay) {
    const eligibility = Object.entries(role.hiringFor || {}).filter(([, selected]) => selected.length).map(([group, selected]) => {
        const { prefix, names } = summarizeBranches(selected, branches[group], group);
        return [group === 'phd' ? 'PhD' : group.toUpperCase(), prefix, names.join(', ')].filter(Boolean).join(' ');
    });
    const cgpa = Object.entries(role.cgpa || {}).filter(([, value]) => present(value)).map(([group, value]) =>
        (group === 'default' ? '' : group.toUpperCase() + ' ') + (value === 'none' ? 'No cutoff' : value));
    const result = [heading(role.roleName), ...table([
        ['Eligible programmes', eligibility.join('\n') || (role.criteria ? null : 'Unavailable')],
        ['CGPA', join(cgpa)], ['Additional criteria', role.eligibilityNotes],
        ['Location', role.locations?.join(', ') || role.location],
        ['Duration', role.duration], ['Recruitment day', role.day], ['Hires', role.hireCount],
        ['Selection process', role.stages?.map(stage => join([stage.name, stage.description])).join('\n')],
        ...Object.entries(terms).map(([field, title]) => [title, role[field]]),
        ['Job flyer', role.noticeUrl && link('Channel-i notice', role.noticeUrl)],
        ['Selection list', role.hiresUrl && link('View hires', role.hiresUrl)],
    ])];
    if (role.criteria) result.push(label('Additional criteria'), ...rich(role.criteria));
    if (!showPay) return result;
    if (role.season) {
        result.push(...pay(role, role.mtechPay ? basePackageLabel(role.hiringFor) : 'Compensation'));
        if (role.mtechPay) result.push(...pay(role.mtechPay, 'MTech compensation'));
    } else {
        result.push(...table([['Monthly stipend', amount(role.totalStipend)],
            ['One-time payments', present(role.totalOneTime) ? amount(role.totalOneTime) : null],
            ...(role.stipendBreakdown || []).map(part => [part.label, join([amount(part.amount), part.type])]),
        ], 'Internship compensation'));
        const perks = rich(role.perks);
        if (perks.length) result.push(label('Perks'), ...perks);
    }
    return result;
}

function chapter(group, options, branches, images) {
    const rows = group.rows;
    const byParent = Object.groupBy(rows.filter(row => row.parent), row => row.parent);
    const oaIds = new Set();
    const blocks = [];
    let previous = '';
    let experienceNumber = 0;
    function experienceTitle(row, title, details) {
        const text = [{ text: join([title + ' ' + (++experienceNumber), details]) }];
        if (present(row.number)) {
            text.push({ text: '    cp.iitr #' + row.number, fontSize: 9, color: muted, bold: false });
        }
        return text;
    }
    function contribution(row) {
        if (options.credits && row.author) blocks.push(note(join([row.author.fullName, row.author.enrollmentNumber])));
        blocks.push(...rich(row.body));
        for (const child of byParent[row.key] || []) {
            const title = label(child.type === 'tip' ? 'Reply' : 'Solution or note');
            if (child.body.some(node => node.tag === 'pre')) title.headlineLevel = 4;
            blocks.push(title);
            contribution(child);
        }
    }
    for (const row of rows) {
        if (row.parent) continue;
        if (row.section !== previous && row.type !== 'company') blocks.push(label(row.section));
        previous = row.section;
        if (row.type === 'company') {
            blocks.push(...rich(row.body), ...table(Object.entries({ recruitment: 'Recruitment', ...terms })
                .map(([key, title]) => [title, row.notes?.[key]])));
        } else if (row.role) blocks.push(...roleDetails(row.details, branches, options.pay));
        else if (row.item) {
            if (!oaIds.has(row.id)) {
                oaIds.add(row.id);
                blocks.push({ ...heading('Shared online assessment · ' + row.oaYear), id: 'oa' + row.id });
            }
            const details = join([row.roles.join(', '), date(row.month, row.oaYear),
                row.duration ? row.duration + ' min' : '']);
            blocks.push({ text: experienceTitle(row, 'Experience', details), bold: true, color: navy, margin: [0, 9, 0, 3], headlineLevel: 3 });
            contribution(row);
        } else if (row.kind === 'question') {
            blocks.push(heading(experienceTitle(row, row.title, date(row.month, row.year))));
            contribution(row);
            for (const round of row.rounds || []) {
                if (round.oa) {
                    if (rows.some(entry => entry.item && entry.id === round.oa)) {
                        blocks.push({ text: 'View shared online assessment', color: '#225496',
                            linkToDestination: 'oa' + round.oa, decoration: 'underline', margin: [0, 4] });
                    }
                    continue;
                }
                blocks.push(label(round.stage), note(join([round.roles.join(', '), date(round.month, round.year)])), ...rich(round.body));
            }
            if (row.suggestions.length) blocks.push(label('Suggestions'), ...rich(row.suggestions));
        } else {
            if (row.kind === 'resource') blocks.push(heading(row.label));
            contribution(row);
        }
    }
    const title = { text: group.name, fontSize: 24, bold: true, color: navy, tocItem: options.contents,
        tocStyle: 'toc', tocNumberStyle: 'toc', tocMargin: [0, 3, 0, 4] };
    const header = group.logo && images[group.logo]
        ? { columns: [{ image: group.logo, width: 42, fit: [42, 40] }, { stack: [title], width: '*' }], columnGap: 14 }
        : title;
    return [label(group.resource ? 'Study material' : group.category), header, rule(482, '#becddd'), ...blocks];
}

function rule(width, color) {
    return { canvas: [{ type: 'line', x1: 0, x2: width, y1: 0, y2: 0, lineColor: color, lineWidth: 1.5 }], margin: [0, 8, 0, 10] };
}

function cover(groups, options) {
    const entries = groups.flatMap(group => group.rows);
    const stats = [[groups.filter(group => group.id).length, 'Companies'],
        [entries.filter(row => row.kind === 'question').length, 'Experiences'],
        [entries.filter(row => row.kind === 'resource').length, 'Resources']].filter(([n]) => n);
    const tracks = [];
    for (const [track, name] of [['placement', 'Placements'], ['internship', 'Internships']]) {
        const rows = entries.filter(row => row.track === track);
        if (!rows.length) continue;
        const years = [...new Set(rows.map(row => row.year).filter(Boolean))].sort((a, b) => b - a);
        const dates = track === 'placement' ? years.map(seasonLabel) : years;
        tracks.push({ name, caption: join([name, dates.join(', ')]) });
    }
    const title = options.title.trim();
    const useCaption = tracks.length === 1 && title.toLowerCase() === tracks[0].name.toLowerCase();
    const coverTitle = useCaption ? tracks[0].caption : title;
    const subtitle = useCaption ? '' : tracks.map(track => track.caption).filter(text => text !== title).join('   /   ');
    return [
        { text: 'cp.iitr', color: navy, fontSize: 18, bold: true, margin: [0, 12, 0, 112] },
        rule(60, orange),
        { text: coverTitle.replace(/\S{18}(?=\S)/g, '$&\u200b'), fontSize: coverTitle.length > 55 ? 29 : 37,
            lineHeight: 1.08, color: navy, bold: true, margin: [0, 12, 0, 14] },
        { text: subtitle, color: orange, fontSize: 14, bold: true },
        { text: 'Indian Institute of Technology Roorkee', color: muted, margin: [0, 14, 0, 64] },
        rule(482, '#d9e1ea'),
        { columns: stats.map(([n, name]) => ({ stack: [{ text: String(n), fontSize: 20, color: navy, bold: true }, note(n === 1 ? (name === 'Companies' ? 'Company' : name.slice(0, -1)) : name)] })) },
        note('Generated on ' + new Date().toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'long' })),
    ];
}

// Inter Latin omits the rupee and many mathematical symbols.
function symbols(node) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(symbols);
    if (typeof node.text === 'string' && /[\u0100-\u1fff\u2070-\u{10ffff}]/u.test(node.text)) {
        node.text = node.text.split(/([\u0100-\u1fff\u2070-\u{10ffff}])/u).map((text, index) => {
            if (index % 2 === 0) return text;
            const math = /[\u2190-\u22ff\u27c0-\u27ff\u2900-\u2aff\u{1d400}-\u{1d7ff}]/u.test(text);
            return { text, font: math ? 'Math' : 'Symbols' };
        });
    }
    for (const field of ['columns', 'stack', 'table', 'body', 'ul', 'ol']) symbols(node[field]);
    if (Array.isArray(node.text)) for (const part of node.text) if (part?.font !== 'Symbols' && part?.font !== 'Math') symbols(part);
}

export function documentFor({ groups, images, options, branches }) {
    const content = options.cover ? cover(groups, options) : [];
    if (options.contents) content.push({ pageBreak: content.length ? 'before' : undefined,
        toc: { title: { text: 'Contents', fontSize: 25, bold: true, color: navy, margin: [0, 0, 0, 20] } } });
    for (const group of groups) {
        const nodes = chapter(group, options, branches, images);
        if (content.length) nodes[0].pageBreak = 'before';
        content.push(...nodes);
    }
    symbols(content);
    return {
        info: { title: options.title, author: 'cp.iitr' }, pageSize: 'A4', pageMargins: [57, 57, 57, 57], images, content,
        defaultStyle: { font: 'Inter', fontSize: 10.5, lineHeight: 1.35, color: '#243950' },
        styles: {
            heading: { fontSize: 14, bold: true, color: navy, margin: [0, 10, 0, 6] },
            label: { fontSize: 9, bold: true, color: orange, characterSpacing: .9, margin: [0, 12, 0, 5] },
            note: { fontSize: 9, color: muted, margin: [0, 3, 0, 8] },
            toc: { fontSize: 11, color: navy },
        },
        header: page => page === 1 && options.cover ? null : { margin: [57, 26, 57, 0], columns: [
            { text: 'cp.iitr', color: navy, bold: true }, { text: 'CAREER PREPARATION', alignment: 'right', fontSize: 8, color: muted },
        ] },
        footer: (page, total) => page === 1 && options.cover ? null : { margin: [57, 15, 57, 0], fontSize: 9,
            color: muted, columns: ['IIT Roorkee', { text: page + '   /   ' + total, alignment: 'right' }] },
        pageBreakBefore(node) {
            if (!node.headlineLevel || node.pageBreak) return false;
            const requiredSpace = node.headlineLevel === 4 ? 155 : 80;
            const start = node.startPosition;
            return (1 - start.verticalRatio) * start.pageInnerHeight < requiredSpace;
        },
    };
}
