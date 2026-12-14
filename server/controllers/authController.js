const User = require('../models/User');
const { verifyGoogleIdToken } = require('../services/googleAuth');
const {
    PLACEHOLDER_EMAIL,
    parseIitrEmail,
    parseGoogleName,
    departmentName,
    checkAccess,
} = require('../services/accessControl');
const { generateToken, clearSessionCookie, withUserWriteRetry } = require('../services/authSession');
const { logAuth } = require('../services/activityLogger');

const IITR_HOSTED_DOMAIN = /(^|\.)iitr\.ac\.in$/;

async function findOrCreateGoogleUser(payload, parsed) {
    const googleName = parseGoogleName(payload.name);
    // Bind a legacy account once, using an unambiguous verified institutional email.
    // Display names are profile hints only and can never claim an account.
    const [bound, matches] = await Promise.all([
        User.findOne({ googleSubject: payload.sub }),
        User.find({ email: parsed.email }).select('+googleSubject').limit(2),
    ]);
    const [user] = matches;
    if (matches.length > 1 || (bound && !bound._id.equals(user?._id)) ||
        (user?.googleSubject && user.googleSubject !== payload.sub) ||
        (user && PLACEHOLDER_EMAIL.test(user.email) && !user.enrollmentSource)) {
        return { conflict: true };
    }
    const enrollment = {};
    if (!user?.enrollmentNumber && googleName.enrollmentNumber) {
        const owner = await User.findOne({ enrollmentNumber: googleName.enrollmentNumber }).select('email');
        // Keep seeded accounts separate until an admin links the institutional email.
        if (!user && owner && PLACEHOLDER_EMAIL.test(owner.email)) return { conflict: true };
        if (!owner) {
            enrollment.enrollmentNumber = googleName.enrollmentNumber;
            enrollment.enrollmentSource = 'google';
        }
    }
    // Apply the same batch rule on first login and on subsequent requests.
    const enrollmentNumber = enrollment.enrollmentNumber ?? (user?.enrollmentSource ? user.enrollmentNumber : undefined);
    const access = await checkAccess({ email: parsed.email, enrollmentNumber }, user?.role);
    if (!access.allowed) return { access };

    const branch = departmentName(parsed.department);
    if (user) {
        // A concurrent first login must not overwrite an existing provider binding.
        if (!user.googleSubject) user.$where = { googleSubject: null, email: parsed.email };
        if (enrollment.enrollmentNumber) {
            // Retry if an admin filled the number during sign-in.
            user.$where = { ...user.$where, enrollmentNumber: { $in: [null, ''] } };
            user.set(enrollment);
        }
        user.googleSubject = payload.sub;
        user.displayPicture = payload.picture || user.displayPicture;
        user.googleName = payload.name || null;
        user.department = parsed.department;
        if (!user.branch || user.branch === 'Unknown') user.branch = branch;
        await user.save();
        return { user };
    }
    return { user: await User.create({
        ...enrollment,
        email: parsed.email, signupEmail: parsed.email, googleSubject: payload.sub,
        fullName: googleName.fullName || parsed.email, googleName: payload.name || null,
        displayPicture: payload.picture || null, department: parsed.department, branch,
    }) };
}

// POST /api/auth/google
const googleLogin = async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
        const { credential } = req.body;
        if (!credential || typeof credential !== 'string') {
            return res.status(400).json({ message: 'Missing Google credential' });
        }

        let payload;
        try {
            payload = await verifyGoogleIdToken(credential);
        } catch (error) {
            console.error('Google token verification failed:', error.message);
            return res.status(401).json({ message: 'Google sign-in failed. Please try again.' });
        }

        const parsed = parseIitrEmail(payload.email);
        if (typeof payload.sub !== 'string' || !payload.sub.trim() || payload.email_verified !== true || !parsed || !IITR_HOSTED_DOMAIN.test(payload.hd || '')) {
            await logAuth({ fullName: payload.email }, 'LOGIN', req, false);
            return res.status(403).json({
                code: 'ACCESS_DENIED',
                reason: 'not_iitr',
                message: 'Please sign in with your IIT Roorkee email (@iitr.ac.in).',
            });
        }

        const { user, access, conflict } = await withUserWriteRetry(() => findOrCreateGoogleUser(payload, parsed));
        if (conflict) {
            return res.status(409).json({ message: 'Contact an admin for help linking your account.' });
        }
        if (access) {
            await logAuth({ fullName: payload.name || parsed.email }, 'LOGIN', req, false);
            return res.status(403).json({
                code: 'ACCESS_DENIED',
                reason: access.reason,
                department: access.department,
                year: access.year,
                message: 'Your account is not allowed to access this platform yet.',
            });
        }

        const token = generateToken(user._id);
        await logAuth(user, 'LOGIN', req);
        clearSessionCookie(res);
        const profile = user.toObject({ useProjection: true });
        delete profile.googleSubject;
        delete profile.signupEmail;
        res.json({ token, user: profile });
    } catch (error) {
        console.error('Google login error:', error.name);
        res.status(500).json({ message: 'Login failed. Please try again.' });
    }
};

// GET /api/auth/me
const getMe = async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
        res.json(req.user);
    } catch (error) {
        console.error('Get me error:', error);
        res.status(500).json({ message: 'Server error' });
    }
};

// POST /api/auth/logout
const logout = async (req, res) => {
    if (req.user) await logAuth(req.user, 'LOGOUT', req);
    clearSessionCookie(res);
    res.json({ message: 'Logged out successfully' });
};

module.exports = { googleLogin, getMe, logout };
