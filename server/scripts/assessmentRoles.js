const mongoose = require('mongoose');
const { isDeepStrictEqual } = require('node:util');
const { experienceRoles, confirmationKeys } = require('../services/assessments');

async function cleanup(db, apply = false) {
    const questions = db.collection('questions');
    const confirmations = db.collection('assessmentparticipations');
    const stats = { applied: apply, cardsChanged: 0, confirmationsUpdated: 0, confirmationsRemoved: 0 };
    const cards = questions.find({ track: 'placement', assessment: { $exists: true } }, {
        projection: { updatedAt: 1, placement: 1, 'assessment.legacyRoleKeys': 1, 'assessment.items.roleKeys': 1 },
    });
    for await (const card of cards) {
        const changes = experienceRoles(card);
        const allowed = changes['placement.rounds.0.roleKeys'];
        if (!isDeepStrictEqual(card.placement.roles, changes['placement.roles']) ||
            !isDeepStrictEqual(card.placement.rounds[0].roleKeys, allowed) ||
            !isDeepStrictEqual(card.assessment.legacyRoleKeys ?? [], changes['assessment.legacyRoleKeys'])) {
            stats.cardsChanged++;
            if (apply) {
                const result = await questions.updateOne({ _id: card._id, updatedAt: card.updatedAt },
                    { $set: changes, $currentDate: { updatedAt: true } });
                if (!result.matchedCount) throw new Error('OA changed during cleanup. Run again.');
            }
        }
        for await (const entry of confirmations.find({ assessment: card._id })) {
            const roleKeys = confirmationKeys(entry, allowed);
            const filter = { _id: entry._id, updatedAt: entry.updatedAt };
            // A legacy confirmation without disclosed results has no reliable role.
            // Preserve that attendance without guessing a role.
            if (!allowed.length || (entry.roleKeys?.length && !roleKeys.length)) {
                stats.confirmationsRemoved++;
                if (apply) await confirmations.deleteOne(filter);
            } else if ('results' in entry || !isDeepStrictEqual(roleKeys, entry.roleKeys)) {
                stats.confirmationsUpdated++;
                if (apply) await confirmations.updateOne(filter, {
                    $set: { roleKeys }, $unset: { results: 1 }, $currentDate: { updatedAt: true },
                });
            }
        }
    }
    return stats;
}

if (require.main === module) {
    require('dotenv').config();
    mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, autoCreate: false })
        .then(() => cleanup(mongoose.connection.db, process.argv.includes('--apply')))
        .then(console.log)
        .catch(error => { console.error(error.message); process.exitCode = 1; })
        .finally(() => mongoose.disconnect());
}

module.exports = cleanup;
