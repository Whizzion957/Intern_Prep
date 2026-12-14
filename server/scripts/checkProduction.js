// Validate the supplied deployment environment without printing credentials or contacting services.
const env = process.env;
const errors = [];
const required = [
    'MONGODB_URI', 'BACKUP_MONGO_URI', 'REDIS_URL', 'CRON_SECRET', 'JWT_SECRET',
    'GOOGLE_CLIENT_ID', 'VITE_GOOGLE_CLIENT_ID', 'CHANNELI_CLIENT_ID', 'CHANNELI_CLIENT_SECRET',
    'CHANNELI_REDIRECT_URI', 'CLIENT_URL', 'IMGBB_API_KEY',
];
for (const key of required) {
    if (!env[key]?.trim()) errors.push('Missing ' + key);
}
if (process.versions.node.split('.')[0] !== '22') errors.push('Use Node.js 22');
if (env.MONGODB_URI === env.BACKUP_MONGO_URI) errors.push('Use a separate backup database');
if (env.GOOGLE_CLIENT_ID !== env.VITE_GOOGLE_CLIENT_ID) errors.push('Google client IDs differ');
if (env.VITE_API_URL && env.VITE_API_URL !== '/api') errors.push('Use /api for the same-origin deployment');
if (env.JWT_SECRET === env.CRON_SECRET) errors.push('Use different JWT and cron secrets');
try {
    const site = new URL(env.CLIENT_URL);
    const callback = new URL(env.CHANNELI_REDIRECT_URI);
    if (site.protocol !== 'https:' || site.origin !== env.CLIENT_URL || site.hostname === 'localhost') {
        errors.push('CLIENT_URL must be the deployed HTTPS origin');
    }
    if (callback.origin !== site.origin || !['/api/auth/callback', '/api/auth/channeli/callback'].includes(callback.pathname)
        || callback.search || callback.hash) errors.push('Check CHANNELI_REDIRECT_URI');
} catch {
    errors.push('Invalid client or callback URL');
}
if (errors.length) {
    console.error(errors.join('\n'));
    process.exitCode = 1;
} else {
    console.log('Production configuration checks passed. Provider and database connectivity still need verification.');
}
