const { previewText } = require('../services/questionPreview');
const router = require('express').Router();
const { isObjectIdOrHexString } = require('mongoose');
const { protect, admin } = require('../middleware/auth');
const { createRateLimiter } = require('../middleware/rateLimiter');
const Question = require('../models/Question');
const { Company } = require('../models/Company');
const User = require('../models/User');
const { Participation, Solution } = require('../models/Assessment');
const { contribution, experienceRoles, confirmationKeys } = require('../services/assessments');
const { experienceFields, reportMissingRoles } = require('../services/placementExperience');
const { logQuestion } = require('../services/activityLogger');

const identity = 'fullName enrollmentNumber branch displayPicture';
const bad = (res, message) => res.status(400).json({ message });
const missing = res => res.status(404).json({ message: 'Assessment or contribution not found.' });
const staff = user => ['admin', 'superadmin'].includes(user.role);
const scope = { track: 'placement', assessment: { $exists: true } };

const cardYear = set => set.assessment.year ?? set.placement.rounds[0]?.year ?? set.placement.season;
function cardFilter(company, season, year) {
    return { ...scope, company, 'placement.season': season,
        $or: [{ 'assessment.year': year }, { 'assessment.year': { $exists: false },
            $expr: { $eq: [{ $ifNull: [{ $arrayElemAt: ['$placement.rounds.year', 0] }, season] }, year] } }] };
}

router.use(protect);

router.get('/', async (req, res) => {
    const { company, season } = req.query;
    if (!isObjectIdOrHexString(company) || !Number.isInteger(Number(season))) return bad(res, 'Choose a company and season.');
    const year = Number(req.query.year ?? season);
    if (!Number.isInteger(year)) return bad(res, 'Choose an assessment year.');
    const oa = await Question.findOne(cardFilter(company, Number(season), year)).select('_id').lean();
    res.json(oa ? [oa] : []);
});

const emptyCard = { ...scope, 'assessment.items': { $size: 0 } };

router.get('/empty', admin, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const cards = await Question.find(emptyCard)
        .select('company questionNumber placement.season placement.rounds.year assessment.year')
        .populate('company', 'name').sort({ updatedAt: -1 }).lean();
    if (!cards.length) return res.json([]);
    const linked = await Question.find({ 'placement.rounds.assessmentId': { $in: cards.map(card => card._id) } })
        .select('questionNumber placement.rounds.assessmentId').lean();
    res.json(cards.map(card => ({
        id: card._id, company: card.company?.name || 'Unknown company', number: card.questionNumber,
        season: card.placement.season, year: cardYear(card),
        links: linked.filter(post => post.placement.rounds.some(round => card._id.equals(round.assessmentId)))
            .map(post => ({ id: post._id, number: post.questionNumber })),
    })));
});

router.get('/recipients', admin, async (req, res) => {
    const search = String(req.query.search || '').trim();
    if (search.length < 2 || search.length > 80) return bad(res, 'Enter 2 to 80 characters.');
    const pattern = new RegExp(search.replace(/[^a-zA-Z0-9 ]/g, char => '\\' + char), 'i');
    const filter = { $or: ['fullName', 'enrollmentNumber', 'email'].map(field => ({ [field]: pattern })) };
    if (isObjectIdOrHexString(req.query.exclude)) filter._id = { $ne: req.query.exclude };
    res.json(await User.find(filter).select('fullName enrollmentNumber branch').sort({ fullName: 1 }).limit(10).lean());
});

