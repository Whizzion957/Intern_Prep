const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { Types } = require('mongoose');
const express = require('express');
const auth = require('../middleware/auth');
const logger = require('../services/activityLogger');
const { Company } = require('../models/Company');
const User = require('../models/User');
const Question = require('../models/Question');
const { Participation, Solution } = require('../models/Assessment');
const { contribution, validateLinks, ownedSubmissions } = require('../services/assessments');
const { experienceFields } = require('../services/placementExperience');

const id = () => new Types.ObjectId();
const users = { author: id(), student: id(), admin: id() };
const company = { _id: id(), placementRoles: [{ _id: id(), season: 2026, roleName: 'Analyst' }] };
const key = String(company.placementRoles[0]._id);
const roles = [{ key, name: 'Analyst' }];
const first = contribution('First', users.author);
const set = new Question({
    company: company._id, submittedBy: users.author, track: 'placement', type: 'oa', year: 2026,
    placement: { season: 2026, roles, rounds: [{ type: 'oa', roleKeys: [key], stage: 'Set A' }] },
    assessment: { label: 'Set A', slug: 'set a', items: [first] },
});
const item = set.assessment.items[0];
let url, server;

before(async () => {
    const original = auth.protect;
    const log = logger.logQuestion;
    logger.logQuestion = async () => {};
    auth.protect = (req, res, next) => {
        const who = req.get('x-test-user');
        if (!users[who]) return res.sendStatus(401);
        req.user = { _id: users[who], role: who === 'admin' ? 'admin' : 'user' };
        next();
    };
    const app = express();
    app.use(express.json());
    app.use('/assessments', require('./assessmentRoutes'));
    app.use('/questions', require('./questionRoutes'));
    auth.protect = original;
    logger.logQuestion = log;
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    url = 'http://127.0.0.1:' + server.address().port;
});
after(() => server.close());

function send(path, method, data, user = 'student') {
    return fetch(url + path, { method, headers: { 'x-test-user': user, 'content-type': 'application/json' },
        body: JSON.stringify(data) });
}
const route = '/assessments/' + set.id;
const target = route + '/items/' + item.id;

function fixture(t) {
    t.mock.method(Question, 'findOne', () => ({ sort() { return this; }, select: async () => set }));
}

test('creating a shared set validates roles and assigns the signed-in author', async t => {
    fixture(t);
    t.mock.method(Company, 'findById', async () => company);
    t.mock.method(Question, 'exists', async () => null);
    let inserted;
    t.mock.method(Question.collection, 'insertOne', async doc => {
        inserted = doc;
        return { insertedId: doc._id, acknowledged: true };
    });
    const data = { company: company._id, season: 2026, roles, label: ' Set B ', duration: 90, body: '<p>New</p>' };
    assert.equal((await send('/assessments', 'POST', data, 'anonymous')).status, 401);
    assert.equal((await send('/assessments', 'POST', { ...data, userId: users.author })).status, 403);
    assert.equal((await send('/assessments', 'POST', { ...data, season: 2025 })).status, 400);
    assert.equal((await send('/assessments', 'POST', data)).status, 201);
    assert.equal(inserted.assessment.label, 'Shared OA');
    assert.ok(inserted.assessment.items[0].author.equals(users.student));
    assert.equal(inserted.placement.rounds[0].question, undefined);
});

test('confirmation is scoped to a single student and OA with optional per-role results', async t => {
    fixture(t);
    const writes = [];
    t.mock.method(Participation.collection, 'updateOne', async (filter, update, opts) => {
        writes.push({ filter, update, opts });
        return { acknowledged: true, modifiedCount: 1 };
    });
    const path = route + '/participation';
    for (const results of [[{ key: 'invalid', outcome: 'Selected' }], [{ key, outcome: 'other' }]]) {
        assert.equal((await send(path, 'PUT', { results })).status, 400);
    }
    for (const results of [[], [{ key, outcome: 'Selected' }], []]) {
        assert.equal((await send(path, 'PUT', { results, student: users.author })).status, 204);
    }
    assert.equal(writes.length, 3);
    for (const { filter, opts } of writes) {
        assert.ok(filter.student.equals(users.student) && filter.assessment.equals(set._id));
        assert.equal(opts.upsert, true);
    }
    assert.equal(writes[2].update.$set.results.length, 0);
    assert.ok(Participation.schema.indexes().some(([keys, opts]) => keys.student && keys.assessment && opts.unique));
});

