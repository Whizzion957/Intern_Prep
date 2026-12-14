const router = require('express').Router();
const { isObjectIdOrHexString } = require('mongoose');
const { Company, UG_BRANCHES, PG_BRANCHES, PHD_BRANCHES } = require('../models/Company');
const Question = require('../models/Question');
const Resource = require('../models/Resource');
const Tip = require('../models/CompanyTip');
const { Solution } = require('../models/Assessment');
const { categoryFor, companyCategories } = require('../services/catalogue');
const { logActivity } = require('../services/activityLogger');

const sources = {
    company: [Company, 'name category roles.roleName roles._id roles.totalStipend placementRoles.roleName placementRoles._id placementRoles.season placementRoles.totalCTC placementRoles.mtechPay.totalCTC',
        'description roles placementRoles placementNotes logo'],
    question: [Question, 'company questionNumber track year month type otherType placement.season placement.roles placement.rounds.type placement.rounds.roleKeys placement.rounds.assessmentId assessment.items._id assessment.items.roleKeys assessment.legacyRoleKeys assessment.year placement.rounds.year',
        'question suggestions placement.rounds assessment.items.body assessment.items.month assessment.items.year assessment.items.duration assessment.duration', 'submittedBy assessment.items.author'],
    solution: [Solution, 'assessment item', 'body', 'author'],
    tip: [Tip, 'company parentTip', 'content', 'author'],
    resource: [Resource, 'title category', 'content', 'submittedBy'],
};

router.use((req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
});

async function fetchRows(kind, ids, credits) {
    const [Model, summary, detail, owners] = sources[kind];
    const filter = ids ? { _id: { $in: ids } } : {};
    if (kind === 'question') filter['assessment.empty'] = { $ne: true };
    const fields = new Set(('createdAt updatedAt ' + summary).split(' '));
    if (ids) {
        // Replace nested projections when reading an entire embedded array.
        for (const field of detail.split(' ')) {
            for (const key of fields) if (key.startsWith(field + '.')) fields.delete(key);
            fields.add(field);
        }
    }
    if (kind === 'company' && !ids) {
        fields.add('description');
        fields.add('placementNotes');
    }
    const query = Model.find(filter);
    if (owners && (credits || !ids)) {
        for (const path of owners.split(' ')) {
            fields.add(path);
            query.populate(path, credits ? 'fullName enrollmentNumber -_id' : 'fullName -_id');
        }
    }
    const rows = await query.select([...fields].join(' ')).sort({ createdAt: 1, _id: 1 }).lean();
    for (const row of rows) {
        if (kind === 'company') {
            row.category ||= categoryFor(row.name);
            if (!ids) {
                row.hasDescription = Boolean(row.description?.trim());
                row.hasNotes = Object.values(row.placementNotes || {}).some(Boolean);
                delete row.description;
                delete row.placementNotes;
            }
        }
    }
    return rows;
}

router.get('/catalogue', async (req, res) => {
    const groups = await Promise.all(Object.keys(sources).map(async kind => [kind, await fetchRows(kind)]));
    res.json({ ...Object.fromEntries(groups), companyCategories,
        branches: { ug: UG_BRANCHES, pg: PG_BRANCHES, phd: PHD_BRANCHES } });
});

router.post('/content', async (req, res) => {
    const { records, credits } = req.body;
    if (!Array.isArray(records) || !records.length || records.length > 24 || typeof credits !== 'boolean' ||
        records.some(r => !r || !Object.hasOwn(sources, r.kind) || typeof r.kind !== 'string' || !isObjectIdOrHexString(r.id))) {
        return res.status(400).json({ message: 'Invalid export selection.' });
    }
    const groups = await Promise.all(Object.keys(sources).map(async kind => {
        const ids = records.filter(record => record.kind === kind).map(record => record.id);
        return [kind, ids.length ? await fetchRows(kind, ids, credits) : []];
    }));
    const result = Object.fromEntries(groups);
    for (const record of records) {
        const row = result[record.kind].find(doc => String(doc._id) === record.id);
        if (!row || row.updatedAt?.toISOString() !== record.version) {
            return res.status(409).json({ message: 'Content changed during selection. Refresh the catalogue and review your selection.' });
        }
    }
    const encoded = Buffer.from(JSON.stringify(result));
    if (encoded.length > 4_000_000 && records.length > 1) return res.sendStatus(413);
    let chunk;
    if (encoded.length > 4_000_000 || req.body.offset != null) {
        // One shared OA can exceed the serverless response limit by itself.
        const offset = req.body.offset ?? 0;
        if (!Number.isSafeInteger(offset) || offset < 0 || offset >= encoded.length) return res.sendStatus(400);
        const digest = require('node:crypto').createHash('sha256').update(encoded).digest('hex');
        if (offset && req.body.digest !== digest) return res.status(409).json({ message: 'Content changed. Retry the export.' });
        const bytes = encoded.subarray(offset, offset + 2_500_000);
        const next = offset + bytes.length;
        chunk = { part: bytes.toString('base64'), digest };
        if (next < encoded.length) return res.json({ ...chunk, next });
    }
    await logActivity({ user: req.user, req, action: 'PDF_EXPORT', targetType: 'system',
        description: 'Requested handbook content', metadata: { credits, counts: Object.fromEntries(groups.map(([k, rows]) => [k, rows.length])) } });
    if (chunk) return res.json(chunk);
    res.type('application/json').send(encoded);
});

// Only proxy stored ImgBB artwork. Never accept a URL from the request.
router.get('/assets/:id', async (req, res) => {
    if (!isObjectIdOrHexString(req.params.id)) return res.sendStatus(400);
    const company = await Company.findById(req.params.id).select('logo').lean();
    if (!company?.logo || !URL.canParse(company.logo)) return res.sendStatus(404);
    const url = new URL(company.logo);
    if (url.origin !== 'https://i.ibb.co' || url.username || url.password) return res.sendStatus(404);
    try {
        const image = await require('axios').get(url.href, {
            responseType: 'arraybuffer', timeout: 8000, maxRedirects: 0, maxContentLength: 4_000_000,
        });
        const type = image.headers['content-type']?.split(';')[0];
        if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(type)) return res.sendStatus(415);
        res.type(type).send(image.data);
    } catch {
        res.sendStatus(502);
    }
});

module.exports = router;
