const test = require('node:test');
const assert = require('node:assert/strict');
const { questionPreview, previewText } = require('./questionPreview');

test('card text preserves word boundaries, entities, inline text and code', () => {
    assert.equal(previewText('<p>Ma&#39;am&nbsp;asked</p><div>about <b>proj</b>ects</div>'), "Ma'am asked about projects");
    assert.equal(previewText('<pre>a &lt; b\n&amp;&amp; b &gt; 1</pre><br>End'), 'a < b && b > 1 End');
    assert.equal(previewText('<script>ignored()</script><style>ignored</style><img src="data:image/png,1234">'), '');
    assert.equal(previewText('word '.repeat(60)).split(' ').length, 25);
});

test('preview selection handles linked assessments, personal rounds and OA contributions', () => {
    const placement = { rounds: [{ assessmentId: 'example' }, { question: '<p>Explain recursion</p>' }] };
    assert.equal(questionPreview({ placement }), 'Explain recursion');
    assert.equal(questionPreview({ placement, assessment: { items: [{ body: 'Shared problem' }] } }), 'Shared problem');
    assert.equal(questionPreview({ placement, question: 'Legacy' }), 'Legacy');
    assert.equal(questionPreview({}), '');
});