test('appends atomically and rejects duplicate questions and unauthorized edits', async t => {
    fixture(t);
    const writes = [];
    t.mock.method(Question.collection, 'updateOne', async (filter, update) => {
        writes.push({ filter, update });
        return { matchedCount: 1, modifiedCount: filter['assessment.items.digest']?.$ne === first.digest ? 0 : 1 };
    });
    assert.equal((await send(target, 'PATCH', { body: 'Overwrite' })).status, 403);
    assert.equal((await send(route + '/items', 'POST', { body: 'First' })).status, 409);
    const responses = await Promise.all(['Second', 'Third'].map(body => send(route + '/items', 'POST', { body })));
    assert.deepEqual(responses.map(r => r.status), [201, 201]);
    for (const { update } of writes) assert.ok(update.$push['assessment.items'].author.equals(users.student));
    assert.equal((await send(target, 'PATCH', { body: 'Edit' }, 'author')).status, 204);
    assert.equal((await send(target, 'PATCH', { body: 'Edit' }, 'admin')).status, 204);
});

test('solutions keep their author and transfers affect only the specified question', async t => {
    fixture(t);
    let solution, transfer;
    t.mock.method(Solution.collection, 'insertOne', async doc => {
        solution = doc;
        return { insertedId: doc._id };
    });
    t.mock.method(User, 'findById', async () => ({ _id: users.student }));
    t.mock.method(Question.collection, 'updateOne', async (_, update) => {
        transfer = update;
        return { matchedCount: 1 };
    });
    assert.equal((await send(target + '/solutions', 'POST', { body: 'Try DP', author: users.author })).status, 201);
    assert.ok(solution.author.equals(users.student));
    assert.ok(solution.item.equals(item._id));
    assert.equal((await send(target + '/transfer', 'PUT', { userId: users.student })).status, 403);
    assert.equal((await send(target + '/transfer', 'PUT', { userId: users.student }, 'admin')).status, 204);
    assert.ok(transfer.$set['assessment.items.$.author'].equals(users.student));
    assert.ok(transfer.$push.ownershipHistory.itemId.equals(item._id));
});

test('generic edit, delete and transfer cannot change the shared container', async t => {
    t.mock.method(Question, 'findById', async () => set);
    const path = '/questions/' + set.id;
    assert.equal((await send(path, 'PUT', { question: 'replace' }, 'author')).status, 409);
    assert.equal((await send(path, 'DELETE', undefined, 'admin')).status, 409);
    assert.equal((await send(path + '/transfer', 'PUT', { newOwnerEnrollment: '12345' }, 'admin')).status, 409);
});

test('links preserve the source, reject a different season and require a personal round', async t => {
    const link = { type: 'oa', assessmentId: set.id, stage: 'OA', roleKeys: [key] };
    const interview = { type: 'interview', stage: 'HR', question: 'Project', roleKeys: [key] };
    const fields = experienceFields({ season: 2026, roles, rounds: [link, interview] }, company);
    t.mock.method(Question, 'find', filter => ({ select: () => ({ lean: async () =>
        filter['placement.season'] === 2026 && filter.company === company._id ? [set] : [] }) }));
    assert.equal(await validateLinks(fields, company), undefined);
    assert.equal(fields.placement.rounds[0].question, undefined);
    assert.equal(fields.placement.rounds[0].stage, 'Shared OA');
    assert.ok(await validateLinks(fields, { _id: id() }));
    fields.placement.season = 2025;
    assert.ok(await validateLinks(fields, company));
    fields.placement.rounds.pop();
    assert.ok(await validateLinks(fields, company));
});

test('legacy inline OAs stay editable but new posts must use shared sets', async () => {
    const round = { type: 'oa', roleKeys: [key], stage: 'OA', question: 'Legacy' };
    const fields = experienceFields({ season: 2026, roles, rounds: [round] }, company);
    assert.ok(await validateLinks(fields, company));
    assert.equal(await validateLinks(fields, company, { placement: { rounds: [round] } }), undefined);
    const mixed = { ...round, assessmentId: set.id };
    assert.ok(experienceFields({ season: 2026, roles, rounds: [mixed] }, company).error);
});

test('editing a solution requires its author or a staff account', async t => {
    fixture(t);
    t.mock.method(Solution.collection, 'updateOne', async filter => {
        assert.ok(filter.assessment.equals(set._id));
        return { matchedCount: !filter.author || filter.author.equals(users.author) ? 1 : 0 };
    });
    const path = route + '/solutions/' + id();
    assert.equal((await send(path, 'PATCH', { body: 'Override' })).status, 404);
    assert.equal((await send(path, 'PATCH', { body: 'Corrected' }, 'author')).status, 204);
    assert.equal((await send(path, 'PATCH', { body: 'Corrected' }, 'admin')).status, 204);
});

test('my submissions counts individual contributions and excludes confirmations', () => {
    const record = set.toObject();
    record.assessment.items.push(contribution('Second', users.student), contribution('Third', users.student));
    assert.equal(ownedSubmissions([record], users.student).length, 2);
    assert.equal(ownedSubmissions([record], users.author).length, 1);
    assert.equal(ownedSubmissions([record], users.admin).length, 0);
});
