const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const { readdir, rm } = require('node:fs/promises');
const { MongoMemoryServer } = require('mongodb-memory-server-core');
const mongoose = require('mongoose');
const { runBackup, restoreBackup, listBackups, COLLECTIONS_TO_BACKUP } = require('../services/backup');

// Never read .env or connect to the deployment during this test.
Object.assign(process.env, {
    NODE_ENV: 'test', JWT_SECRET: randomBytes(32).toString('hex'),
    SUPER_ADMIN_EMAILS: '', SUPER_ADMIN_ENROLLMENT: '23999999',
    CLIENT_URL: 'http://localhost:5173', CHANNELI_CLIENT_ID: 'fixture',
    CHANNELI_CLIENT_SECRET: 'fixture', CHANNELI_REDIRECT_URI: 'http://localhost/api/auth/channeli/callback',
});
for (const key of ['CRON_SECRET', 'MONGODB_URI', 'MONGO_URI', 'BACKUP_MONGO_URI', 'REDIS_URL']) delete process.env[key];

test('release rehearsal with isolated MongoDB and simulated identity providers', async t => {
    const mongo = await MongoMemoryServer.create({ binary: { version: '7.0.24' } });
    let server;
    t.after(async () => {
        if (server) await new Promise(resolve => server.close(resolve));
        await mongoose.disconnect();
        const tempDir = mongo.instanceInfo?.tmpDir;
        try {
            await mongo.stop();
        } catch (error) {
            // Windows can retain the WiredTiger lock after mongod exits.
            if (process.platform !== 'win32' || !tempDir || mongo.state !== 'stopped' ||
                !['EPERM', 'ENOTEMPTY', 'EBUSY'].includes(error.code)) throw error;
            try {
                await rm(tempDir, { recursive: true, force: true, maxRetries: 2 });
            } catch (retryError) {
                const remaining = await readdir(tempDir);
                if (remaining.length !== 1 || remaining[0] !== 'WiredTiger.lock' ||
                    !['EPERM', 'ENOTEMPTY', 'EBUSY'].includes(retryError.code)) throw retryError;
                t.diagnostic('Windows retained only the temporary WiredTiger.lock after MongoDB stopped.');
            }
        }
    });
    const source = mongo.getUri('sandbox');
    await mongoose.connect(source);
    const email = 'student@cs.iitr.ac.in';
    const identity = { email, sub: 'student', hd: 'cs.iitr.ac.in', email_verified: true, name: 'Student 23000001' };
    require('../services/googleAuth').verifyGoogleIdToken = async token => ({ ...identity, ...JSON.parse(token) });
    const axios = require('axios');
    let providerFailure;
    t.mock.method(axios, 'post', async (endpoint, params) => {
        assert.equal(endpoint, 'https://channeli.in/open_auth/token/');
        assert.equal(params.get('redirect_uri'), process.env.CHANNELI_REDIRECT_URI);
        if (providerFailure === 'invalid_client') throw { response: { status: 401, data: { error: providerFailure } } };
        if (providerFailure === 'timeout') throw { code: 'ECONNABORTED' };
        if (providerFailure === 'exchange') return { data: {} };
        return { data: { access_token: 'fixture' } };
    });
    t.mock.method(axios, 'get', async (endpoint, options) => {
        assert.equal(endpoint, 'https://channeli.in/open_auth/get_user_data/');
        assert.equal(options.headers.Authorization, 'Bearer fixture');
        if (providerFailure === 'profile') throw { response: { status: 503 } };
        return { data: { contactInformation: { instituteWebmailAddress: email },
            person: { fullName: 'Student' }, student: { enrolmentNumber: '23000001' } } };
    });
    const app = require('../index');
    const { Company, UG_BRANCHES } = require('../models/Company');
    const User = require('../models/User');
    await Promise.all(Object.values(mongoose.models).map(model => model.init()));
    assert.deepEqual(Object.values(mongoose.models).map(m => m.collection.name)
        .filter(name => name !== 'oauthstates').sort(), [...COLLECTIONS_TO_BACKUP].sort());
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const url = 'http://127.0.0.1:' + server.address().port + '/api';
    async function request(path, status, token, data, method = data ? 'POST' : 'GET') {
        const response = await fetch(url + path, {
            method, body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
        });
        const body = await response.text();
        if (status) assert.equal(response.status, status, path + ' ' + body.slice(0, 140));
        if (!status) return response.status;
        return response.headers.get('content-type')?.includes('application/json') ? JSON.parse(body) : null;
    }
    const login = (fields, status = 200) => request('/auth/google', status, null, { credential: JSON.stringify(fields) });
    await request('/health', 200);
    const stats = await fetch(url + '/public/stats');
    assert.match(stats.headers.get('vercel-cdn-cache-control'), /^public, max-age=\d+$/);
    const session = await fetch(url + '/auth/me');
    assert.equal(session.status, 401);
    assert.equal(session.headers.has('vercel-cdn-cache-control'), false);
    await request('/backup/monthly', 401, 'undefined');
    await request('/backup/daily', 401, 'undefined', {});
    await request('/questions', 413, null, { data: 'x'.repeat(4 * 1024 * 1024) });
    await login({ email_verified: false }, 403);
    const { user, token } = await login({});
    assert.equal(user.role, 'user');
    assert.equal(user.enrollmentNumber, '23000001');
    assert.equal(user.enrollmentSource, 'google');
    assert.equal((await login({ name: 'Student 23999999' })).user.enrollmentNumber, '23000001');
    assert.equal(user.googleSubject, undefined);
    assert.equal((await login({})).user._id, user._id);
    await login({ sub: 'another' }, 409);
    await login({ email: 'someone@cs.iitr.ac.in' }, 409);
    const settings = require('../models/AccessSettings');
    const { invalidateAccessSettings } = require('../services/accessControl');
    await settings.updateOne({ key: 'global' }, { restrictYears: true, allowedYears: [2023] });
    invalidateAccessSettings();
    await login({});
    await request('/auth/me', 200, token);
    const fresh = { email: 'fresh@cs.iitr.ac.in', sub: 'fresh' };
    await login({ ...fresh, name: 'Fresh' }, 403);
    await login({ ...fresh, name: 'Fresh 24000005' }, 403);
    const allowed = await login({ ...fresh, name: 'Fresh 23000005' });
    await request('/auth/me', 200, allowed.token);
    await settings.updateOne({ key: 'global' }, { allowedYears: [2024] });
    invalidateAccessSettings();
    await login({}, 403);
    await request('/auth/me', 403, token);
    await settings.updateOne({ key: 'global' }, { allowedYears: [2023] });
    invalidateAccessSettings();
    for (const failure of ['invalid_client', 'exchange', 'timeout', 'profile']) {
        providerFailure = failure;
        const attempt = await fetch(url + '/auth/channeli/start?next=/internships', { redirect: 'manual' });
        const nonce = new URL(attempt.headers.get('location')).searchParams.get('state');
        const redirect = await fetch(url + '/auth/callback?code=test&state=' + nonce, {
            redirect: 'manual', headers: { cookie: attempt.headers.get('set-cookie').split(';')[0] },
        });
        const params = new URL(redirect.headers.get('location')).searchParams;
        assert.equal(params.get('channeliError'), failure === 'invalid_client' ? 'configuration' : failure);
        assert.equal(params.get('next'), '/internships');
    }
    providerFailure = undefined;
    const start = await fetch(url + '/auth/channeli/start?next=/companies', { redirect: 'manual' });
    const state = new URL(start.headers.get('location')).searchParams.get('state');
    const callback = () => fetch(url + '/auth/channeli/callback?code=test&state=' + state, {
        redirect: 'manual', headers: { cookie: start.headers.get('set-cookie').split(';')[0] },
    });
    const result = await callback();
    assert.equal(result.headers.get('location'), process.env.CLIENT_URL + '/companies');
    assert.match(result.headers.get('set-cookie'), /token=/);
    assert.match((await callback()).headers.get('location'), /channeliError/);
    assert.equal((await request('/auth/me', 200, token)).enrollmentSource, 'channeli');
    await login({});
    await settings.updateOne({ key: 'global' }, { restrictYears: false });
    invalidateAccessSettings();
    const other = await login({ email: 'other@cs.iitr.ac.in', sub: 'other', name: 'Other' });
    const company = await Company.create({
        name: 'Fixture', addedBy: user._id,
        placementRoles: [{ season: 2026, roleName: 'Analyst', totalCTC: 1200000, hiringFor: { ug: [UG_BRANCHES[0]] } }],
    });
    const key = String(company.placementRoles[0]._id);
    const roles = [{ key, name: 'Analyst' }];
    const set = await request('/assessments', 201, token, {
        company: company.id, season: 2026, roles, body: '<p>First problem</p>',
    });
    const duplicate = await request('/assessments', 409, other.token, {
        company: company.id, season: 2026, roles, label: 'B', body: 'Another OA',
    });
    assert.equal(duplicate.assessmentId, set._id);
    const path = '/assessments/' + set._id;
    await request('/questions/' + set._id + '/visit', 200, token, {});
    assert.deepEqual(await request('/questions/user/visited', 200, token), [set._id]);
    assert.deepEqual(await request('/questions/user/visited', 200, other.token), []);
    // Legacy OAs kept all metadata on the first round and used a set name.
    await mongoose.connection.db.collection('questions').updateOne({ _id: new mongoose.Types.ObjectId(set._id) }, {
        $set: { 'assessment.label': 'A', 'assessment.duration': 100, 'placement.rounds.0.stage': 'A',
            'placement.rounds.0.month': 11, 'placement.rounds.0.year': 2026 },
        $unset: { 'assessment.items.0.roleKeys': 1 },
    });
    const add = () => request(path + '/items', null, other.token, { body: 'Second problem',
        roles: [{ key: 'custom:dev', name: 'Developer' }], month: 11, year: 2026, duration: 95 });
    assert.deepEqual((await Promise.all([add(), add()])).sort(), [201, 409]);
    await request(path + '/participation', 204, other.token, { roleKeys: [key, 'custom:dev'] }, 'PUT');
    const details = await request(path, 200, token);
    assert.equal(details.assessment.items[1].author._id, other.user._id);
    assert.equal(details.participants.length, 2);
    assert.equal(details.placement.roles.length, 2);
    const confirmed = details.participants.find(person => person.confirmed);
    assert.deepEqual(confirmed.roleKeys, [key, 'custom:dev']);
    assert.ok(!('results' in confirmed));
    assert.equal(details.assessment.items[1].duration, 95);
    assert.equal(details.assessment.items[0].duration, 100);
    assert.equal(details.assessment.items[0].month, 11);
    assert.deepEqual(details.assessment.items[0].roleKeys, [key]);
    await request('/assessments/recipients?search=Student', 403, token);
    const item = path + '/items/' + details.assessment.items[1]._id;
    await request(item + '/solutions', 201, token, { body: 'Example solution' });
    await request(item + '/transfer', 403, token, { userId: user._id }, 'PUT');
    await User.updateOne({ _id: user._id }, { role: 'admin' });
    const recipients = await request('/assessments/recipients?search=student%40', 200, token);
    assert.equal(recipients[0]._id, user._id);
    assert.equal(recipients[0].email, undefined);
    await request(item + '/transfer', 204, token, { userId: user._id }, 'PUT');
    await request('/questions', 201, token, { company: company.id, track: 'placement',
        placement: { season: 2026, roles, rounds: [
            { stage: 'OA', type: 'oa', roleKeys: [key], assessmentId: set._id },
            { stage: 'Interview', type: 'interview', roleKeys: [key], question: 'Interview problem' },
        ] },
    });
    const list = params => request('/questions?track=placement&' + params, 200, token);
    const all = await list('sortBy=company');
    assert.equal(all.pagination.total, 2);
    assert.equal(all.questions.find(q => q.assessment).question, '<p>First problem</p>');
    const compact = await list('view=preview&search=Fixture');
    assert.equal(compact.pagination.total, 2);
    assert.ok(compact.questions.every(q => !('question' in q) && !('suggestions' in q)));
    assert.equal(compact.questions.find(q => !q.assessment).previewText, 'Interview problem');
    const first = path + '/items/' + details.assessment.items[0]._id;
    await request(first, 204, token, { body: '<p>New &amp; updated</p>' }, 'PATCH');
    const updated = await list('view=preview&search=updated');
    assert.equal(updated.questions[0].previewText, 'New & updated');
    assert.equal((await list('search=Student&limit=1')).pagination.total, 2);
    assert.equal((await list('search=23000001&limit=1&page=2')).questions.length, 1);
    assert.equal((await list('role=Analyst&type=interview')).pagination.total, 1);
    assert.equal((await list('role=Developer&type=oa')).pagination.total, 1);
    const transferred = await request(path, 200, token);
    assert.equal(transferred.participants.length, 2);
    assert.equal(transferred.participants.filter(p => p.contributor).length, 1);
    assert.equal(transferred.solutions[0].item, details.assessment.items[1]._id);
    assert.equal((await list('role=Analyst&type=oa')).pagination.total, 1);
    assert.equal((await list('search=no-match')).pagination.total, 0);
    const questions = mongoose.connection.db.collection('questions');
    await questions.updateMany({}, { $unset: { previewText: 1 } });
    const legacy = await list('view=preview');
    assert.equal(legacy.questions.find(q => q.assessment).previewText, 'New & updated');
    assert.equal(legacy.questions.find(q => !q.assessment).previewText, 'Interview problem');
    const backfill = require('./backfillPreviews');
    assert.deepEqual(await backfill(), { scanned: 2, updated: 0 });
    assert.deepEqual(await backfill(true), { scanned: 2, updated: 2 });
    assert.deepEqual(await backfill(true), { scanned: 0, updated: 0 });
    assert.deepEqual(await list('view=preview'), legacy);
    await request('/reports', 201, other.token, { title: 'Sample bug', description: 'Check this page',
        type: 'Website bug', path: '/companies', requestId: 'a'.repeat(32) });

    await mongoose.connection.db.collection('resources').insertMany(
        Array.from({ length: 18 }, () => ({ data: 'x'.repeat(1024 * 1024) })));
    // A stored enrollment is sufficient for the review list, even on legacy accounts.
    await User.updateOne({ _id: user._id }, { role: 'superadmin' });
    await request('/admin/exports/catalogue', 403, other.token);
    const selectionList = await request('/admin/exports/catalogue', 200, token);
    const exportRecord = selectionList.question.find(row => row.assessment);
    assert.equal(exportRecord.assessment.items[0].body, undefined);
    const records = ['company', 'question', 'solution'].flatMap(kind =>
        selectionList[kind].map(row => ({ kind, id: row._id, version: row.updatedAt })));
    const exportPath = '/admin/exports/content';
    await request(exportPath, 403, other.token, { records, credits: true });
    await request(exportPath, 409, token, { records: [{ ...records[0], version: 'old' }], credits: true });
    const anonymous = await request(exportPath, 200, token, { records, credits: false });
    assert.equal(anonymous.question.find(row => row.assessment).assessment.items[0].author, undefined);
    assert.equal(anonymous.solution[0].author, undefined);
    const credited = await request(exportPath, 200, token, { records, credits: true });
    assert.ok(credited.question.find(row => row.assessment).assessment.items[0].author.fullName);
    assert.equal(credited.solution[0].author.email, undefined);
    const largeResource = selectionList.resource[0];
    const resources = mongoose.connection.db.collection('resources');
    const recordId = { _id: new mongoose.Types.ObjectId(largeResource._id) };
    await resources.updateOne(recordId, { $set: { content: 'x'.repeat(4_100_000) } });
    const largeRequest = { records: [{ kind: 'resource', id: largeResource._id }], credits: false };
    const chunk = await request(exportPath, 200, token, largeRequest);
    const tail = await request(exportPath, 200, token, { ...largeRequest, digest: chunk.digest, offset: chunk.next });
    const full = Buffer.concat([chunk, tail].map(part => Buffer.from(part.part, 'base64')));
    assert.equal(JSON.parse(full).resource[0].content.length, 4_100_000);
    await resources.updateOne(recordId, { $unset: { content: 1 } });
    await User.create({ email: 'legacy@cs.iitr.ac.in', fullName: 'Legacy', branch: 'CS',
        enrollmentNumber: '23000002', googleName: 'Legacy 23000003' });
    const missing = await request('/admin/users?needsReview=true', 200, token);
    assert.equal(missing.reviewCount, 1);
    assert.deepEqual(missing.users.map(u => u._id), [other.user._id]);
    await request('/admin/users/' + other.user._id + '/enrollment', 200, token,
        { enrollmentNumber: '23000004' }, 'PUT');
    assert.equal((await request('/admin/users', 200, token)).reviewCount, 0);
    assert.equal((await login({ email: other.user.email, sub: 'other', name: 'Other 23000005' })).user.enrollmentNumber, '23000004');
    const returning = { email: 'returning@cs.iitr.ac.in', sub: 'returning' };
    const initialLogin = await login(returning);
    assert.equal(initialLogin.user.enrollmentNumber, undefined);
    const filled = await login({ ...returning, name: 'Returning 23999999' });
    assert.equal(filled.user._id, initialLogin.user._id);
    assert.equal(filled.user.enrollmentNumber, '23999999');
    assert.equal(filled.user.enrollmentSource, 'google');
    assert.equal(filled.user.role, 'user');

    const archive = mongo.getUri('archive');
    const target = mongo.getUri('restored');
    const backup = await runBackup(source, archive, 'release');
    assert.equal((await listBackups(archive)).length, 1);
    assert.equal(backup.stats.questions, 2);
    assert.equal(backup.stats.assessmentparticipations, 1);
    assert.equal(backup.stats.assessmentsolutions, 1);
    assert.equal(backup.stats.reports, 2);
    assert.equal(backup.stats.resources, 18);
    assert.deepEqual((await restoreBackup(archive, target, backup.id)).restored, backup.stats);
    await assert.rejects(restoreBackup(archive, target, backup.id), /fresh database/);
    const restored = mongoose.connection.useDb('restored').db;
    for (const [name, total] of Object.entries(backup.stats)) {
        assert.equal(await restored.collection(name).countDocuments(), total);
    }
    const scheduled = await runBackup(source, archive, 'daily');
    assert.equal(scheduled.success, true);
    assert.equal((await runBackup(source, archive, 'daily')).skipped, true);
    assert.equal((await restored.collection('users').findOne({ email })).googleSubject, 'student');

    const migrate = require('./assessmentYears');
    await questions.createIndex({ company: 1, 'placement.season': 1 }, {
        unique: true, partialFilterExpression: { track: 'placement', assessment: { $exists: true } },
    });
    await questions.updateOne({ 'assessment.label': 'A' }, { $unset: { 'assessment.year': 1 } });
    assert.equal((await migrate(questions)).backfills, 1);
    assert.equal((await migrate(questions, true)).obsolete.length, 1);
    assert.equal((await migrate(questions, true)).backfills, 0);
    const cleanup = require('./assessmentRoles');
    const db = mongoose.connection.db;
    await questions.updateOne({ 'assessment.label': 'A' }, {
        $push: { 'placement.roles': { key: 'unknown', name: 'Role unknown' } },
    });
    const participation = db.collection('assessmentparticipations');
    await participation.updateOne({}, { $unset: { roleKeys: 1 },
        $set: { results: [{ key, outcome: 'Selected' }, { key: 'custom:dev', outcome: 'Not selected' }] } });
    assert.equal((await cleanup(db)).cardsChanged, 1);
    assert.equal((await cleanup(db, true)).confirmationsUpdated, 1);
    assert.equal((await cleanup(db)).cardsChanged, 0);
    assert.equal((await participation.findOne()).results, undefined);
    assert.deepEqual((await participation.findOne()).roleKeys, [key, 'custom:dev']);
    const next = { company: company.id, season: 2026, roles, month: 1, year: 2027, body: 'January experience' };
    await request(path + '/items', 400, other.token, next);
    const january = await request('/assessments', 201, other.token, next);
    const selection = await request('/assessments?company=' + company.id + '&season=2026&year=2027', 200, token);
    assert.equal(selection[0]._id, january._id);
    assert.equal((await list('type=oa')).pagination.total, 2);
    await request(first, 403, other.token, undefined, 'DELETE');
    const januaryPath = '/assessments/' + january._id;
    await request('/assessments/empty', 403, other.token);
    await request(januaryPath, 409, token, undefined, 'DELETE');
    const own = (await request(januaryPath, 200, other.token)).assessment.items[0];
    await request(januaryPath + '/items/' + own._id, 204, other.token, undefined, 'DELETE');
    assert.equal((await list('type=oa')).pagination.total, 1);
    await request(januaryPath + '/items', 201, other.token, next);
    const republished = (await request(januaryPath, 200, token)).assessment.items[0];
    await request(januaryPath + '/items/' + republished._id, 204, token, undefined, 'DELETE');
    await request(januaryPath, 403, other.token, undefined, 'DELETE');
    const cleanupList = await request('/assessments/empty', 200, token);
    assert.deepEqual(cleanupList.map(card => card.id), [january._id]);
    await request(januaryPath, 204, token, undefined, 'DELETE');
    await request(januaryPath, 404, token);
    assert.deepEqual(await request('/assessments/empty', 200, token), []);
    const recreated = await request('/assessments', 201, other.token, next);
    assert.notEqual(recreated._id, january._id);
    const recreatedPath = '/assessments/' + recreated._id;
    const recreatedCard = await request(recreatedPath, 200, token);
    await request(recreatedPath + '/items/' + recreatedCard.assessment.items[0]._id, 204, token, undefined, 'DELETE');
    await request(first, 204, token, undefined, 'DELETE');
    assert.equal((await list('type=oa&view=preview')).questions[0].previewText, 'Second problem');
    const reduced = await request(path, 200, token);
    assert.deepEqual(reduced.placement.roles.map(role => role.key), ['custom:dev']);
    assert.deepEqual(reduced.participants.find(p => p.confirmed).roleKeys, ['custom:dev']);
    await request(path + '/participation', 400, other.token, { roleKeys: [key] }, 'PUT');
    await request(item, 204, token, undefined, 'DELETE');
    const empty = await questions.findOne({ _id: new mongoose.Types.ObjectId(set._id) });
    assert.deepEqual(empty.placement.roles, []);
    assert.deepEqual(empty.assessment.legacyRoleKeys, []);
    assert.equal((await request(path, 200, token)).participants.length, 0);
    assert.equal((await request(path, 200, token)).solutions.length, 0);
    await request(path, 409, token, undefined, 'DELETE');
    const linked = (await request('/assessments/empty', 200, token)).find(card => card.id === set._id);
    assert.equal(linked.links.length, 1);
});
