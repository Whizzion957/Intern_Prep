/**
 * Backup Routes
 * 
 * API endpoints for the backup system.
 * These should be protected and only accessible via:
 * - Vercel Cron (with CRON_SECRET)
 * - Superadmin users
 */

const express = require('express');
const router = express.Router();
const { runBackup, listBackups } = require('../services/backup');
const { protect } = require('../middleware/auth');

// Environment variables for backup
const SOURCE_URI = process.env.MONGODB_URI || process.env.MONGO_URI;
const BACKUP_URI = process.env.BACKUP_MONGO_URI;
const CRON_SECRET = process.env.CRON_SECRET;
function authorized(header) {
    if (!CRON_SECRET?.trim() || !header) return false;
    const expected = Buffer.from('Bearer ' + CRON_SECRET);
    const actual = Buffer.from(header);
    return actual.length === expected.length && require('node:crypto').timingSafeEqual(actual, expected);
}

/**
 * Verify cron secret for automated jobs
 */
const verifyCronSecret = (req, res, next) => {
    const authHeader = req.headers.authorization;

    // Check for cron secret
    if (authorized(authHeader)) {
        return next();
    }

    // Otherwise require superadmin auth
    return protect(req, res, () => {
        if (req.user?.role !== 'superadmin') {
            return res.status(403).json({ message: 'Superadmin access required' });
        }
        next();
    });
};

// Only manual POST requests may authenticate with a superadmin session.
for (const type of ['daily', 'monthly']) {
    async function execute(req, res) {
        res.set('Cache-Control', 'no-store');
        if (!SOURCE_URI || !BACKUP_URI) return res.status(503).json({ message: 'Backup not configured' });
        try {
            const result = await runBackup(SOURCE_URI, BACKUP_URI, type);
            res.json({ success: true, message: result.skipped ? 'Backup already exists' : 'Backup completed', ...result });
        } catch (error) {
            console.error('Backup failed', type, error.name);
            res.status(500).json({ message: 'Backup operation failed' });
        }
    }

    router.get('/' + type, (req, res) => {
        if (req.method !== 'GET' || !authorized(req.headers.authorization)) return res.sendStatus(401);
        return execute(req, res);
    });
    router.post('/' + type, verifyCronSecret, execute);
}

/**
 * @route   GET /api/backup/list
 * @desc    List all backups
 * @access  Superadmin only
 */
router.get('/list', protect, async (req, res) => {
    try {
        if (req.user?.role !== 'superadmin') {
            return res.status(403).json({ message: 'Superadmin access required' });
        }

        if (!BACKUP_URI) {
            return res.status(500).json({
                error: 'Backup not configured',
                message: 'BACKUP_MONGO_URI environment variable is not set'
            });
        }

        const backups = await listBackups(BACKUP_URI);

        res.json({
            count: backups.length,
            backups: backups.map(b => ({
                id: b._id,
                type: b.type,
                date: b.date,
                month: b.month,
                createdAt: b.createdAt,
                stats: b.stats,
            })),
        });
    } catch (error) {
        console.error('List backups error:', error.name);
        res.status(500).json({
            error: 'Failed to list backups',
            message: 'Backup operation failed'
        });
    }
});

/**
 * @route   GET /api/backup/status
 * @desc    Get backup system status
 * @access  Superadmin only
 */
router.get('/status', protect, async (req, res) => {
    try {
        if (req.user?.role !== 'superadmin') {
            return res.status(403).json({ message: 'Superadmin access required' });
        }

        res.json({
            configured: !!BACKUP_URI,
            sourceConfigured: !!SOURCE_URI,
            cronSecretConfigured: !!CRON_SECRET?.trim(),
        });
    } catch (error) {
        res.status(500).json({ error: 'Backup operation failed' });
    }
});

/**
 * @route   GET /api/backup/ping
 * @desc    Keep-warm endpoint for cron job (prevents cold starts)
 * @access  Public (but requires cron secret for full response)
 */
router.get('/ping', (req, res) => {
    const authHeader = req.headers.authorization;
    const isAuthorized = authorized(authHeader);

    res.json({
        status: 'ok',
        warm: true,
        timestamp: new Date().toISOString(),
        ...(isAuthorized && { message: 'Authenticated ping - server kept warm' }),
    });
});

module.exports = router;
