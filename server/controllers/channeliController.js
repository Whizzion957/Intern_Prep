const { createHash, randomBytes } = require('node:crypto');
const jwt = require('jsonwebtoken');
const OAuthState = require('../models/OAuthState');
const User = require('../models/User');
const channeli = require('../services/channeliAuth');
const { checkAccess, departmentName, parseIitrEmail, PLACEHOLDER_EMAIL } = require('../services/accessControl');
const { generateToken, sessionCookieOptions, withUserWriteRetry } = require('../services/authSession');
const { logAuth } = require('../services/activityLogger');

const STATE_COOKIE = 'channeli_state';
const STATE_LIFETIME_MS = 10 * 60 * 1000;
const STATE_COOKIE_PATH = '/api/auth';
const stateCookieOptions = () => ({ ...sessionCookieOptions(), path: STATE_COOKIE_PATH });
const digest = (state) => createHash('sha256').update(state).digest('hex');
const frontendOrigin = () => new URL(process.env.CLIENT_URL || 'http://localhost:5173').origin;

function getReturnPath(value) {
    if (typeof value !== 'string' || value.length > 2048 || !value.startsWith('/') ||
        value.startsWith('//') || value.includes('\\') || /[\u0000-\u001f\u007f]/.test(value)) return '/';

    const url = new URL(value, frontendOrigin());
    if (url.origin !== frontendOrigin() || url.pathname.startsWith('//') ||
        /^\/(?:api(?:\/|$)|login(?:\/|$)|beta-restricted(?:\/|$))/i.test(url.pathname)) return '/';
    return `${url.pathname}${url.search}${url.hash}`;
}

function redirectToLogin(res, error, next = '/') {
    const url = new URL('/login', frontendOrigin());
    url.searchParams.set('channeliError', error);
    if (next !== '/') url.searchParams.set('next', next);
    return res.redirect(url.href);
}

function redirectAccessDenied(res, access) {
    const url = new URL('/beta-restricted', frontendOrigin());
    url.searchParams.set('reason', access.reason);
    if (access.department) url.searchParams.set('branch', access.department);
    if (access.year) url.searchParams.set('year', String(access.year));
    return res.redirect(url.href);
}

const startChanneli = async (req, res) => {
    const returnTo = getReturnPath(req.query.next);
    const config = channeli.getConfig();
    res.set('Cache-Control', 'no-store');
    if (!config) return redirectToLogin(res, 'unavailable', returnTo);

    try {
        const state = randomBytes(32).toString('base64url');
        await OAuthState.create({ _id: digest(state), returnTo, expiresAt: new Date(Date.now() + STATE_LIFETIME_MS) });
        res.cookie(STATE_COOKIE, state, { ...stateCookieOptions(), maxAge: STATE_LIFETIME_MS });
        return res.redirect(channeli.authorizationUrl(config, state));
    } catch (error) {
        console.error('Could not start Channel-i sign-in:', error.name);
        return redirectToLogin(res, 'unavailable', returnTo);
    }
};

