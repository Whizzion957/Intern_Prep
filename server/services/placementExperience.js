const { createHash } = require('node:crypto');
const { Report } = require('../models/Report');

const clean = value => typeof value === 'string' ? value.trim() : '';
const kinds = ['oa', 'interview', 'others'];
const invalid = message => ({ error: message });

function experienceFields(input, company, previous) {
    const { season, roles, rounds } = input || {};
    if (!Number.isInteger(season) || season < 1900 || season > 9998) return invalid('Choose a placement season.');
    if (!Array.isArray(roles) || !roles.length) return invalid('Select at least one role.');
    if (!Array.isArray(rounds) || !rounds.length) return invalid('Add at least one round.');

    const catalogue = new Map(company.placementRoles.filter(role => role.season === season)
        .map(role => [String(role._id), role.roleName]));
    // Only the same employer and season can retain a previously verified snapshot.
    if (previous?.placement?.season === season && String(previous.company) === String(company._id)) {
        for (const role of previous.placement.roles) {
            if (/^[a-f0-9]{24}$/.test(role.key)) catalogue.set(role.key, role.name);
        }
    }

    const selected = [];
    const keys = new Set();
    const names = new Set();
    for (const role of roles) {
        const key = clean(role?.key);
        if (!key || keys.has(key)) return invalid('Remove duplicate roles.');
        let name = catalogue.get(key);
        if (key === 'unknown') {
            if (roles.length !== 1) return invalid('Choose either named roles or Role unknown.');
            name = 'Role unknown';
        } else if (/^custom:[a-z0-9-]{1,50}$/i.test(key)) {
            name = clean(role.name);
            if (name.length > 160) return invalid('Role names must be at most 160 characters.');
            if ([...catalogue.values()].some(title => title.trim().toLowerCase() === name.toLowerCase())) {
                return invalid('Select the matching role from the catalogue.');
            }
        }
        if (!name) return invalid('Check your roles for this company and season. The catalogue may have changed.');
        if (names.has(name.toLowerCase())) return invalid('Remove duplicate role names.');
        names.add(name.toLowerCase());
        keys.add(key);
        selected.push({ key, name });
    }

    const sections = [];
    const covered = new Set();
    for (const round of rounds) {
        const stage = clean(round?.stage);
        const question = clean(round?.question);
        const prefix = 'Round ' + (sections.length + 1) + ' — ';
        if (!stage || stage.length > 160 || !kinds.includes(round.type)) return invalid(prefix + 'choose a valid stage and type.');
        const link = round.assessmentId;
        if (link != null && (round.type !== 'oa' || typeof link !== 'string' || !/^[a-f0-9]{24}$/.test(link) || question)) {
            return invalid(prefix + 'choose a shared OA or enter your own text.');
        }
        if (!link && !question.replace(/<[^>]*>|&nbsp;|\u200b/gi, '').trim() && !/<img\b[^>]*\bsrc=/i.test(question)) {
            return invalid(prefix + 'enter the question or experience.');
        }
        const { month, year, roleKeys } = round;
        if ((month != null || year != null) && !(Number.isInteger(month) && month >= 1 && month <= 12 &&
            Number.isInteger(year) && year >= 1900 && year <= 9999)) return invalid(prefix + 'choose both month and year.');
        if (!Array.isArray(roleKeys) || !roleKeys.length || !roleKeys.every(key => keys.has(key))) {
            return invalid(prefix + 'select the applicable roles.');
        }
        roleKeys.forEach(key => covered.add(key));
        sections.push({ type: round.type, stage, ...(link ? { assessmentId: link } : { question }), roleKeys: [...new Set(roleKeys)], month, year });
    }
    if (covered.size !== selected.length) return invalid('Assign each selected role to at least one round.');
    return {
        placement: { season, roles: selected, rounds: sections },
        // Keep the legacy sort and single-type fields useful without inventing a date.
        year: season, month: undefined, question: undefined,
        type: sections[0].type, otherType: sections[0].type === 'others' ? sections[0].stage : null,
    };
}

async function reportMissingRoles(question, company, user) {
    if (!question.placement) return;
    const { season, roles } = question.placement;
    const missing = roles.filter(role => role.key === 'unknown' || role.key.startsWith('custom:'));
    if (!missing.length) return;
    const names = missing.map(role => role.name).sort();
    const requestId = 'experience:' + createHash('sha256')
        .update(JSON.stringify([question.id, String(company._id), season, names])).digest('hex');
    try {
        await Report.updateOne({ reporter: user._id, requestId }, { $setOnInsert: {
            type: 'Missing information', title: ('Check placement roles for ' + company.name).slice(0, 120),
            path: '/companies/' + company._id, track: 'placement', company: company.name, season,
            description: ('Question #' + question.questionNumber + ' includes unlisted or unknown roles. Please check the catalogue.\n' +
                names.join('\n') + '\n/questions/' + question.id + '?track=placement').slice(0, 3000),
        } }, { upsert: true, runValidators: true });
    } catch (error) {
        // The experience is already saved. Never ask the student to submit it twice.
        console.error('Catalogue review failed for question', question.id, error.name);
    }
}

module.exports = { experienceFields, reportMissingRoles, kinds };
