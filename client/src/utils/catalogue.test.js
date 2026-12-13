import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogueSections, rankCompanies } from './catalogue.js';

const ug = 'Integrated M.Tech. Geological Technology';
const pg = 'M. Tech. in Data Science (M.Tech. )';
const role = {
    roleName: 'Developer', roleCategory: 'Software Engineering', season: 2026,
    totalCTC: 30, basePay: 20, mtechPay: { totalCTC: 40 }, hireCount: 4,
    hiringFor: { ug: [ug], pg: [pg] },
};
const company = {
    name: 'Z', category: 'Software & Platforms',
    placementRoles: [role, { ...role, season: 2025, totalCTC: 99 }],
    roles: [{ roleName: 'Intern', totalStipend: 5, totalOneTime: 100 }],
};
const rank = (filters, companies = [company]) => rankCompanies(companies, {
    placement: true, season: 2026, sort: 'totalCTC', ...filters,
});

test('sorts the entire catalogue, breaks ties by name and keeps unknowns last', () => {
    const rows = Array.from({ length: 60 }, (_, i) => ({ name: 'A' + i }));
    rows.push(company, { ...company, name: 'Y' });
    assert.deepEqual(rank({}, rows).slice(0, 3).map(c => c.name), ['Y', 'Z', 'A0']);
    assert.equal(rank({ paid: true }, rows).length, 2);
    assert.equal(rank({ sort: 'name' }, rows)[0].name, 'A0');
});

test('uses only the selected season and eligible split package', () => {
    assert.equal(rank({})[0].amount, 40);
    assert.equal(rank({ season: 2025 })[0].amount, 99);
    assert.equal(rank({ programme: 'BTech' })[0].amount, 30);
    assert.equal(rank({ branch: ug })[0].label, 'BTech');
    assert.equal(rank({ branch: pg })[0].label, 'MTech');
    assert.equal(rank({ programme: 'MTech', sort: 'basePay' })[0].amount, null);
    assert.equal(rank({ programme: 'MTech', sort: 'estimate', paid: true }).length, 0);
    assert.equal(rank({ sort: 'estimate' })[0].amount, 20);
    assert.equal(rank({ programme: 'B.Des' }).length, 0);
    assert.equal(rank({ category: 'Education' }).length, 0);
    assert.equal(rank({ roleCategory: 'Quant' }).length, 0);
});

test('sums known hires once per matching role and distinguishes zero from missing', () => {
    const companies = [undefined, 0, 3].map(hireCount => ({
        name: String(hireCount), placementRoles: [{ ...role, hireCount }, ...(hireCount ? [role] : [])],
    }));
    assert.deepEqual(rank({ sort: 'hires' }, companies).map(c => c.score), [7, 0, null]);
});

test('separates absent season records from missing pay and keeps companies searchable', () => {
    const rows = [company, { name: 'Past', placementRoles: [company.placementRoles[1]] }, { name: 'New' }];
    const filters = { placement: true, season: 2026, sort: 'basePay' };
    const sections = catalogueSections(rows, filters);
    assert.deepEqual(sections.results.map(c => c.name), ['Z']);
    assert.deepEqual(sections.unlisted.map(c => c.name), ['New', 'Past']);
    assert.deepEqual(catalogueSections(rows, { ...filters, search: 'past' }).unlisted.map(c => c.name), ['Past']);
    const split = catalogueSections(rows, { ...filters, programme: 'MTech' });
    assert.equal(split.results[0].amount, null);
    assert.equal(split.unlisted.length, 0);
    assert.equal(catalogueSections(rows, { ...filters, placement: false, sort: 'totalStipend' }).results.length, 3);
});

test('internships exclude one-time and placement pay', () => {
    const companies = [company, { name: 'B', roles: [{ totalStipend: 6 }] }];
    assert.deepEqual(rank({ placement: false, sort: 'totalStipend' }, companies).map(c => c.amount), [6, 5]);
});
