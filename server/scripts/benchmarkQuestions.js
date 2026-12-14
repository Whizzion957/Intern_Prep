// Runs entirely against a disposable MongoDB instance. No application .env is loaded.
process.env.NODE_ENV = 'test';
const { MongoMemoryServer } = require('mongodb-memory-server-core');
const mongoose = require('mongoose');
const { gzipSync } = require('node:zlib');
const assert = require('node:assert/strict');
const { Company } = require('../models/Company');
const User = require('../models/User');
const Question = require('../models/Question');
const { getQuestions } = require('../controllers/questionController');
const { previewText } = require('../services/questionPreview');

async function measure(search, compact) {
    const query = { track: 'internship', limit: 12, search, ...(compact && { view: 'preview' }) };
    const times = [];
    let data;
    for (let run = 0; run < 22; run++) {
        const start = performance.now();
        await getQuestions({ query }, { json: response => { data = response; } });
        if (run >= 2) times.push(performance.now() - start);
    }
    assert.equal(data.pagination.total, search ? 165 : 1500);
    assert.equal(data.questions.length, 12);
    const body = JSON.stringify(data);
    times.sort((a, b) => a - b);
    return {
        search, view: compact ? 'preview' : 'full', medianMs: +((times[9] + times[10]) / 2).toFixed(2),
        p95Ms: +times[18].toFixed(2), bytes: Buffer.byteLength(body), gzipBytes: gzipSync(body).length,
    };
}

async function run() {
    const mongo = await MongoMemoryServer.create({ binary: { version: '7.0.24' } });
    try {
        await mongoose.connect(mongo.getUri('benchmark'));
        await Promise.all([Company.init(), User.init(), Question.init()]);
        const ids = Array.from({ length: 100 }, () => new mongoose.Types.ObjectId());
        await Company.collection.insertMany(ids.map((_id, i) => ({
            _id, name: 'Company ' + i, notes: 'x'.repeat(12000),
        })));
        await User.collection.insertMany(ids.map((_id, i) => ({
            _id, fullName: 'Test ' + i, visitedQuestions: ids,
        })));
        const html = '<p>Test question about data structures</p>'.repeat(40);
        await Question.collection.insertMany(Array.from({ length: 1500 }, (_, i) => ({
            company: ids[i % 100], submittedBy: ids[i % 100], question: html, suggestions: html,
            track: 'internship', year: 2025, createdAt: new Date(i * 1000),
        })));
        const rows = [];
        for (const search of ['', 'Company 1']) {
            rows.push(await measure(search, false), { ...await measure(search, true), view: 'legacy preview' });
        }
        await Question.collection.updateMany({}, { $set: { previewText: previewText(html) } });
        for (const search of ['', 'Company 1']) rows.push(await measure(search, true));
        console.table(rows);
    } finally {
        await mongoose.disconnect();
        await mongo.stop();
    }
}

run().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
