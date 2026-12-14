// Dry run by default. Use --apply after reviewing a staging run.
if (require.main === module) require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const Question = require('../models/Question');
const { questionPreview } = require('../services/questionPreview');

async function backfill(apply = false) {
    let scanned = 0, updated = 0;
    const missing = { previewText: { $exists: false } };
    const cursor = Question.collection.find(missing, {
        projection: { question: 1, 'assessment.items.body': 1, 'placement.rounds.question': 1, updatedAt: 1 },
    });
    for await (const doc of cursor) {
        scanned++;
        const previewText = questionPreview(doc);
        if (!apply) continue;
        const result = await Question.collection.updateOne(
            { _id: doc._id, ...missing, updatedAt: doc.updatedAt ?? null },
            { $set: { previewText } },
        );
        updated += result.modifiedCount;
    }
    return { scanned, updated };
}

if (require.main === module) {
    const apply = process.argv.includes('--apply');
    mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, autoCreate: false })
        .then(() => backfill(apply))
        .then(result => console.log({ apply, ...result }))
        .catch(error => {
            console.error('Preview backfill failed', error.name);
            process.exitCode = 1;
        }).finally(() => mongoose.disconnect());
}

module.exports = backfill;
