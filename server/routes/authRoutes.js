const express = require('express');
const router = express.Router();
const { googleLogin, getMe, logout } = require('../controllers/authController');
const { startChanneli, channeliCallback } = require('../controllers/channeliController');
const { protect } = require('../middleware/auth');

router.post('/google', googleLogin);
router.get('/channeli/start', startChanneli);
router.get('/channeli/callback', channeliCallback);
// Existing Channel-i registrations can use the original callback URL.
router.get('/callback', channeliCallback);
router.get('/me', protect, getMe);
router.post('/logout', protect, logout);

module.exports = router;
