const jwt = require('jsonwebtoken');

const generateToken = (id) => jwt.sign({ id }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
});

const sessionCookieOptions = () => ({
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
});

const clearSessionCookie = (res) => res.clearCookie('token', sessionCookieOptions());

async function withUserWriteRetry(write) {
    try {
        return await write();
    } catch (error) {
        if (error.code !== 11000 && error.name !== 'DocumentNotFoundError') throw error;
        return write();
    }
}

module.exports = { generateToken, sessionCookieOptions, clearSessionCookie, withUserWriteRetry };