router.post('/', createRateLimiter('questions'), async (req, res) => {
    const { company, season, roles, month, year, duration, body, userId } = req.body;
    if (!isObjectIdOrHexString(company) || !Array.isArray(roles)) return bad(res, 'Choose a company and roles.');
    if (duration != null && (!Number.isInteger(duration) || duration < 1 || duration > 1440)) {
        return bad(res, 'Enter duration in minutes from 1 to 1440.');
    }
    let owner = req.user;
    if (userId) {
        if (req.user.role !== 'superadmin') return res.sendStatus(403);
        if (!isObjectIdOrHexString(userId)) return bad(res, 'Invalid student.');
        owner = await User.findById(userId);
        if (!owner) return bad(res, 'Student not found.');
    }
    const item = contribution(body, owner._id);
    if (!item) return bad(res, 'Describe your OA experience.');
    const employer = await Company.findById(company);
    if (!employer) return bad(res, 'Company not found.');
    const fields = experienceFields({ season, roles, rounds: [{
        type: 'oa', stage: 'Shared OA', month, year, roleKeys: roles.map(r => r?.key), question: item.body,
    }] }, employer);
    if (fields.error) return bad(res, fields.error);
    // The text belongs to the individually attributed item, never a copy in a round.
    delete fields.placement.rounds[0].question;
    const last = await Question.findOne({ company }).sort({ questionNumber: -1 }).select('questionNumber');
    Object.assign(item, { roleKeys: fields.placement.rounds[0].roleKeys, month, year, duration });
    if (Question.db.readyState === 1) await Question.init();
    const filter = cardFilter(company, season, year ?? season);
    const legacy = await Question.exists({ ...filter, 'assessment.year': { $exists: false } });
    if (legacy) return res.status(409).json({ assessmentId: legacy._id, message: 'An OA already exists for this year.' });
    let set;
    try {
        set = await Question.create({
            ...fields, company, track: 'placement', submittedBy: owner._id, questionNumber: (last?.questionNumber || 0) + 1,
            assessment: { label: 'Shared OA', year: year ?? season, duration, items: [item] },
        });
    } catch (error) {
        if (error.code !== 11000) throw error;
        const existing = await Question.findOne(filter).select('_id');
        if (!existing) throw error;
        return res.status(409).json({ assessmentId: existing._id, message: 'An OA already exists. Add your experience to it.' });
    }
    await reportMissingRoles(set, employer, req.user);
    await logQuestion(req.user, 'QUESTION_CREATE', set, req);
    res.status(201).json({ _id: set._id, label: set.assessment.label });
});

router.use('/:id', async (req, res, next) => {
    if (!isObjectIdOrHexString(req.params.id)) return missing(res);
    const set = await Question.findOne({ ...scope, _id: req.params.id })
        .select('updatedAt placement assessment.year assessment.empty assessment.legacyRoleKeys assessment.label assessment.items._id assessment.items.author assessment.items.roleKeys company questionNumber');
    if (!set) return missing(res);
    req.assessment = set;
    next();
});

router.get('/:id', async (req, res) => {
    const { id } = req.params;
    const [set, participants, solutions] = await Promise.all([
        Question.findById(id).select('assessment placement company').populate('assessment.items.author', identity).lean(),
        Participation.find({ assessment: id }).populate('student', identity).sort({ createdAt: 1 }).lean(),
        Solution.find({ assessment: id }).populate('author', identity).sort({ createdAt: 1 }).lean(),
    ]);
    set.assessment.year = cardYear(set);
    const active = experienceRoles(set);
    set.placement.roles = active['placement.roles'];
    const allowed = active['placement.rounds.0.roleKeys'];
    const people = new Map();
    for (const entry of participants) {
        if (!entry.student || !allowed.length) continue;
        const roleKeys = confirmationKeys(entry, allowed);
        if (entry.roleKeys?.length && !roleKeys.length) continue;
        people.set(String(entry.student._id), {
            student: entry.student, _id: entry._id, roleKeys, confirmed: true, contributor: false,
        });
    }
    const first = set.placement.rounds[0];
    for (const item of set.assessment.items) {
        if (!item.roleKeys) {
            item.roleKeys = set.assessment.legacyRoleKeys || first.roleKeys;
            item.month = first.month;
            item.year = first.year;
            item.duration = set.assessment.duration;
        }
        if (!item.author) continue;
        const key = String(item.author._id);
        const person = people.get(key) || { student: item.author, _id: key, confirmed: false, roleKeys: [] };
        people.set(key, {
            ...person, contributor: true,
            contributedKeys: [...new Set([...(person.contributedKeys || []), ...item.roleKeys])],
            roleKeys: [...new Set([...person.roleKeys, ...item.roleKeys])],
        });
    }
    res.json({ ...set, participants: [...people.values()], solutions });
});

router.delete('/:id', admin, async (req, res) => {
    const card = req.assessment;
    if (card.assessment.items.length) {
        return res.status(409).json({ message: 'Only empty shared OAs can be deleted.' });
    }
    if (await Question.exists({ 'placement.rounds.assessmentId': card._id })) {
        return res.status(409).json({ message: 'Unlink this OA from its interviews first. See Empty shared OAs under Placement questions.' });
    }
    if (await Solution.exists({ assessment: card._id })) {
        return res.status(409).json({ message: 'This OA still has solutions or notes.' });
    }
    // Check again atomically in case a student repopulated this card.
    const result = await Question.deleteOne({ ...emptyCard, _id: card._id, updatedAt: card.updatedAt });
    if (!result.deletedCount) return res.status(409).json({ message: 'The OA changed. Refresh and try again.' });
    await Promise.all([
        Participation.deleteMany({ assessment: card._id }),
        User.updateMany({ visitedQuestions: card._id }, { $pull: { visitedQuestions: card._id } }),
        logQuestion(req.user, 'QUESTION_DELETE', card, req, { shared: true, empty: true }),
    ]);
    res.sendStatus(204);
});

