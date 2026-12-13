const test = require('node:test');
const assert = require('node:assert/strict');
const { Company, UG_BRANCHES, PG_BRANCHES } = require('../models/Company');
const { admin } = require('../middleware/auth');
const logger = require('../services/activityLogger');
const { mock } = require('node:test');
mock.method(logger, 'logCompany', async () => {});
const { savePlacementRole } = require('./placementController');

const base = {
    roleName: 'Analyst', season: 2026, totalCTC: 2000000, basePay: 1400000,
    hiringFor: { ug: [UG_BRANCHES[0]] },
};
const stock = { label: 'RSUs', amount: 20000, kind: 'stock', currency: 'USD', timing: 'vesting' };
const options = { label: 'ESOPs', kind: 'esop', currency: 'INR', timing: 'vesting', optionCount: 100 };
const id = '123456789012345678901234';
const response = () => ({
    status(code) { this.code = code; return this; },
    json(data) { this.body = data; },
});

test('admin middleware denies students and permits both admin levels', () => {
    for (const role of ['user', 'admin', 'superadmin']) {
        const res = response();
        admin({ user: { role } }, res, () => res.status(200));
        assert.equal(res.code, role === 'user' ? 403 : 200);
    }
});

test('rejects invalid role data before any database call', async t => {
    const write = t.mock.method(Company.collection, 'findOneAndUpdate', async () => null);
    for (const changes of [
        { season: 2025.5 }, { roleName: ' ' }, { hiringFor: {} }, { hiringFor: { ug: ['Unknown'] } },
        { hireCount: -1 }, { hireCount: 1.5 }, { hiresUrl: 'javascript:alert(1)' }, { hiresUrl: 'invalid' },
        { totalCTC: -1 }, { totalCTC: undefined }, { basePay: 0 }, { basePay: -1 }, { cgpa: { pg: '10.4' } }, { usdRate: 0 },
        { noticeUrl: 'https://example.org/noticeboard/notice/20907' }, { stages: [{ name: '' }] },
        { components: [{ ...stock, currency: 'GBP' }] }, { components: [{ ...stock, vesting: [25, 80] }] },
        { components: [{ ...stock, vesting: [25, 60] }] }, { components: [{ ...stock, amount: -2 }] },
        { components: [{ ...options, optionCount: undefined }] }, { components: [{ ...options, optionCount: 1.5 }] },
        { components: [{ ...options, exercisePrice: -1 }] }, { components: [{ ...options, sharePrice: -1 }] },
        { components: [{ ...stock, amount: undefined, optionCount: 100 }] },
    ]) {
        const res = response();
        await savePlacementRole({ params: { id }, method: 'POST', body: { ...base, ...changes } }, res);
        assert.equal(res.code, 400, JSON.stringify(changes));
    }
    assert.equal(write.mock.callCount(), 0);
});

test('separate MTech pay requires both programmes and validates the second package', async () => {
    const hiringFor = { ug: [UG_BRANCHES.find(name => name.startsWith('B.Tech.'))], pg: [PG_BRANCHES[0]] };
    const validate = (mtechPay, branches = hiringFor) =>
        new Company({ placementRoles: [{ ...base, hiringFor: branches, mtechPay }] }).validate(['placementRoles']);
    await validate({ totalCTC: 2500000 });
    await validate({ totalCTC: 2500000, basePay: 1800000, components: [stock] });
    await assert.rejects(validate({ totalCTC: 2500000 }, base.hiringFor));
    await assert.rejects(validate({ basePay: 1200000 }));
    await assert.rejects(validate({ totalCTC: 2500000, components: [{ ...stock, vesting: [100, 20] }] }));
});

test('hire counts and selection links stay specific to each role and season', async () => {
    const hiresUrl = 'https://channeli.in/noticeboard/notice/20907';
    const company = new Company({ placementRoles: [
        { ...base, hireCount: 4, hiresUrl }, { ...base, season: 2025, hireCount: 0 }, { ...base, roleName: 'Engineer' },
    ] });
    await company.validate(['placementRoles']);
    assert.deepEqual(company.placementRoles.map(role => role.hireCount), [4, 0, undefined]);
    assert.deepEqual(company.placementRoles.map(role => role.hiresUrl), [hiresUrl, undefined, undefined]);
});

test('ESOPs accept a stated value or an option count', async () => {
    const components = [{ ...options, exercisePrice: 0, sharePrice: 25 }, { ...options, optionCount: undefined, amount: 5000 }];
    const company = new Company({ placementRoles: [{ ...base, components }] });
    await company.validate(['placementRoles']);
    assert.equal(company.placementRoles[0].components[0].exercisePrice, 0);
});

test('roles can be created or updated with only the official CTC', async t => {
    t.mock.method(Company.collection, 'findOneAndUpdate', async (_, update) => {
        const role = update.$push?.placementRoles ?? update.$set['placementRoles.$'];
        return { _id: id, placementRoles: [role] };
    });
    for (const method of ['POST', 'PUT']) {
        const res = response();
        const body = { ...base, basePay: undefined };
        await savePlacementRole({ params: { id, roleId: method === 'PUT' ? id : undefined }, method, body }, res);
        assert.equal(res.code, method === 'POST' ? 201 : 200);
        assert.equal(res.body[0].basePay, undefined);
        assert.equal(res.body[0].totalCTC, base.totalCTC);
    }
});

test('atomic writes preserve sibling roles and use stable IDs', async t => {
    let saved;
    t.mock.method(Company.collection, 'findOneAndUpdate', async (filter, update) => {
        assert.equal(String(filter._id), id);
        if (update.$push) {
            saved = update.$push.placementRoles;
            assert.ok(saved._id);
        } else {
            assert.equal(String(filter['placementRoles._id']), String(saved._id));
            if (update.$pull) {
                assert.equal(String(update.$pull.placementRoles._id), String(saved._id));
                saved = null;
            } else {
                assert.equal(String(update.$set['placementRoles.$']._id), String(saved._id));
                saved = update.$set['placementRoles.$'];
            }
        }
        assert.ok(!update.$set?.roles && !update.$set?.placementRoles);
        return { _id: id, placementRoles: saved ? [saved] : [] };
    });
    for (const method of ['POST', 'PUT', 'DELETE']) {
        const res = response();
        const body = { ...base, cgpa: { default: 'none', ug: '7.5' }, components: [{ ...stock, vesting: [25, null] }] };
        await savePlacementRole({ params: { id, roleId: saved?._id.toString() }, method, body }, res);
        assert.equal(res.code, method === 'POST' ? 201 : 200);
        assert.equal(res.body.length, method === 'DELETE' ? 0 : 1);
    }
});
