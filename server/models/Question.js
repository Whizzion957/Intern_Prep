const { questionPreview } = require('../services/questionPreview');
const mongoose = require('mongoose');
const { QUESTION_TRACKS } = require('../services/questionTracks');

const { kinds } = require('../services/placementExperience');

const placementSchema = new mongoose.Schema({
    season: { type: Number, required: true },
    roles: [new mongoose.Schema({ key: String, name: String }, { _id: false })],
    rounds: [new mongoose.Schema({
        type: { type: String, enum: kinds }, stage: String, question: String,
        roleKeys: [String], month: Number, year: Number,
        assessmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Question' },
    }, { _id: false })],
}, { _id: false });

const itemSchema = new mongoose.Schema({
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    body: { type: String, required: true },
    roleKeys: { type: [String], default: undefined },
    month: Number, year: Number, duration: Number,
    digest: { type: String, required: true },
}, { timestamps: true });

const assessmentSchema = new mongoose.Schema({
    label: { type: String, required: true, maxlength: 80 },
    slug: String,
    year: Number,
    empty: Boolean,
    legacyRoleKeys: { type: [String], default: undefined },
    duration: { type: Number, min: 1, max: 1440 },
    items: [itemSchema],
}, { _id: false });

const questionSchema = new mongoose.Schema(
    {
        previewText: { type: String, select: false },
        submittedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: false,
            default: null,
        },
        company: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Company',
            required: true,
        },
        // Auto-generated question number per company (e.g., Google #1, #2, #3)
        questionNumber: {
            type: Number,
            default: null,
        },
        track: {
            type: String,
            enum: QUESTION_TRACKS,
        },
        type: {
            type: String,
            enum: ['interview', 'oa', 'others'],
            required: true,
        },
        placement: placementSchema,
        assessment: assessmentSchema,
        otherType: {
            type: String,
            default: null,
        },
        month: {
            type: Number,
            required() { return !this.placement; },
            min: 1,
            max: 12,
        },
        year: {
            type: Number,
            required: true,
        },
        question: {
            type: String,
            required() { return !this.placement; },
        },
        suggestions: {
            type: String,
            default: null,
        },
        // Hidden trail of past owners (for admin reference)
        ownershipHistory: [{
            itemId: mongoose.Schema.Types.ObjectId,
            previousOwner: {
                type: mongoose.Schema.Types.ObjectId,
                ref: 'User',
            },
            transferredTo: {
                type: mongoose.Schema.Types.ObjectId,
                ref: 'User',
            },
            transferredBy: {
                type: mongoose.Schema.Types.ObjectId,
                ref: 'User',
            },
            date: {
                type: Date,
                default: Date.now,
            },
        }],
    },
    {
        timestamps: true,
    }
);

// ===========================================
// DATABASE INDEXES
// ===========================================
// These speed up common queries significantly:
//
// company + year: For listing questions per company sorted by year
// company + questionNumber: For question number lookups (e.g., Google #5)
// submittedBy + createdAt: For "My Submissions" page
// type + createdAt: For filtering by interview/oa type
// createdAt: For sorting all questions by date

questionSchema.index({ company: 1, year: -1 });           // Questions by company
questionSchema.index({ company: 1, questionNumber: 1 });   // Question number lookup
questionSchema.index({ submittedBy: 1, createdAt: -1 });  // User's submissions
questionSchema.index({ type: 1, createdAt: -1 });         // Filter by type
questionSchema.index({ createdAt: -1 });                   // Recent questions
questionSchema.index({ track: 1, createdAt: -1 });         // Track questions and recent activity

questionSchema.index({ track: 1, 'placement.season': -1, 'placement.roles.name': 1 });

questionSchema.index({ company: 1, 'placement.season': 1, 'assessment.year': 1 }, {
    unique: true, partialFilterExpression: { track: 'placement', assessment: { $exists: true } },
});
questionSchema.index({ 'assessment.items.author': 1 }, { sparse: true });

questionSchema.pre('save', function () {
    if (this.isNew || this.isModified('question') || this.isModified('placement') || this.isModified('assessment')) {
        this.previewText = questionPreview(this);
    }
});

const Question = mongoose.model('Question', questionSchema);

module.exports = Question;
