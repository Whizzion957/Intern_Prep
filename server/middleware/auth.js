const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { checkAccess } = require('../services/accessControl');
const { clearSessionCookie } = require('../services/authSession');

// Verify JWT token
const protect = async (req, res, next) => {
    const authorization = req.headers.authorization;
    const bearer = authorization?.startsWith('Bearer ') ? authorization.slice(7) : null;
    const token = bearer || req.cookies?.token;
    const clearCookie = () => {
        if (!bearer && token) clearSessionCookie(res);
    };

    try {
        if (!token) {
            return res.status(401).json({ message: 'Not authorized, no token' });
        }

        // Verify token
        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        // Get user from token
        const needsProfile = /^\/(me|user\/visited)\/?$/i.test(req.path);
        req.user = await User.findById(decoded.id)
            .select(needsProfile ? '-__v' : 'role email fullName enrollmentNumber enrollmentSource branch displayPicture');

        if (!req.user) {
            clearCookie();
            return res.status(401).json({ message: 'User not found' });
        }

        // Re-check access rules so admin changes apply to existing sessions too
        const access = await checkAccess({
            email: req.user.email,
            enrollmentNumber: req.user.enrollmentSource ? req.user.enrollmentNumber : undefined,
        }, req.user.role);
        if (!access.allowed) {
            clearCookie();
            return res.status(403).json({
                code: 'ACCESS_DENIED',
                reason: access.reason,
                department: access.department,
                year: access.year,
                message: 'Your account is not allowed to access this platform.',
            });
        }

        next();
    } catch (error) {
        if (error instanceof jwt.JsonWebTokenError) clearCookie();
        else console.error('Auth error:', error.name);
        return res.status(401).json({ message: 'Not authorized, token failed' });
    }
};

// Check if user is admin or superadmin
const admin = (req, res, next) => {
    if (req.user && (req.user.role === 'admin' || req.user.role === 'superadmin')) {
        next();
    } else {
        res.status(403).json({ message: 'Not authorized as admin' });
    }
};

// Check if user is superadmin
const superadmin = (req, res, next) => {
    if (req.user && req.user.role === 'superadmin') {
        next();
    } else {
        res.status(403).json({ message: 'Not authorized as superadmin' });
    }
};

// Check if user is owner of the resource
const ownerOrAdmin = (model) => async (req, res, next) => {
    try {
        const resource = await model.findById(req.params.id);

        if (!resource) {
            return res.status(404).json({ message: 'Resource not found' });
        }

        const ownerId = resource.submittedBy || resource.addedBy;

        if (
            ownerId.toString() === req.user._id.toString() ||
            req.user.role === 'admin' ||
            req.user.role === 'superadmin'
        ) {
            req.resource = resource;
            next();
        } else {
            res.status(403).json({ message: 'Not authorized to modify this resource' });
        }
    } catch (error) {
        console.error('Owner check error:', error);
        res.status(500).json({ message: 'Server error' });
    }
};

module.exports = { protect, admin, superadmin, ownerOrAdmin };