router.put('/:id/participation', async (req, res) => {
    const { roleKeys } = req.body;
    const allowed = experienceRoles(req.assessment)['placement.rounds.0.roleKeys'];
    if (!Array.isArray(roleKeys) || !roleKeys.length || roleKeys.length > allowed.length ||
        new Set(roleKeys).size !== roleKeys.length || roleKeys.some(key => !allowed.includes(key))) {
        return bad(res, 'Choose one or more roles from this OA.');
    }
    const filter = { assessment: req.assessment._id, student: req.user._id };
    await Participation.updateOne(filter, { $set: { roleKeys }, $unset: { results: 1 } }, { upsert: true, runValidators: true, strict: false });
    res.sendStatus(204);
});

router.delete('/:id/participation', async (req, res) => {
    await Participation.deleteOne({ assessment: req.params.id, student: req.user._id });
    res.sendStatus(204);
});

router.post('/:id/items', createRateLimiter('questions'), async (req, res) => {
    const set = req.assessment;
    const { userId, month, year, duration, roles } = req.body;
    if ((year != null && year !== cardYear(set)) || (req.body.season != null && req.body.season !== set.placement.season)) {
        return bad(res, 'Choose the matching year and season in Add Question to post to a different OA card.');
    }
    if (userId && req.user.role !== 'superadmin') return res.sendStatus(403);
    if (userId && (!isObjectIdOrHexString(userId) || !await User.exists({ _id: userId }))) return bad(res, 'Invalid student.');
    const item = contribution(req.body.body, userId || req.user._id);
    if (!item) return bad(res, 'Describe your OA experience.');
    if (duration != null && (!Number.isInteger(duration) || duration < 1 || duration > 1440)) {
        return bad(res, 'Enter duration in minutes from 1 to 1440.');
    }
    const { season, roles: previous } = set.placement;
    const filter = { _id: set._id, updatedAt: set.updatedAt, 'assessment.items.digest': { $ne: item.digest } };
    const update = { $push: { 'assessment.items': item } };
    let employer;
    item.roleKeys = previous.map(role => role.key);
    if (!previous.length && roles === undefined) return bad(res, 'Choose a role for your experience.');
    if (roles !== undefined || month != null || year != null) {
        if (!Array.isArray(roles)) return bad(res, 'Choose roles.');
        employer = await Company.findById(set.company);
        if (!employer) return bad(res, 'Company not found.');
        const fields = experienceFields({ season, roles, rounds: [{
            type: 'oa', stage: 'Shared OA', month, year, roleKeys: roles.map(r => r?.key), question: item.body,
        }] }, employer, set);
        if (fields.error) return bad(res, fields.error);
        const extra = [];
        item.roleKeys = [];
        for (const role of fields.placement.roles) {
            const existing = previous.find(r => r.name.toLowerCase() === role.name.toLowerCase());
            if (!existing && previous.some(r => r.key === role.key)) return bad(res, 'Conflicting role key.');
            if (!existing) extra.push(role);
            item.roleKeys.push(existing?.key || role.key);
        }
        if (extra.length) {
            update.$push['placement.roles'] = { $each: extra };
            if (!set.assessment.legacyRoleKeys) update.$set = { 'assessment.legacyRoleKeys': previous.map(r => r.key) };
            set.placement.roles.push(...extra);
        }
    }
    Object.assign(item, { month, year, duration });
    update.$addToSet = { 'placement.rounds.0.roleKeys': { $each: item.roleKeys } };
    filter['assessment.empty'] = set.assessment.empty ? true : { $ne: true };
    if (set.assessment.empty) {
        update.$set = { ...update.$set, 'assessment.empty': false, previewText: previewText(item.body), submittedBy: item.author };
    }
    const result = await Question.updateOne(filter, update, { runValidators: true });
    if (!result.modifiedCount) return res.status(409).json({ message: 'Duplicate experience or roles changed. Check the OA and retry.' });
    if (employer && update.$push['placement.roles']) await reportMissingRoles(set, employer, req.user);
    await logQuestion(req.user, 'QUESTION_CREATE', req.assessment, req, { shared: true });
    res.sendStatus(201);
});

router.param('item', (req, res, next, id) => {
    if (!isObjectIdOrHexString(id)) return missing(res);
    const item = req.assessment.assessment.items.id(id);
    if (!item) return missing(res);
    req.item = item;
    next();
});

