const router = require('express').Router();
const { protect, admin } = require('../middleware/auth');
const { createRateLimiter } = require('../middleware/rateLimiter');
const reports = require('../controllers/reportController');

router.use(protect);
router.post('/', createRateLimiter('reports'), reports.create);
router.get('/mine', reports.mine);
router.get('/pending', admin, reports.pending);
router.get('/', admin, reports.inbox);
router.get('/:id', reports.detail);
router.patch('/:id', admin, reports.update);

router.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    console.error('Report request failed:', error.name);
    res.status(500).json({ message: 'Could not process the report. Please try again.' });
});

module.exports = router;
