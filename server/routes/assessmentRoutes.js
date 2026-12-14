const { previewText } = require('../services/questionPreview');
const router = require('express').Router();
const { isObjectIdOrHexString } = require('mongoose');
const { protect, admin } = require('../middleware/auth');
const { createRateLimiter } = require('../middleware/rateLimiter');
const Question = require('../models/Question');
const { Company } = require('../models/Company');
const User = require('../models/User');
const { Participation, Solution } = require('../models/Assessment');
const { contribution, validateResults } = require('../services/assessments');
const { experienceFields, reportMissingRoles } = require('../services/placementExperience');
const { logQuestion } = require('../services/activityLogger');

const identity = 'fullName enrollmentNumber branch displayPicture';
const bad = (res, message) => res.status(400).json({ message });
const missing = res => res.status(404).json({ message: 'Assessment or contribution not found.' });
const staff = user => ['admin', 'superadmin'].includes(user.role);
const scope = { track: 'placement', assessment: { $exists: true } };

router.use(protect);

router.get('/', async (req, res) => {
    const { company, season } = req.query;
    if (!isObjectIdOrHexString(company) || !Number.isInteger(Number(season))) return bad(res, 'Choose a company and season.');
    const sets = await Question.find({ ...scope, company, year: Number(season) })
        .select('assessment.label assessment.duration assessment.items._id placement.roles placement.rounds.month placement.rounds.year')
        .sort({ createdAt: 1 }).lean();
    const counts = await Participation.aggregate([
        { $match: { assessment: { $in: sets.map(set => set._id) } } },
        { $group: { _id: '$assessment', count: { $sum: 1 } } },
    ]);
    res.json(sets.map(({ _id, assessment, placement }) => ({
        _id, label: assessment.label, duration: assessment.duration, roles: placement.roles,
        month: placement.rounds[0]?.month, year: placement.rounds[0]?.year,
        questions: assessment.items.length, confirmations: counts.find(c => c._id.equals(_id))?.count || 0,
    })));
});

router.post('/', createRateLimiter('questions'), async (req, res) => {
    const { company, season, roles, month, year, label, duration, body, userId } = req.body;
    if (!isObjectIdOrHexString(company) || !Array.isArray(roles) || typeof label !== 'string' ||
        !label.trim() || label.trim().length > 80) return bad(res, 'Enter a set name, company and roles.');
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
    if (!item) return bad(res, 'Enter the first question.');
    const employer = await Company.findById(company);
    if (!employer) return bad(res, 'Company not found.');
    const fields = experienceFields({ season, roles, rounds: [{
        type: 'oa', stage: label, month, year, roleKeys: roles.map(r => r?.key), question: item.body,
    }] }, employer);
    if (fields.error) return bad(res, fields.error);
    // The text belongs to the individually attributed item, never a copy in a round.
    delete fields.placement.rounds[0].question;
    const last = await Question.findOne({ company }).sort({ questionNumber: -1 }).select('questionNumber');
    const set = await Question.create({
        ...fields, company, track: 'placement', submittedBy: owner._id, questionNumber: (last?.questionNumber || 0) + 1,
        assessment: { label: label.trim(), slug: label.trim().replace(/\s+/g, ' ').toLowerCase(), duration, items: [item] },
    });
    await reportMissingRoles(set, employer, req.user);
    await logQuestion(req.user, 'QUESTION_CREATE', set, req);
    res.status(201).json({ _id: set._id, label: set.assessment.label });
});

router.use('/:id', async (req, res, next) => {
    if (!isObjectIdOrHexString(req.params.id)) return missing(res);
    const set = await Question.findOne({ ...scope, _id: req.params.id })
        .select('placement.roles assessment.label assessment.items._id assessment.items.author company questionNumber');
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
    res.json({ ...set, participants, solutions });
});

router.put('/:id/participation', async (req, res) => {
    const results = validateResults(req.body.results ?? [], req.assessment.placement.roles);
    if (!results) return bad(res, 'Check the results for the selected roles.');
    const filter = { assessment: req.params.id, student: req.user._id };
    await Participation.updateOne(filter, { $set: { results } }, { upsert: true, runValidators: true });
    res.sendStatus(204);
});

router.delete('/:id/participation', async (req, res) => {
    await Participation.deleteOne({ assessment: req.params.id, student: req.user._id });
    res.sendStatus(204);
});

router.post('/:id/items', createRateLimiter('questions'), async (req, res) => {
    const item = contribution(req.body.body, req.user._id);
    if (!item) return bad(res, 'Enter the question.');
    const result = await Question.updateOne({ _id: req.params.id, 'assessment.items.digest': { $ne: item.digest } },
        { $push: { 'assessment.items': item } }, { runValidators: true });
    if (!result.modifiedCount) return res.status(409).json({ message: 'This question is already in the set.' });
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

router.patch('/:id/items/:item', async (req, res) => {
    const { item, user } = req;
    if (!staff(user) && !item.author.equals(user._id)) return res.sendStatus(403);
    const value = contribution(req.body.body, item.author);
    if (!value) return bad(res, 'Enter the question.');
    const result = await Question.updateOne({
        _id: req.params.id,
        'assessment.items': { $elemMatch: { _id: item._id, author: item.author } },
        $nor: [{ 'assessment.items': { $elemMatch: { _id: { $ne: item._id }, digest: value.digest } } }],
    }, { $set: { 'assessment.items.$[edit].body': value.body, 'assessment.items.$[edit].digest': value.digest,
        ...(req.assessment.assessment.items[0]._id.equals(item._id) && { previewText: previewText(value.body) }) } },
    { arrayFilters: [{ 'edit._id': item._id }] });
    if (!result.matchedCount) return res.status(409).json({ message: 'Duplicate question or ownership changed. Refresh and retry.' });
    res.sendStatus(204);
});

router.put('/:id/items/:item/transfer', admin, async (req, res) => {
    const identifier = String(req.body.identifier || '').trim();
    if (!identifier) return bad(res, 'Enter an enrollment number or email.');
    const target = await User.findOne({ $or: [{ enrollmentNumber: identifier }, { email: identifier.toLowerCase() }] });
    if (!target) return bad(res, 'Student not found.');
    const { item, user } = req;
    if (item.author.equals(target._id)) return bad(res, 'This student already owns the question.');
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
    if (error.code === 11000) return res.status(409).json({ message: 'That set name or contribution already exists. Check the current OA.' });
    console.error('Assessment request failed:', error.name);
    res.status(500).json({ message: 'Unable to save or load this assessment. Please try again.' });
});

module.exports = router;
