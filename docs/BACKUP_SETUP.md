# MongoDB backups

## Configuration

Set MONGODB_URI to the application database and BACKUP_MONGO_URI to a separate database with restricted access. Give the backup account permission to create indexes and read, insert and delete backup records. Set CRON_SECRET to an independent random secret in the Vercel production environment and redeploy after changes.

The root vercel.json schedules GET /api/backup/daily at 02:00 UTC and GET /api/backup/monthly at 03:00 UTC on day one of each month. These routes require the cron bearer secret. Superadmins can use POST on the same paths to run the job manually. Check the deployment's scheduled jobs and logs after promotion. See [Vercel cron management](https://vercel.com/docs/cron-jobs/manage-cron-jobs).

GET /api/backup/status shows configuration flags. GET /api/backup/list returns dates, IDs and collection counts. Both require a superadmin session. Verify the first daily and monthly runs. Monitor storage capacity and function timeouts.

## Before release

Pause writes for a consistent copy across collections. From server, run npm run backup:release with the intended environment or server/.env. Record the returned ID and check the counts. Release backups are retained until manually removed. Successful daily and monthly runs remove backups of the same type older than 10 and 365 days respectively.

Version 2 stores batches in backupChunks and publishes a backups manifest when complete. It includes users, companies, company tips, questions including shared OAs, participation, solutions, reports, resources, access settings and activity logs. External image files, indexes, environment variables and temporary OAuth states are excluded. Scheduled copies read collections sequentially, so use database snapshots if you require point-in-time recovery during active writes.

## Restore rehearsal

From server, supply BACKUP_MONGO_URI, RESTORE_MONGO_URI and BACKUP_ID through the environment. RESTORE_MONGO_URI must point to a **fresh, disposable database**. Never clear the live database to test a restore.

```js
const { restoreBackup } = require('./services/backup');
const { BACKUP_MONGO_URI, RESTORE_MONGO_URI, BACKUP_ID } = process.env;
restoreBackup(BACKUP_MONGO_URI, RESTORE_MONGO_URI, BACKUP_ID)
    .then(console.log)
    .catch(error => { console.error(error.name); process.exitCode = 1; });
```

If a restore fails, discard that target. Compare the restored counts with the manifest. Start an isolated application against the restored copy to rebuild model indexes and verify sample records and ownership before considering a cutover. Legacy backups restore only the collections originally saved, with tips mapped to companytips.