async function findOrCreateChanneliUser(profile, parsed) {
    const [emailMatches, enrollmentMatch] = await Promise.all([
        User.find({ email: parsed.email }).limit(2),
        User.findOne({ enrollmentNumber: profile.enrollmentNumber }),
    ]);
    const [emailMatch] = emailMatches;
    if (emailMatches.length > 1 ||
        (emailMatch?.enrollmentNumber && emailMatch.enrollmentNumber !== profile.enrollmentNumber) ||
        (emailMatch && enrollmentMatch && !emailMatch._id.equals(enrollmentMatch._id)) ||
        (enrollmentMatch && enrollmentMatch.email !== parsed.email && !PLACEHOLDER_EMAIL.test(enrollmentMatch.email || ''))) {
        return { conflict: true };
    }

    const user = emailMatch || enrollmentMatch;
    const access = await checkAccess({ email: parsed.email, enrollmentNumber: profile.enrollmentNumber }, user?.role);
    if (!access.allowed) return { access };

    if (user) {
        if (user.email !== parsed.email) user.signupEmail = parsed.email;
        user.email = parsed.email;
        user.department = parsed.department;
        user.enrollmentNumber = profile.enrollmentNumber;
        user.enrollmentSource = 'channeli';
        if (profile.fullName && !user.fullName) user.fullName = profile.fullName;
        if (profile.displayPicture && !user.displayPicture) user.displayPicture = profile.displayPicture;
        if (!user.branch || user.branch === 'Unknown') user.branch = profile.branch || departmentName(parsed.department);
        await user.save();
        return { user };
    }

    return { user: await User.create({
        email: parsed.email,
        signupEmail: parsed.email,
        department: parsed.department,
        enrollmentNumber: profile.enrollmentNumber,
        enrollmentSource: 'channeli',
        fullName: profile.fullName || parsed.email,
        displayPicture: profile.displayPicture,
        branch: profile.branch || departmentName(parsed.department),
    }) };
}

const channeliCallback = async (req, res) => {
    let returnTo = '/';
    res.set('Cache-Control', 'no-store');
    const { state, code } = req.query;
    if (typeof state !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(state) || state !== req.cookies[STATE_COOKIE]) {
        return redirectToLogin(res, 'expired');
    }

    res.clearCookie(STATE_COOKIE, stateCookieOptions());
    let stage = 'state';
    try {
        const pending = await OAuthState.findOneAndDelete({ _id: digest(state), expiresAt: { $gt: new Date() } });
        if (!pending) return redirectToLogin(res, 'expired');
        returnTo = getReturnPath(pending.returnTo);

        if (req.query.error || typeof code !== 'string' || !code) return redirectToLogin(res, 'cancelled', returnTo);
        const config = channeli.getConfig();
        if (!config) return redirectToLogin(res, 'unavailable', returnTo);

        const profile = await channeli.fetchProfile(config, code, step => { stage = step; });
        const parsed = parseIitrEmail(profile.email);
        if (!parsed || !/^\d{6,10}$/.test(profile.enrollmentNumber)) {
            await logAuth(null, 'LOGIN', req, false);
            return redirectAccessDenied(res, { reason: 'not_iitr' });
        }

        stage = 'account';
        const result = await withUserWriteRetry(() => findOrCreateChanneliUser(profile, parsed));
        if (result.conflict || result.access) {
            await logAuth({ fullName: profile.fullName || parsed.email }, 'LOGIN', req, false);
            if (result.conflict) return redirectToLogin(res, 'conflict', returnTo);
            return redirectAccessDenied(res, result.access);
        }

        stage = 'session';
        const token = generateToken(result.user._id);
        await logAuth(result.user, 'LOGIN', req);
        res.cookie('token', token, {
            ...sessionCookieOptions(),
            expires: new Date(jwt.decode(token).exp * 1000),
        });
        return res.redirect(new URL(returnTo, frontendOrigin()).href);
    } catch (error) {
        // Never log Axios config, response bodies, authorization codes or user details.
        const reason = error.response?.data?.error;
        const known = ['invalid_client', 'invalid_grant', 'invalid_request', 'invalid_scope', 'unauthorized_client'];
        console.error('Channel-i sign-in failed:', {
            stage, status: error.response?.status, code: error.code || error.name,
            reason: known.includes(reason) ? reason : undefined,
        });
        if (stage === 'exchange' || stage === 'profile') {
            if (['ETIMEDOUT', 'ECONNABORTED'].includes(error.code)) return redirectToLogin(res, 'timeout', returnTo);
            if (reason === 'invalid_grant') return redirectToLogin(res, 'expired', returnTo);
            if (reason === 'invalid_client') return redirectToLogin(res, 'configuration', returnTo);
        }
        return redirectToLogin(res, stage, returnTo);
    }
};

module.exports = { startChanneli, channeliCallback };
