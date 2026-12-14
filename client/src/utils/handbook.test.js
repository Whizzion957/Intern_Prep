import test from 'node:test';
import assert from 'node:assert/strict';
import { documentFor } from '../handbook/document.js';

test('internship perks render as PDF lists outside the compensation table', () => {
    const perks = [{ tag: 'ul', children: [
        { tag: 'li', children: ['Meals'] },
        { tag: 'li', children: [{ tag: 'strong', children: ['Travel support'] }] },
    ] }];
    const row = { type: 'role', role: 'intern', section: 'Internships',
        details: { roleName: 'Intern', totalStipend: 60000, perks } };
    const build = pay => documentFor({
        groups: [{ name: 'Example', category: 'Software', rows: [row] }],
        options: { title: 'Handbook', pay }, images: {}, branches: {},
    }).content;
    const content = build(true);
    const index = content.findIndex(node => node.text === 'PERKS');
    assert.equal(content[index - 1].table.body[0][0].text, 'Internship compensation');
    const list = content[index + 1].ul;
    assert.equal(list.length, 2);
    assert.equal(list[1].stack[0].text[0].bold, true);
    assert.ok(!JSON.stringify(content).includes('"tag":"ul"'));
    assert.ok(!build(false).some(node => node.ul));
});

test('filtered handbook numbers experiences per company and preserves the website reference', () => {
    const chapter = (name, numbers) => ({
        name, category: 'Software', rows: numbers.map(number => ({
            kind: 'question', track: 'internship', section: 'Internships', year: 2025,
            title: 'Interview', number, suggestions: [],
        })),
    });
    const { content } = documentFor({
        groups: [chapter('Google', [1, 2, 6]), chapter('Microsoft', [9])],
        options: { title: 'Internships', cover: true }, images: {}, branches: {},
    });
    const cover = content.filter(node => node.fontSize === 37 || node.fontSize === 14);
    assert.deepEqual(cover.map(node => node.text).filter(Boolean), ['Internships  ·  2025']);
    const headings = content.filter(node => node.style === 'heading');
    assert.deepEqual(headings.map(node => node.text[0].text.split('  ')[0]),
        ['Interview 1', 'Interview 2', 'Interview 3', 'Interview 1']);
    assert.equal(headings[2].text[1].text.trim(), 'cp.iitr #6');
});
