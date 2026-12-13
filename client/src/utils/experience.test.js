import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPlacement, hasType, makeRound, roundRoles, roundSummary, stageType } from './experience.js';

test('all selected roles and custom subsets survive round reordering', () => {
    const roles = [{ key: 'a', name: 'Engineer', pay: 20 }, { key: 'b', name: 'Analyst' }];
    const oa = { ...makeRound(0), stage: 'Online Assessment', type: 'oa' };
    const interview = { ...makeRound(1), roleKeys: ['b'] };
    const placement = buildPlacement(2026, roles, [interview, oa, interview]);
    assert.equal(roundRoles(placement, placement.rounds[0]), 'Analyst');
    assert.deepEqual(placement.rounds[1].roleKeys, ['a', 'b']);
    assert.equal(placement.roles[0].pay, undefined);
    assert.equal(roundSummary(placement.rounds), '2 Interviews · OA');
    assert.equal(hasType({ placement }, 'interview'), true);
    assert.equal(hasType({ placement }, 'oa'), true);
    assert.equal(hasType({ type: 'oa' }, 'interview'), false);
});

test('linked OAs send only a reference and do not count as a second OA contribution', () => {
    const link = { ...makeRound(0), type: 'oa', assessmentId: 'shared', question: 'stale draft' };
    const placement = buildPlacement(2026, [{ key: 'a', name: 'Analyst' }], [link, makeRound(1)]);
    assert.equal(placement.rounds[0].assessmentId, 'shared');
    assert.equal(placement.rounds[0].question, undefined);
    assert.equal(hasType({ placement }, 'oa'), false);
    assert.equal(hasType({ placement }, 'interview'), true);
});

test('common and custom stages get an editable type', () => {
    assert.equal(stageType('AI Interview'), 'interview');
    assert.equal(stageType('Online Assessment'), 'oa');
    assert.equal(stageType('Group Discussion'), 'others');
});
