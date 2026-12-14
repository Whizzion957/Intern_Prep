const mongoose = require('mongoose');
const Question = require('../models/Question');

async function migrate(collection, apply = false) {
    const scope = { track: 'placement', assessment: { $exists: true } };
    const cards = await collection.find(scope, { projection: {
        company: 1, 'placement.season': 1, 'placement.rounds.year': 1,
        'assessment.year': 1, 'assessment.items.year': 1,
    } }).toArray();
    const seen = new Set();
    const updates = [];
    for (const card of cards) {
        const year = card.assessment.year ?? card.placement.rounds[0]?.year ?? card.placement.season;
        const key = [card.company, card.placement.season, year].join('/');
        if (!Number.isInteger(year) || seen.has(key) || card.assessment.items.some(i => i.year != null && i.year !== year)) {
            throw new Error('Resolve mixed or duplicate assessment years before migrating card ' + card._id);
        }
        seen.add(key);
        if (card.assessment.year == null) updates.push({ updateOne: {
            filter: { _id: card._id, 'assessment.year': null }, update: { $set: { 'assessment.year': year } },
        } });
    }
    const indexes = await collection.indexes();
    const obsolete = indexes.filter(index => index.unique && (
        (index.name === 'company_1_placement.season_1' && index.partialFilterExpression?.assessment?.$exists) ||
        (index.name === 'company_1_year_1_assessment.slug_1' && index.partialFilterExpression?.['assessment.slug']?.$exists)
    ));
    if (apply) {
        if (updates.length) await collection.bulkWrite(updates);
        const [keys, options] = Question.schema.indexes().find(([keys]) => keys['assessment.year']);
        await collection.createIndex(keys, options);
        for (const index of obsolete) await collection.dropIndex(index.name);
    }
    return { applied: apply, cards: cards.length, backfills: updates.length, obsolete: obsolete.map(i => i.name) };
}

if (require.main === module) {
    require('dotenv').config();
    mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, autoCreate: false })
        .then(() => migrate(Question.collection, process.argv.includes('--apply')))
        .then(console.log)
        .catch(error => { console.error(error.message); process.exitCode = 1; })
        .finally(() => mongoose.disconnect());
}
module.exports = migrate;
