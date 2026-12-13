const { MongoClient, ObjectId, BSON } = require('mongoose').mongo;

// OAuth state is short lived and must never be replayed after a restore.
const COLLECTIONS_TO_BACKUP = [
    'users', 'questions', 'companies', 'companytips', 'resources', 'reports',
    'assessmentparticipations', 'assessmentsolutions', 'accesssettings', 'activitylogs',
];

async function withDatabase(uri, operation) {
    if (!uri) throw new Error('Database URI missing');
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
    try {
        return await operation(client.db());
    } finally {
        await client.close();
    }
}

async function runBackup(sourceUri, backupUri, type = 'daily') {
    if (!['daily', 'monthly', 'release'].includes(type)) throw new Error('Unknown backup type');
    if (sourceUri === backupUri) throw new Error('Use a separate backup database');
    return withDatabase(backupUri, async db => {
        const backups = db.collection('backups');
        const chunks = db.collection('backupChunks');
        const createdAt = new Date();
        const date = createdAt.toISOString().slice(0, 10);
        const month = date.slice(0, 7);
        const identifier = type === 'daily' ? date : month;
        const period = type === 'release' ? undefined : type + '-' + identifier;
        if (period && await backups.findOne({ period })) return { skipped: true, identifier };
        await backups.createIndex({ period: 1 }, { unique: true, sparse: true });
        await chunks.createIndex({ backupId: 1, sequence: 1 }, { unique: true });

        const backupId = new ObjectId();
        const stats = {};
        let sequence = 0;
        try {
            await withDatabase(sourceUri, async source => {
                if (!await source.collection('users').findOne({}, { projection: { _id: 1 } })) {
                    throw new Error('No users found. Verify source database');
                }
                for (const name of COLLECTIONS_TO_BACKUP) {
                    stats[name] = 0;
                    let docs = [], bytes = 0;
                    async function flush() {
                        if (!docs.length) return;
                        await chunks.insertOne({ backupId, sequence: sequence++, name, docs });
                        stats[name] += docs.length;
                        docs = [];
                        bytes = 0;
                    }
                    for await (const doc of source.collection(name).find()) {
                        const size = BSON.calculateObjectSize(doc);
                        if (bytes + size > 4 * 1024 * 1024) await flush();
                        docs.push(doc);
                        bytes += size + 16;
                    }
                    await flush();
                }
            });
            // Publish only after all reads and writes succeed.
            await backups.insertOne({
                _id: backupId, version: 2, type, createdAt, date, month, stats,
                chunkCount: sequence, collections: COLLECTIONS_TO_BACKUP, ...(period && { period }),
            });
        } catch (error) {
            // A lost acknowledgement can mean the manifest was actually committed.
            if (!await backups.findOne({ _id: backupId })) await chunks.deleteMany({ backupId });
            throw error;
        }
        if (period) {
            const days = type === 'daily' ? 10 : 365;
            const cutoff = new Date(createdAt.getTime() - days * 86400000);
            for await (const old of backups.find({ type, createdAt: { $lt: cutoff } }, { projection: { _id: 1 } })) {
                await backups.deleteOne({ _id: old._id });
                await chunks.deleteMany({ backupId: old._id });
            }
        }
        return { success: true, id: backupId, type, date, stats };
    });
}

function listBackups(uri) {
    return withDatabase(uri, db => db.collection('backups').find({}, { projection: { data: 0 } })
        .sort({ createdAt: -1 }).toArray());
}

async function restoreBackup(backupUri, targetUri, id) {
    return withDatabase(backupUri, async db => {
        const backupId = new ObjectId(id);
        const backup = await db.collection('backups').findOne({ _id: backupId });
        if (!backup) throw new Error('Backup not found');
        return withDatabase(targetUri, async target => {
            if (await target.listCollections({}, { nameOnly: true }).hasNext()) throw new Error('Restore requires a fresh database');
            const source = backup.version === 2
                ? db.collection('backupChunks').find({ backupId }).sort({ sequence: 1 })
                : Object.entries(backup.data).map(([name, docs]) => ({ name, docs }));
            const restored = Object.fromEntries(Object.keys(backup.stats).map(name => [name, 0]));
            let count = 0;
            for await (const { name, docs, sequence } of source) {
                const destination = name === 'tips' ? 'companytips' : name;
                if (!COLLECTIONS_TO_BACKUP.includes(destination) || !Object.hasOwn(restored, name) ||
                    (backup.version === 2 && sequence !== count)) throw new Error('Invalid backup chunk');
                if (docs.length) await target.collection(destination).insertMany(docs);
                restored[name] += docs.length;
                count++;
            }
            if ((backup.version === 2 && count !== backup.chunkCount) ||
                Object.keys(restored).some(name => restored[name] !== backup.stats[name])) {
                throw new Error('Incomplete restore. Discard the target database');
            }
            return { success: true, restored };
        });
    });
}

module.exports = { runBackup, listBackups, restoreBackup, COLLECTIONS_TO_BACKUP };
