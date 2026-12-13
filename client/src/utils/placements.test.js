import test from 'node:test';
import assert from 'node:assert/strict';
import { basePackageLabel, canSplitPay, estimate, normalizeVesting, summarizeBranches, seasonLabel, validNotice, vestingSummary } from './placements.js';

const stock = { amount: 20000, currency: 'USD', kind: 'stock', timing: 'vesting', vesting: [25, 15, 30, 30] };

test('Integrated MTech uses the BTech package and PG MTech estimates are independent', () => {
    const ug = ['Integrated M.Tech. Geological Technology'];
    const pg = ['M. Tech. in Data Science (M.Tech. )'];
    assert.equal(canSplitPay({ ug, pg }), true);
    assert.equal(canSplitPay({ ug, pg: ['M.Des.'] }), false);
    assert.equal(canSplitPay({ ug: ['B.Arch.'], pg }), false);
    assert.equal(basePackageLabel({ ug, pg }), 'BTech');
    const role = {
        basePay: 1000000, components: [stock], usdRate: 80,
        mtechPay: { basePay: 1500000, components: [stock], usdRate: 85 },
    };
    assert.equal(estimate(role).total, 1400000);
    assert.equal(estimate(role.mtechPay).total, 1925000);
    assert.equal(estimate({ ...role.mtechPay, basePay: undefined }).total, null);
});

test('undisclosed RSU percentages preserve duration, grant value and cash', () => {
    const draft = { ...stock, vestingUnknown: true };
    const saved = normalizeVesting(draft);
    assert.deepEqual(saved.vesting, [null, null, null, null]);
    assert.equal(saved.amount, 20000);
    assert.equal(vestingSummary(saved.vesting), '4 years · Vesting percentages unknown');
    for (const item of [draft, saved, { ...stock, vesting: [] }, { ...stock, vesting: ['', 50] }]) {
        const result = estimate({ basePay: 1000000, usdRate: 85, components: [item] });
        assert.equal(result.cash, 1000000);
        assert.equal(result.total, null);
    }
    assert.equal(estimate({ basePay: 1000000, usdRate: 85, components: [{ ...stock, vesting: [25, null] }] }).total, 1425000);
});

test('ESOP estimates use one valuation, preserve cash and handle unknown prices', () => {
    const options = { ...stock, kind: 'esop', amount: undefined, optionCount: 1000, exercisePrice: 5, sharePrice: 15 };
    const run = changes => estimate({ basePay: 1000000, usdRate: 80, components: [{ ...options, ...changes }] });
    assert.equal(run({}).cash, 1000000);
    assert.equal(run({}).total, 1200000);
    assert.equal(run({ amount: 20000 }).total, 1400000);
    assert.equal(run({ sharePrice: 2 }).total, 1000000);
    assert.equal(run({ exercisePrice: 0 }).total, 1300000);
    assert.equal(run({ exercisePrice: undefined }).total, null);
    assert.equal(run({ sharePrice: undefined, vesting: [0, 100] }).total, 1000000);
});

test('keeps official CTC separate and counts only first-year components', () => {
    const role = {
        totalCTC: 5100000, basePay: 1800000, usdRate: 85,
        components: [
            stock,
            { kind: 'benefit', amount: 100000, timing: 'annual' },
            { kind: 'cash', amount: 200000, timing: 'first' },
            { kind: 'cash', amount: 300000, timing: 'split', firstYear: 100000, conditional: true },
            { kind: 'cash', amount: 500000, timing: 'later' },
        ],
    };
    const { cash, total } = estimate(role);
    assert.equal(cash, 2100000);
    assert.equal(total, 2625000);
    assert.equal(role.totalCTC, 5100000);
});

test('unknown inputs only suppress affected estimates, zero vesting is explicit', () => {
    const run = item => estimate({ basePay: 100, components: [item] });
    assert.equal(run(stock).cash, 100);
    assert.equal(run(stock).total, null);
    assert.equal(run({ ...stock, vesting: [0, 100] }).total, 100);
    assert.equal(estimate({ basePay: 100, usdRate: 80, components: [{ ...stock, vesting: [null, 80] }] }).total, null);
    assert.equal(run({ kind: 'cash', amount: 100, timing: 'split' }).cash, null);
    assert.equal(run({ kind: 'cash', amount: 100, timing: 'unknown' }).total, null);
    assert.equal(estimate({ basePay: 900000 }).total, 900000);
});

test('eligibility compares unique options and safely falls back to explicit names', () => {
    const choices = ['A', 'B', 'C', 'D', 'A'];
    assert.equal(summarizeBranches(choices, choices).prefix, 'All');
    assert.deepEqual(summarizeBranches(['A', 'B', 'C'], choices).names, ['D']);
    assert.deepEqual(summarizeBranches(['A', 'B'], choices), { prefix: 'All except', names: ['C', 'D'] });
    assert.deepEqual(summarizeBranches(['A'], choices), { prefix: '', names: ['A'] });
    assert.deepEqual(summarizeBranches(['A', 'B']), { prefix: '', names: ['A', 'B'] });
});

test('complete degree groups collapse alongside individual branches and retain exceptions', () => {
    const engineering = ['B.Tech. (Civil)', 'B.Tech. (Energy)', 'B.Tech. (Mechanical)', 'Integrated M.Tech. Geology'];
    const science = ['BS-MS (Physics)', 'BS-MS (Economics)'];
    const ug = [...engineering, ...science, 'B.Des.', 'B.Arch.'];
    const summary = selected => summarizeBranches(selected, ug, 'ug');
    assert.deepEqual(summary(engineering).names, ['BTech All']);
    assert.deepEqual(summary([...engineering, science[0]]).names, ['BTech All', science[0]]);
    assert.deepEqual(summary(science).names, ['BS-MS All']);
    assert.equal(summary(ug).prefix, 'All');
    assert.equal(summary([...engineering, ...science]).prefix, 'All except');
    assert.deepEqual(summary(engineering.slice(1)).names, ['BTech All except B.Tech. (Civil)']);
    const pg = ['M.Tech. (Civil)', 'M. Tech. in Data Science', 'M.Sc. (Maths)', 'M.Sc. (Physics)', 'MBA', 'MCA', 'M.Des.'];
    assert.deepEqual(summarizeBranches(pg.slice(0, 4), pg, 'pg').names, ['MTech All', 'M.Sc All']);
});

test('season labels and official notice links', () => {
    assert.equal(seasonLabel(2026), '2026–27');
    assert.ok(validNotice('https://channeli.in/noticeboard/notice/20907'));
    assert.ok(!validNotice('https://channeli.in.example.com/noticeboard/notice/20907'));
});
