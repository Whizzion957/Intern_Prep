require('dotenv').config({ quiet: true });
const { runBackup } = require('../services/backup');

runBackup(process.env.MONGODB_URI, process.env.BACKUP_MONGO_URI, 'release')
    .then(result => console.log('Release backup saved', result.id.toString(), result.stats))
    .catch(error => {
        console.error('Release backup failed. Check database settings and permissions.', error.name);
        process.exitCode = 1;
    });
