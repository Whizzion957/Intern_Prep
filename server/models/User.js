const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
    {
        // Only set for users who joined via Channel-i (or were seeded);
        // Google sign-in doesn't provide it. Unique index is defined below.
        enrollmentNumber: {
            type: String,
        },
        fullName: {
            type: String,
            required: true,
        },
        displayPicture: {
            type: String,
            default: null,
        },
        branch: {
            type: String,
            required: true,
        },
        // Institute email used by both sign-in providers.
        email: {
            type: String,
            required: true,
            lowercase: true,
            trim: true,
            index: true,
        },
        // Guards simultaneous signups without changing existing accounts that share an email.
        signupEmail: { type: String, select: false },
        googleSubject: { type: String, select: false },
        enrollmentSource: { type: String, enum: ['channeli', 'admin'] },
        // Raw Google display name from the last login, e.g. "AADIT KUMAR SAHOO 23114001".
        // Kept so admins can spot users who changed their name (Admin Panel -> Manage Users).
        googleName: {
            type: String,
            default: null,
        },
        // Department code from the email subdomain, e.g. 'cs'
        department: {
            type: String,
            default: null,
        },
        role: {
            type: String,
            enum: ['user', 'admin', 'superadmin'],
            default: 'user',
        },
        // Track visited questions for green tick feature
        visitedQuestions: [{
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Question',
        }],
    },
    {
        timestamps: true,
    }
);

// Unique only among users that have an enrollment number
userSchema.index(
    { enrollmentNumber: 1 },
    { unique: true, partialFilterExpression: { enrollmentNumber: { $type: 'string' } } }
);
userSchema.index({ signupEmail: 1 }, { unique: true, sparse: true });

userSchema.index({ googleSubject: 1 }, { unique: true, sparse: true });

// Check if user is superadmin based on enrollment number or email
const superAdminEmails = (process.env.SUPER_ADMIN_EMAILS || '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);

userSchema.pre('save', function () {
    if (
        (this.enrollmentSource && this.enrollmentNumber && this.enrollmentNumber === process.env.SUPER_ADMIN_ENROLLMENT) ||
        superAdminEmails.includes(this.email)
    ) {
        this.role = 'superadmin';
    }
});

const User = mongoose.model('User', userSchema);

module.exports = User;
