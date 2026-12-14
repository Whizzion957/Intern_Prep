if (process.env.NODE_ENV !== 'test') require('dotenv').config();
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const connectDB = require('./config/db');
const { initRedis } = require('./config/redis');

// Import routes
const authRoutes = require('./routes/authRoutes');
const companyRoutes = require('./routes/companyRoutes');
const questionRoutes = require('./routes/questionRoutes');
const resourceRoutes = require('./routes/resourceRoutes');
const adminRoutes = require('./routes/adminRoutes');
const backupRoutes = require('./routes/backupRoutes');
const logRoutes = require('./routes/logRoutes');
const publicRoutes = require('./routes/publicRoutes');

const app = express();

if (process.env.VERCEL === '1') app.set('trust proxy', 1);
// ===========================================
// SECURITY MIDDLEWARE
// ===========================================

// Helmet - Sets various HTTP headers for security
app.use(helmet());

// Response compression - Reduces response size for faster transfers
app.use(compression());

// CORS configuration
app.use(
    cors({
        origin: process.env.CLIENT_URL || 'http://localhost:5173',
        credentials: true,
    })
);

// Body parser - increased limit for rich text content
app.use(express.json({ limit: '4mb' }));
app.use(express.urlencoded({ extended: true, limit: '4mb' }));
app.use(cookieParser());

// NoSQL Injection Protection - Custom sanitizer for req.body
// Removes keys starting with $ or containing . to prevent MongoDB injection
const sanitizeObject = (obj) => {
    if (!obj || typeof obj !== 'object') return obj;
    for (const key of Object.keys(obj)) {
        if (key.startsWith('$') || key.includes('.')) {
            delete obj[key];
        } else if (typeof obj[key] === 'object') {
            sanitizeObject(obj[key]);
        }
    }
    return obj;
};
app.use((req, res, next) => {
    if (req.body) sanitizeObject(req.body);
    next();
});

// ===========================================
// API RATE LIMITING (DDoS Protection)
// ===========================================

// General API rate limit - 200 requests per 15 minutes
const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 200,
    keyGenerator(req) {
        const header = req.headers.authorization;
        const token = header?.startsWith('Bearer ') ? header.slice(7) : req.cookies?.token;
        if (token) {
            try {
                const { id } = jwt.verify(token, process.env.JWT_SECRET);
                if (id) return 'user:' + id;
            } catch { /* Invalid sessions share the anonymous IP quota. */ }
        }
        return rateLimit.ipKeyGenerator(req.ip);
    },
    message: {
        error: 'Too many requests',
        message: 'You have exceeded the rate limit. Please try again in 15 minutes.',
    },
    standardHeaders: true,
    legacyHeaders: false,
});

// Stricter auth rate limit - 50 requests per 15 minutes (prevent brute force)
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 50,
    message: {
        error: 'Too many login attempts',
        message: 'Please try again in 15 minutes.',
    },
    standardHeaders: true,
    legacyHeaders: false,
});

// Apply rate limiters
app.use('/api', apiLimiter);
app.use(['/api/auth/google', '/api/auth/channeli/start'], authLimiter);

// ===========================================
// ROUTES
// ===========================================

if (process.env.NODE_ENV !== 'test') {
    initRedis();
    let connecting;
    app.use('/api', async (req, res, next) => {
        // Without either credential the normal auth guard returns 401 without a database read.
        if (req.path === '/auth/me' && !req.headers.authorization && !req.cookies?.token) return next();
        if (mongoose.connection.readyState === 1) return next();
        try {
            connecting ??= connectDB().finally(() => { connecting = null; });
            await connecting;
            next();
        } catch {
            res.status(503).json({ message: 'Database unavailable' });
        }
    });
}

app.use('/api/auth', authRoutes);
app.use('/api/companies', companyRoutes);
app.use('/api/reports', require('./routes/reportRoutes'));
app.use('/api/questions', questionRoutes);
app.use('/api/assessments', require('./routes/assessmentRoutes'));
app.use('/api/resources', resourceRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/backup', backupRoutes);
app.use('/api/logs', logRoutes);
app.use('/api/public', publicRoutes);

// Health check
app.get('/api/health', (req, res) => {
    if (mongoose.connection.readyState !== 1) return res.status(503).json({ status: 'unavailable' });
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Error handling middleware
app.use((err, req, res, next) => {
    if (err.status === 413 || err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({ message: 'Upload or submission exceeds 4 MB.' });
    }
    if (err.type === 'entity.parse.failed') return res.status(400).json({ message: 'Invalid JSON' });
    console.error('API error:', err.name);
    res.status(500).json({
        message: 'Something went wrong!',
        ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
    });
});

// 404 handler
app.use((req, res) => {
    res.status(404).json({ message: 'Route not found' });
});

const PORT = process.env.PORT || 5000;

if (require.main === module && process.env.VERCEL !== '1') app.listen(PORT, () => {
    console.log(`Server running in ${process.env.NODE_ENV || 'development'} mode on port ${PORT}`);
});

module.exports = app;
