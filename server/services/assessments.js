const Question = require('../models/Question');
const { createHash } = require('node:crypto');

function contribution(value, author) {
    if (typeof value !== 'string') return null;
    const body = value.trim();
    const plain = body.replace(/<[^>]*>|&nbsp;|\u200b/gi, '').trim();
    if (!plain && !/<img\b[^>]*\bsrc=/i.test(body)) return null;
    return { body, author, digest: createHash('sha256').update(body).digest('hex') };
}

// Old contributions inherited the roles on the original OA round.
function experienceRoles(card, items = card.assessment.items) {
    const fallback = card.assessment.legacyRoleKeys ?? card.placement.rounds[0].roleKeys;
    const used = new Set(items.flatMap(item => item.roleKeys ?? fallback));
    const roles = card.placement.roles.filter(role => used.has(role.key));
    return {
        'placement.roles': roles,
        'placement.rounds.0.roleKeys': roles.map(role => role.key),
        'assessment.legacyRoleKeys': items.some(item => !item.roleKeys) ? fallback.filter(key => used.has(key)) : [],
    };
}

function confirmationKeys(entry, allowed) {
    const keys = entry.roleKeys ?? entry.results?.map(result => result.key) ?? [];
    return [...new Set(keys.filter(key => allowed.includes(key)))];
}

async function validateLinks(fields, company, previous) {
    if (!fields?.placement) return;
    const { season, rounds } = fields.placement;
    const legacyCount = previous?.placement?.rounds.filter(round => round.type === 'oa' && !round.assessmentId).length || 0;
    if (rounds.filter(round => round.type === 'oa' && !round.assessmentId).length > legacyCount) {
        return 'Publish or link a shared OA before posting.';
    }
    const links = rounds.filter(round => round.assessmentId);
    if (!links.length) return;
    if (links.length === rounds.length) return 'Confirm participation on the OA itself or add a personal round.';
    const ids = links.map(round => round.assessmentId);
    if (new Set(ids).size !== ids.length) return 'Link each OA once and select all applicable roles.';
    const sets = await Question.find({
        _id: { $in: ids }, company: company._id, track: 'placement',
        'placement.season': season, assessment: { $exists: true },
    }).select('assessment.year assessment.empty placement.rounds.year').lean();
    if (sets.length !== ids.length) return 'Choose an OA from this company and season.';
    for (const round of links) {
        const card = sets.find(set => String(set._id) === String(round.assessmentId));
        if (card.assessment.empty && !previous?.placement?.rounds.some(r => String(r.assessmentId) === String(round.assessmentId))) {
            return 'This OA has no experiences. Add an experience before linking it.';
        }
        const year = card.assessment.year ?? card.placement?.rounds[0]?.year ?? season;
        if (round.year != null && round.year !== year) return 'Link the OA for the correct assessment year.';
        round.stage = 'Shared OA';
    }
}

function ownedFilter(userId) {
    return { $or: [
        { submittedBy: userId, assessment: { $exists: false } },
        { 'assessment.items.author': userId },
    ] };
}

function ownedSubmissions(questions, userId) {
    return questions.flatMap(question => {
        if (!question.assessment) return [question];
        return question.assessment.items.flatMap(item => String(item.author) === String(userId)
            ? [{ ...question, question: item.body, itemId: item._id,
                assessment: { label: 'Shared OA', year: question.assessment.year }, createdAt: item.createdAt }]
            : []);
    }).sort((a, b) => b.createdAt - a.createdAt);
}

module.exports = { contribution, experienceRoles, confirmationKeys, validateLinks, ownedFilter, ownedSubmissions };
