const { Report, types, statuses, tracks } = require('../models/Report');
const { Company } = require('../models/Company');
const Question = require('../models/Question');
const User = require('../models/User');

const objectId = /^[a-f0-9]{24}$/i;
const pages = /^\/(?:internships|placements|add|my-submissions|companies(?:\/[a-f0-9]{24})?|questions(?:\/[a-f0-9]{24}(?:\/edit)?)?|resources(?:\/[a-f0-9]{24}(?:\/edit)?)?|add-resource|contributions|admin(?:\/logs)?|reports(?:\/inbox)?)?$/;
const text = value => typeof value === 'string' ? value.trim() : '';
const invalid = (res, message) => res.status(400).json({ message });
const missing = res => res.status(404).json({ message: 'Report not found.' });
const isAdmin = user => ['admin', 'superadmin'].includes(user.role);

async function create(req, res) {
    const body = req.body || {};
    const { type, track, roleId, requestId } = body;
    const path = text(body.path).split(/[?#]/)[0];
    const title = text(body.title);
    const description = text(body.description);
    const correction = text(body.correction);
    if (!types.includes(type) || !title || title.length > 120 || !description ||
        description.length > 3000 || correction.length > 3000) {
        return invalid(res, 'Check the issue type, title and description.');
    }
    if (!pages.test(path) || (track != null && !tracks.includes(track)) ||
        typeof requestId !== 'string' || !/^[a-f0-9-]{32,36}$/i.test(requestId) ||
        (roleId != null && (!path.startsWith('/companies/') || !objectId.test(text(roleId))))) {
        return invalid(res, 'Invalid report context. Reopen the form and try again.');
    }
    // The shared Redis limiter fails open during outages. Count saved reports in that case.
    if (!req.rateLimit && !isAdmin(req.user)) {
        const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
        const recent = await Report.countDocuments({ reporter: req.user._id, createdAt: { $gte: since } });
        if (recent >= 10) {
            const existing = await Report.findOne({ reporter: req.user._id, requestId }).select('reference');
            if (existing) return res.json({ reference: existing.reference });
            return res.status(429).json({ message: 'You can submit up to 10 reports per day. Please try again later.' });
        }
    }
    const draft = { reporter: req.user._id, requestId, type, title, description, correction, path, track };
    const [, section, id] = path.split('/');
    if (id && section === 'companies') {
        const company = await Company.findById(id).select('name placementRoles._id placementRoles.roleName placementRoles.season').lean();
        draft.company = company?.name;
        if (roleId) {
            const role = company?.placementRoles?.find(item => String(item._id) === roleId);
            if (!role) return invalid(res, 'This role is no longer listed. Report the company instead.');
            Object.assign(draft, { roleId, roleName: role.roleName, season: role.season, track: 'placement' });
        }
    } else if (id && section === 'questions') {
        const question = await Question.findById(id).select('track company').populate('company', 'name').lean();
        draft.company = question?.company?.name;
        if (tracks.includes(question?.track)) draft.track = question.track;
    }
    if (!draft.season && section === 'companies' &&
        Number.isInteger(body.season) && body.season >= 1900 && body.season <= 9998) draft.season = body.season;
    try {
        const { reference } = await Report.create(draft);
        return res.status(201).json({ reference });
    } catch (error) {
        if (error.code !== 11000) throw error;
        const existing = await Report.findOne({ reporter: req.user._id, requestId }).select('reference');
        if (!existing) throw error;
        return res.json({ reference: existing.reference });
    }
}

async function list(req, res, inbox) {
    const { status, type, track } = req.query;
    const filter = {};
    if (!inbox) filter.reporter = req.user._id;
    if (inbox) {
        for (const [key, value, choices] of [['status', status, statuses], ['type', type, types], ['track', track, tracks]]) {
            if (!value) continue;
            if (!choices.includes(value)) return invalid(res, 'Invalid report filter.');
            filter[key] = value;
        }
        const search = text(req.query.search).slice(0, 120);
        if (search) {
            const pattern = new RegExp(search.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&'), 'i');
            const ids = await User.find({ $or: [{ fullName: pattern }, { enrollmentNumber: pattern }, { email: pattern }] }).distinct('_id');
            filter.$or = [{ title: pattern }, { company: pattern }, { reference: pattern }, { reporter: { $in: ids } }];
        }
    }
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const query = Report.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * 20).limit(20);
    if (inbox) query.populate('reporter', 'fullName enrollmentNumber email').populate('reviewedBy', 'fullName');
    else query.select('-reporter -reviewedBy');
    const [reports, total] = await Promise.all([query.lean(), Report.countDocuments(filter)]);
    res.json({ reports, total, pages: Math.ceil(total / 20) });
}

async function detail(req, res) {
    if (!objectId.test(req.params.id)) return missing(res);
    const filter = { _id: req.params.id };
    if (!isAdmin(req.user)) filter.reporter = req.user._id;
    const query = Report.findOne(filter);
    if (isAdmin(req.user)) query.populate('reporter', 'fullName enrollmentNumber email').populate('reviewedBy', 'fullName');
    else query.select('-reporter -reviewedBy');
    const report = await query.lean();
    if (!report) return missing(res);
    res.json(report);
}

async function update(req, res) {
    const { status, response } = req.body || {};
    if (!objectId.test(req.params.id)) return missing(res);
    if (!statuses.includes(status) || typeof response !== 'string' || response.trim().length > 3000) {
        return invalid(res, 'Check the status and response.');
    }
    if (['Closed', 'Resolved'].includes(status) && !response.trim()) {
        return invalid(res, 'Write a response before resolving or closing a report.');
    }
    const report = await Report.findByIdAndUpdate(req.params.id,
        { $set: { status, response: response.trim(), reviewedBy: req.user._id } },
        { returnDocument: 'after', runValidators: true });
    if (!report) return missing(res);
    res.json({ status: report.status, response: report.response });
}

async function pending(req, res) {
    res.json({ count: await Report.countDocuments({ status: { $in: ['Open', 'In progress'] } }) });
}

module.exports = { create, detail, pending, update,
    mine: (req, res) => list(req, res, false),
    inbox: (req, res) => list(req, res, true) };
