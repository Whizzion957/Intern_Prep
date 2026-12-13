const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Types } = require('mongoose');
const { experienceFields, reportMissingRoles } = require('./placementExperience');
const { Report } = require('../models/Report');
const Question = require('../models/Question');

const id = () => new Types.ObjectId().toString();
const [a, b, old] = [id(), id(), id()];
const company = { _id: id(), name: 'Test', placementRoles: [
    { _id: a, season: 2026, roleName: 'Analyst' },
    { _id: b, season: 2026, roleName: 'Software Engineer' },
    { _id: old, season: 2025, roleName: 'Other' },
] };
const oa = { stage: 'Online Assessment', type: 'oa', question: '<pre>int x;</pre>', roleKeys: [a, b] };
const interview = { stage: 'Hiring manager', type: 'interview', question: '<p>Project</p>', roleKeys: [b], year: 2027, month: 1 };
const draft = { season: 2026, roles: [{ key: a, name: 'Forged' }, { key: b }], rounds: [oa, interview] };
const fields = experienceFields(draft, company);
const question = new Question({ ...fields, company: company._id, track: 'placement', questionNumber: 7 });

test('one record stores a shared OA and a role-specific interview in order', async () => {
    await question.validate();
    assert.equal(question.placement.roles[0].name, 'Analyst');
    assert.deepEqual(Array.from(question.placement.rounds[0].roleKeys), [a, b]);
    assert.equal(question.placement.rounds[0].question, oa.question);
    assert.equal(question.placement.rounds[1].month, 1);
    assert.equal(question.month, undefined);
    assert.equal(question.year, 2026);
});

test('rejects cross-company and wrong-season keys, stray round roles and blank content', () => {
    for (const patch of [
        { season: 2025 }, { roles: [] }, { rounds: [] }, { roles: [{ key: old }] },
        { roles: [{ key: a }, { key: a }] }, { rounds: [interview] },
        { rounds: [{ ...oa, roleKeys: [a, b, id()] }] }, { rounds: [{ ...oa, roleKeys: [] }] },
        { rounds: [{ ...oa, stage: ' ' }] }, { rounds: [{ ...oa, type: 'unexpected' }] },
        { rounds: [{ ...oa, month: 3 }] }, { rounds: [{ ...oa, question: '<p>&nbsp;<br></p>' }] },
    ]) assert.ok(experienceFields({ ...draft, ...patch }, company).error);
});

test('only the original employer and season can reuse deleted or renamed role snapshots', () => {
    const changed = { ...company, placementRoles: [{ _id: a, roleName: 'Renamed', season: 2026 }] };
    assert.deepEqual(experienceFields(draft, changed, question).placement.roles, fields.placement.roles);
    assert.ok(experienceFields(draft, { ...changed, _id: id() }, question).error);
    assert.ok(experienceFields({ ...draft, season: 2024 }, changed, question).error);
});

test('unlisted roles produce an idempotent review, verified roles do not', async t => {
    const user = { _id: id() };
    const upserts = [];
    t.mock.method(Report, 'updateOne', async (filter, change, options) => upserts.push({ filter, change, options }));
    await reportMissingRoles(question, company, user);
    assert.equal(upserts.length, 0);
    for (const key of ['custom:42', 'unknown']) {
        const unlisted = experienceFields({ season: 2026, roles: [{ key, name: 'Research' }],
            rounds: [{ ...oa, roleKeys: [key] }] }, company);
        assert.ok(unlisted.placement);
        const post = new Question({ ...unlisted, questionNumber: 1, company: company._id, track: 'placement' });
        await reportMissingRoles(post, company, user);
        await reportMissingRoles(post, company, user);
        const { filter, change, options } = upserts.at(-1);
        assert.deepEqual(filter, upserts.at(-2).filter);
        assert.equal(options.upsert, true);
        const report = new Report({ ...filter, ...change.$setOnInsert });
        await report.validate();
        assert.equal(report.type, 'Missing information');
        assert.equal(report.season, 2026);
        assert.equal(report.path, '/companies/' + company._id);
    }
});

test('internship documents still require existing fields and no placement data', async () => {
    const legacy = new Question({ company: company._id, track: 'internship', type: 'oa', year: 2025 });
    await assert.rejects(legacy.validate(), error => Boolean(error.errors.month && error.errors.question));
    legacy.set({ question: 'Test', month: 9 });
    await legacy.validate();
    assert.equal(legacy.placement, undefined);
});
