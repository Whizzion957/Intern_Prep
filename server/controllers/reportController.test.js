const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { once } = require('node:events');
const { Types } = require('mongoose');
const { Report } = require('../models/Report');
const { Company } = require('../models/Company');
const User = require('../models/User');
const auth = require('../middleware/auth');
const redis = require('../config/redis');

const id = () => new Types.ObjectId().toString();
const users = { user: id(), admin: id(), superadmin: id() };
const roleId = id();
const payload = {
    type: 'Incorrect compensation', title: 'Base pay', description: 'Check flyer',
    path: '/companies/' + id(), track: 'internship', roleId, requestId: 'a'.repeat(32),
};
let server, url, count = 0, online = true;
before(async () => {
    // Exercise the real routes and admin guard with isolated session and storage fixtures.
    const original = auth.protect;
    auth.protect = (req, res, next) => {
        const role = req.get('x-test-role');
        if (!users[role]) return res.sendStatus(401);
        req.user = { _id: users[role], role };
        next();
    };
    const store = { eval: (_, keys, key, limit) => [count < limit ? count++ : count, 100] };
    const originalRedis = { ...redis };
    redis.getRedis = () => store;
    redis.isRedisConnected = () => online;
    const app = express();
    app.use(express.json());
    app.use('/reports', require('../routes/reportRoutes'));
    auth.protect = original;
    Object.assign(redis, originalRedis);
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    url = 'http://127.0.0.1:' + server.address().port + '/reports';
});
after(() => server.close());

function request(path, role, body, method = body ? 'POST' : 'GET') {
    return fetch(url + path, {
        method, headers: { 'x-test-role': role, 'content-type': 'application/json' },
        body: JSON.stringify(body),
    });
}

test('only staff can access the inbox, pending count and review endpoint', async t => {
    assert.equal((await request('/mine', 'anonymous')).status, 401);
    for (const path of ['', '/pending']) assert.equal((await request(path, 'user')).status, 403);
    assert.equal((await request('/' + id(), 'user', {}, 'PATCH')).status, 403);
    t.mock.method(Report, 'countDocuments', filter => {
        assert.deepEqual(filter.status.$in, ['Open', 'In progress']);
        return 2;
    });
    for (const role of ['admin', 'superadmin']) {
        assert.deepEqual(await (await request('/pending', role)).json(), { count: 2 });
    }
});

test('submission derives ownership, company, role and season, excluding private URL data', async t => {
    t.mock.method(Company, 'findById', () => ({ select: () => ({ lean: () => ({
        name: 'Company', placementRoles: [{ _id: roleId, roleName: 'SDE', season: 2026 }],
    }) }) }));
    let report;
    t.mock.method(Report, 'create', async draft => {
        report = new Report(draft);
        await report.validate();
        return report;
    });
    const result = await request('', 'user', {
        ...payload, path: payload.path + '?token=secret#private', reporter: users.admin,
        status: 'Closed', response: 'Forged', company: 'Fake', season: 2020,
    });
    assert.equal(result.status, 201);
    assert.equal((await result.json()).reference, report.reference);
    assert.equal(String(report.reporter), users.user);
    assert.equal(report.response, undefined);
    assert.equal(report.status, 'Open');
    assert.equal(report.path, payload.path);
    assert.equal(report.company, 'Company');
    assert.equal(report.roleName, 'SDE');
    assert.equal(report.season, 2026);
    assert.equal(report.track, 'placement');
    assert.equal((await request('', 'user', { ...payload, roleId: id() })).status, 400);
});

test('invalid submissions and excessive requests are rejected', async () => {
    count = 0;
    for (const override of [{ title: ' ' }, { title: 'x'.repeat(121) }, { description: 'x'.repeat(3001) },
        { path: '//example.com', roleId: undefined }, { type: 'Unknown' }]) {
        assert.equal((await request('', 'user', { ...payload, ...override })).status, 400);
    }
    count = 10;
    assert.equal((await request('', 'user', payload)).status, 429);
    count = 0;
});

test('falls back to saved reports when the limiter is offline', async t => {
    online = false;
    t.after(() => { online = true; });
    t.mock.method(Report, 'countDocuments', filter => {
        assert.equal(filter.reporter, users.user);
        assert.ok(filter.createdAt.$gte instanceof Date);
        return 10;
    });
    t.mock.method(Report, 'findOne', () => ({ select: () => null }));
    assert.equal((await request('', 'user', payload)).status, 429);
});

test('private reads are scoped to the signed-in user', async t => {
    const reportId = id();
    t.mock.method(Report, 'findOne', filter => {
        assert.deepEqual(filter, { _id: reportId, reporter: users.user });
        return { select() { return this; }, lean: () => null };
    });
    assert.equal((await request('/' + reportId, 'user')).status, 404);
    t.mock.method(Report, 'find', filter => {
        assert.deepEqual(filter, { reporter: users.user });
        return new ReportQuery();
    });
    t.mock.method(Report, 'countDocuments', () => 0);
    assert.equal((await request('/mine?reporter=' + users.admin, 'user')).status, 200);
});

class ReportQuery {
    sort() { return this; }
    skip() { return this; }
    limit() { return this; }
    select() { return this; }
    populate() { return this; }
    lean() { return []; }
}

test('inbox combines literal search and status, issue and track filters', async t => {
    t.mock.method(User, 'find', () => ({ distinct: () => [users.user] }));
    t.mock.method(Report, 'find', filter => {
        assert.equal(filter.status, 'Open');
        assert.equal(filter.type, 'Website bug');
        assert.equal(filter.track, 'placement');
        assert.equal(filter.$or[0].title.test('anything'), false);
        assert.equal(filter.$or[1].company.test('.*'), true);
        assert.deepEqual(filter.$or[3].reporter.$in, [users.user]);
        return new ReportQuery();
    });
    t.mock.method(Report, 'countDocuments', () => 0);
    assert.equal((await request('?status=Open&type=Website%20bug&track=placement&search=.*', 'admin')).status, 200);
});

test('closing requires a response and updates only review fields', async t => {
    const path = '/' + id();
    for (const status of ['Closed', 'Resolved', 'Invalid']) {
        assert.equal((await request(path, 'admin', { status, response: ' ' }, 'PATCH')).status, 400);
    }
    t.mock.method(Report, 'findByIdAndUpdate', (_, update) => {
        assert.deepEqual(update.$set, { reviewedBy: users.admin, status: 'Resolved', response: 'Updated' });
        return update.$set;
    });
    assert.equal((await request(path, 'admin', { title: 'Changed', status: 'Resolved', response: ' Updated ' }, 'PATCH')).status, 200);
});
