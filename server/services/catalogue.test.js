const test = require('node:test');
const assert = require('node:assert/strict');
const { categoryFor, classify, companyCategories } = require('./catalogue');
const { Company } = require('../models/Company');

test('classifies employers and preserves role overrides independently', () => {
    assert.equal(companyCategories.length, 13);
    assert.equal(categoryFor(' Quantbox '), 'HFT & Market Making');
    assert.equal(categoryFor('DE Shaw'), 'Quant & Trading');
    assert.equal(categoryFor('New employer'), 'Uncategorized');
    assert.equal(classify({ roleName: 'SDE Intern' }), 'Software Engineering');
    assert.equal(classify({ roleName: 'Quant Researcher' }), 'Quant');
    assert.equal(classify({ roleName: 'SDE Intern', roleCategory: 'Hardware' }), 'Hardware');
});

test('company and role categories reject invalid values', async () => {
    const company = new Company({ category: 'Foo', roles: [{ roleCategory: 'Foo' }], placementRoles: [{ roleCategory: 'Foo' }] });
    await assert.rejects(company.validate(), ({ errors }) => {
        for (const path of ['category', 'roles.0.roleCategory', 'placementRoles.0.roleCategory']) assert.ok(errors[path]);
        return true;
    });
});
