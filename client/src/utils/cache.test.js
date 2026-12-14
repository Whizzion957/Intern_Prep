import test from 'node:test';
import assert from 'node:assert/strict';
import { invalidateWrite, queryClient } from '../services/cache.js';

test('track and user caches remain separate, and OA writes refresh related data', () => {
    const keys = [
        ['questions', 'alex', 'internship'], ['questions', 'alex', 'placement'],
        ['questions', 'sam', 'placement'], ['dashboard-submissions', 'sam', 'placement'],
        ['assessments', 'list'], ['question', 'sam', 'example'], ['submissions', 'sam'],
    ];
    try {
        keys.forEach((key, index) => queryClient.setQueryData(key, index));
        invalidateWrite({ method: 'post', url: '/questions/example/visit' });
        keys.forEach((key, index) => {
            assert.equal(queryClient.getQueryData(key), index);
            assert.equal(queryClient.getQueryState(key).isInvalidated, false);
        });
        invalidateWrite({ method: 'post', url: '/assessments/example/items' });
        for (const key of keys) assert.equal(queryClient.getQueryState(key).isInvalidated, true);
    } finally {
        queryClient.clear();
    }
});

test('company logos refresh cards, resource edits refresh lists and categories', () => {
    try {
        for (const key of ['company', 'company-catalogue', 'dashboard-question-summary', 'resources']) {
            queryClient.setQueryData([key], {});
        }
        invalidateWrite({ method: 'put', url: '/companies/example/logo' });
        for (const key of ['company', 'company-catalogue', 'dashboard-question-summary']) {
            assert.equal(queryClient.getQueryState([key]).isInvalidated, true);
        }
        assert.equal(queryClient.getQueryState(['resources']).isInvalidated, false);
        invalidateWrite({ method: 'delete', url: '/resources/example' });
        assert.equal(queryClient.getQueryState(['resources']).isInvalidated, true);
    } finally {
        queryClient.clear();
    }
});