router.delete('/:id/items/:item', async (req, res) => {
    const { item, user, assessment: set } = req;
    if (!staff(user) && !item.author.equals(user._id)) return res.sendStatus(403);
    const current = await Question.findById(set._id).select('assessment placement updatedAt').lean();
    const remaining = current.assessment.items.filter(entry => !entry._id.equals(item._id));
    const changes = { ...experienceRoles(current, remaining), 'assessment.empty': !remaining.length };
    const removed = current.placement.roles.map(role => role.key)
        .filter(key => !changes['placement.rounds.0.roleKeys'].includes(key));
    if (current.assessment.items[0]?._id.equals(item._id)) {
        changes.previewText = remaining.length ? previewText(remaining[0].body) : '';
        if (remaining.length) changes.submittedBy = remaining[0].author;
    }
    // Keep the card ID for linked interviews.
    const result = await Question.updateOne({
        _id: set._id, updatedAt: current.updatedAt,
        'assessment.items': { $elemMatch: { _id: item._id, author: item.author } },
    }, { $pull: { 'assessment.items': { _id: item._id } }, $set: changes });
    if (!result.matchedCount) return res.status(409).json({ message: 'The OA changed. Refresh and try again.' });
    if (!remaining.length) {
        await Participation.deleteMany({ assessment: set._id, roleKeys: { $exists: false } });
    }
    if (removed.length) {
        const scope = { assessment: set._id, roleKeys: { $in: removed } };
        await Participation.deleteMany({ ...scope, roleKeys: { $in: removed, $nin: changes['placement.rounds.0.roleKeys'] } });
        await Participation.updateMany(scope, { $pull: { roleKeys: { $in: removed } } });
    }
    await Solution.deleteMany({ assessment: set._id, item: item._id });
    await logQuestion(user, 'QUESTION_DELETE', set, req, { item: item._id });
    res.sendStatus(204);
});

router.patch('/:id/items/:item', async (req, res) => {
    const { item, user } = req;
    if (!staff(user) && !item.author.equals(user._id)) return res.sendStatus(403);
    const value = contribution(req.body.body, item.author);
    if (!value) return bad(res, 'Describe the experience.');
    const result = await Question.updateOne({
        _id: req.params.id,
        'assessment.items': { $elemMatch: { _id: item._id, author: item.author } },
        $nor: [{ 'assessment.items': { $elemMatch: { _id: { $ne: item._id }, digest: value.digest } } }],
    }, { $set: { 'assessment.items.$[edit].body': value.body, 'assessment.items.$[edit].digest': value.digest,
        ...(req.assessment.assessment.items[0]._id.equals(item._id) && { previewText: previewText(value.body) }) } },
    { arrayFilters: [{ 'edit._id': item._id }] });
    if (!result.matchedCount) return res.status(409).json({ message: 'Duplicate experience or ownership changed. Refresh and retry.' });
    res.sendStatus(204);
});

router.put('/:id/items/:item/transfer', admin, async (req, res) => {
    if (!isObjectIdOrHexString(req.body.userId)) return bad(res, 'Select an existing student.');
    const target = await User.findById(req.body.userId);
    if (!target) return bad(res, 'Student not found.');
    const { item, user } = req;
    if (item.author.equals(target._id)) return bad(res, 'This student already owns this experience.');
    const result = await Question.updateOne({
        _id: req.params.id, 'assessment.items': { $elemMatch: { _id: item._id, author: item.author } },
    }, {
        $set: { 'assessment.items.$.author': target._id },
        $push: { ownershipHistory: { itemId: item._id, previousOwner: item.author, transferredTo: target._id, transferredBy: user._id } },
    });
    if (!result.matchedCount) return res.status(409).json({ message: 'Ownership changed. Refresh and retry.' });
    await logQuestion(user, 'QUESTION_TRANSFER', req.assessment, req, { item: item._id, newOwner: target._id });
    res.sendStatus(204);
});

router.post('/:id/items/:item/solutions', createRateLimiter('replies'), async (req, res) => {
    const value = contribution(req.body.body, req.user._id);
    if (!value) return bad(res, 'Enter a solution or note.');
    await Solution.create({ ...value, assessment: req.params.id, item: req.item._id });
    res.sendStatus(201);
});

router.patch('/:id/solutions/:solution', async (req, res) => {
    if (!isObjectIdOrHexString(req.params.solution)) return missing(res);
    const value = contribution(req.body.body, req.user._id);
    if (!value) return bad(res, 'Enter a solution or note.');
    const filter = { assessment: req.params.id, _id: req.params.solution };
    if (!staff(req.user)) filter.author = req.user._id;
    const result = await Solution.updateOne(filter, { $set: { body: value.body, digest: value.digest } });
    if (!result.matchedCount) return missing(res);
    res.sendStatus(204);
});

router.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.code === 11000) return res.status(409).json({ message: 'That contribution already exists. Check the current OA.' });
    console.error('Assessment request failed:', error.name);
    res.status(500).json({ message: 'Unable to save or load this assessment. Please try again.' });
});

module.exports = router;
