const { validateLinks, ownedFilter, ownedSubmissions } = require('../services/assessments');
const { experienceFields, reportMissingRoles } = require('../services/placementExperience');
const Question = require('../models/Question');
const { Company } = require('../models/Company');
const User = require('../models/User');
const mongoose = require('mongoose');
const { logQuestion, logAdmin } = require('../services/activityLogger');
const { isQuestionTrack, TRACK_REQUIRED } = require('../services/questionTracks');

// @desc    Get all questions with search, filter, and sort
// @route   GET /api/questions
// @access  Public
const getQuestions = async (req, res) => {
    try {
        const {
            search,
            company,
            type,
            track,
            year,
            sortBy = 'createdAt',
            sortOrder = 'desc',
            page = 1,
            limit = 20,
        } = req.query;

        let query = {};

        if (track !== undefined) {
            if (!isQuestionTrack(track)) return res.status(400).json({ message: TRACK_REQUIRED });
            query.track = track;
        }

        // Filter by company ID
        if (company) {
            query.company = new mongoose.Types.ObjectId(company);
        }

        // Filter by type
        if (type) {
            // A shared set appears once in OA results. Its linked interviews remain personal posts.
            query.$or = [
                { type, placement: { $exists: false } },
                { 'placement.rounds': { $elemMatch: { type, assessmentId: { $exists: false } } } },
            ];
        }

        if (req.query.season) query['placement.season'] = Number(req.query.season);
        if (typeof req.query.role === 'string' && req.query.role) {
            query['placement.roles.name'] = req.query.role;
            // Combined filters must match a round actually taken for this role.
            if (type) {
                const roleKey = { $arrayElemAt: [
                    { $ifNull: ['$placement.roles.key', []] },
                    { $indexOfArray: [{ $ifNull: ['$placement.roles.name', []] }, { $literal: req.query.role }] },
                ] };
                query.$expr = { $anyElementTrue: [{ $map: {
                    input: { $ifNull: ['$placement.rounds', []] }, as: 'round',
                    in: { $and: [
                        { $eq: ['$$round.type', { $literal: type }] },
                        { $eq: [{ $type: '$$round.assessmentId' }, 'missing'] },
                        { $in: [roleKey, '$$round.roleKeys'] },
                    ] },
                } }] };
            }
        }

        // Filter by year
        if (year) {
            query.year = parseInt(year);
        }

        // Build the aggregation pipeline
        const pipeline = [
            { $match: query },
            {
                $lookup: {
                    from: 'companies',
                    localField: 'company',
                    foreignField: '_id',
                    as: 'company',
                },
            },
            { $unwind: '$company' },
            // Lookup current owner info
            {
                $lookup: {
                    from: 'users',
                    localField: 'submittedBy',
                    foreignField: '_id',
                    as: 'owner',
                },
            },
            {
                $addFields: {
                    owner: { $arrayElemAt: ['$owner', 0] }
                }
            },
        ];

        // Add search across joined fields if search term provided
        if (search) {
            const searchRegex = { $regex: search, $options: 'i' };

            pipeline.push({
                $match: {
                    $or: [
                        { 'company.name': searchRegex },
                        { 'owner.fullName': searchRegex },
                        { question: searchRegex },
                        { 'assessment.label': searchRegex },
                        { 'assessment.items.body': searchRegex },
                        { 'placement.rounds.question': searchRegex },
                        { 'placement.rounds.stage': searchRegex },
                        { 'placement.roles.name': searchRegex },
                        { suggestions: searchRegex },
                        { 'owner.enrollmentNumber': searchRegex },
                    ],
                },
            });

            // Add priority score for sorting
            pipeline.push({
                $addFields: {
                    searchPriority: {
                        $switch: {
                            branches: [
                                {
                                    case: { $regexMatch: { input: '$company.name', regex: search, options: 'i' } },
                                    then: 1
                                },
                                {
                                    case: { $regexMatch: { input: { $ifNull: ['$owner.fullName', ''] }, regex: search, options: 'i' } },
                                    then: 2
                                },
                                {
                                    case: {
                                        $or: [
                                            { $regexMatch: { input: { $ifNull: ['$question', ''] }, regex: search, options: 'i' } },
                                            { $regexMatch: { input: { $ifNull: ['$suggestions', ''] }, regex: search, options: 'i' } }
                                        ]
                                    },
                                    then: 3
                                },
                            ],
                            default: 5
                        }
                    }
                }
            });

            const sortField = sortBy === 'company' ? 'company.name' : sortBy;
            pipeline.push({
                $sort: {
                    searchPriority: 1,
                    [sortField]: sortOrder === 'asc' ? 1 : -1
                }
            });
        } else {
            const sortOptions = {};
            const sortField = sortBy === 'company' ? 'company.name' : sortBy;
            sortOptions[sortField] = sortOrder === 'asc' ? 1 : -1;
            pipeline.push({ $sort: sortOptions });
        }

        // Count total documents
        const countPipeline = [...pipeline, { $count: 'total' }];
        const countResult = await Question.aggregate(countPipeline);
        const total = countResult[0]?.total || 0;

        // Pagination
        const skip = (parseInt(page) - 1) * parseInt(limit);
        pipeline.push({ $skip: skip });
        pipeline.push({ $limit: parseInt(limit) });

        // Project fields
        pipeline.push({
            $project: {
                _id: 1,
                type: 1,
                track: 1,
                otherType: 1,
                month: 1,
                year: 1,
                question: { $ifNull: ['$question', { $arrayElemAt: ['$assessment.items.body', 0] },
                    { $arrayElemAt: ['$placement.rounds.question', 0] }] },
                'assessment.label': 1,
                'assessment.duration': 1,
                itemCount: { $size: { $ifNull: ['$assessment.items', []] } },
                'placement.roles': 1,
                'placement.season': 1,
                'placement.rounds.type': 1,
                'placement.rounds.stage': 1,
                'placement.rounds.assessmentId': 1,
                suggestions: 1,
                questionNumber: 1,
                submittedBy: 1,
                createdAt: 1,
                'company._id': 1,
                'company.name': 1,
                'company.logo': 1,
                'owner._id': 1,
                'owner.fullName': 1,
                'owner.enrollmentNumber': 1,
            },
        });

        const questions = await Question.aggregate(pipeline);

        res.json({
            questions,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total,
                pages: Math.ceil(total / parseInt(limit)),
            },
        });
    } catch (error) {
        console.error('Get questions error:', error);
        res.status(500).json({ message: 'Server error' });
    }
};

// @desc    Get single question
// @route   GET /api/questions/:id
// @access  Public
const getQuestion = async (req, res) => {
    try {
        const question = await Question.findById(req.params.id)
            .select('-assessment.items -assessment.slug')
            .populate('company', 'name logo')
            .populate('submittedBy', 'fullName enrollmentNumber branch displayPicture');

        if (!question) {
            return res.status(404).json({ message: 'Question not found' });
        }

        res.json(question);
    } catch (error) {
        console.error('Get question error:', error);
        res.status(500).json({ message: 'Server error' });
    }
};

// @desc    Create question with auto-generated question number
// @route   POST /api/questions
// @access  Private
const createQuestion = async (req, res) => {
    try {
        const { company, type, track, otherType, month, year, question, suggestions } = req.body;
        if (!isQuestionTrack(track)) return res.status(400).json({ message: TRACK_REQUIRED });

        // Validate company exists
        const companyExists = await Company.findById(company);
        if (!companyExists) {
            return res.status(400).json({ message: 'Company not found' });
        }

        const fields = track === 'placement' ? experienceFields(req.body.placement, companyExists) : {};
        if (fields.error) return res.status(400).json({ message: fields.error });
        const linkError = await validateLinks(fields, companyExists);
        if (linkError) return res.status(400).json({ message: linkError });

        // Auto-generate question number for this company
        const lastQuestion = await Question.findOne({ company })
            .sort({ questionNumber: -1 })
            .select('questionNumber');

        const questionNumber = (lastQuestion?.questionNumber || 0) + 1;

        const newQuestion = await Question.create({
            submittedBy: req.user?._id || null,
            company,
            questionNumber,
            type,
            track,
            otherType: type === 'others' ? otherType : null,
            month,
            year,
            question,
            suggestions: suggestions || null,
            ...fields,
        });
        await reportMissingRoles(newQuestion, companyExists, req.user);

        const populatedQuestion = await Question.findById(newQuestion._id)
            .populate('company', 'name logo');

        // Log the action
        await logQuestion(req.user, 'QUESTION_CREATE', populatedQuestion, req);

        res.status(201).json(populatedQuestion);
    } catch (error) {
        console.error('Create question error:', error);
        res.status(500).json({ message: 'Server error' });
    }
};

// @desc    Update question (owner or admin only)
// @route   PUT /api/questions/:id
// @access  Private
const updateQuestion = async (req, res) => {
    try {
        const question = await Question.findById(req.params.id);

        if (!question) {
            return res.status(404).json({ message: 'Question not found' });
        }

        if (question.assessment) return res.status(409).json({ message: 'Manage individual questions on the shared OA page.' });

        // Check ownership: only owner or admin can edit
        const isOwner = question.submittedBy && question.submittedBy.toString() === req.user._id.toString();
        const isAdmin = req.user.role === 'admin' || req.user.role === 'superadmin';

        if (!isOwner && !isAdmin) {
            return res.status(403).json({ message: 'Not authorized to edit this question' });
        }

        const { company, type, track, otherType, month, year, question: questionText, suggestions } = req.body;
        if (track !== undefined && !isQuestionTrack(track)) {
            return res.status(400).json({ message: TRACK_REQUIRED });
        }

        const targetTrack = track ?? question.track;
        const changingCompany = company && company !== String(question.company);
        if (question.placement && targetTrack !== 'placement') {
            return res.status(400).json({ message: 'A multi-round experience must stay in Placements.' });
        }
        let employer;
        let fields;
        if (targetTrack === 'placement' && (question.placement || req.body.placement || question.track !== 'placement')) {
            employer = await Company.findById(company || question.company);
            if (!employer) return res.status(400).json({ message: 'Company not found' });
            fields = experienceFields(req.body.placement, employer, question);
            if (fields.error) return res.status(400).json({ message: fields.error });
            const linkError = await validateLinks(fields, employer, question);
            if (linkError) return res.status(400).json({ message: linkError });
        }

        // If company is being changed, validate it exists and update question number
        if (changingCompany) {
            const companyExists = employer || await Company.findById(company);
            if (!companyExists) {
                return res.status(400).json({ message: 'Company not found' });
            }
            question.company = company;

            // Reassign question number for new company
            const lastQuestion = await Question.findOne({ company, _id: { $ne: question._id } })
                .sort({ questionNumber: -1 })
                .select('questionNumber');
            question.questionNumber = (lastQuestion?.questionNumber || 0) + 1;
        }

        if (type) question.type = type;
        if (track !== undefined) question.track = track;
        if (type === 'others' && otherType) question.otherType = otherType;
        if (type && type !== 'others') question.otherType = null;
        if (month) question.month = month;
        if (year) question.year = year;
        if (questionText) question.question = questionText;
        if (suggestions !== undefined) question.suggestions = suggestions || null;

        if (fields) question.set(fields);
        await question.save();
        if (fields) await reportMissingRoles(question, employer, req.user);

        const updatedQuestion = await Question.findById(question._id)
            .populate('company', 'name logo');

        // Log the action
        await logQuestion(req.user, 'QUESTION_UPDATE', updatedQuestion, req);

        res.json(updatedQuestion);
    } catch (error) {
        console.error('Update question error:', error);
        res.status(500).json({ message: 'Server error' });
    }
};

// @desc    Delete question (owner or admin only)
// @route   DELETE /api/questions/:id
// @access  Private
const deleteQuestion = async (req, res) => {
    try {
        const question = await Question.findById(req.params.id);

        if (!question) {
            return res.status(404).json({ message: 'Question not found' });
        }

        if (question.assessment) return res.status(409).json({ message: 'Manage individual questions on the shared OA page.' });

        // Check ownership: only owner or admin can delete
        const isOwner = question.submittedBy && question.submittedBy.toString() === req.user._id.toString();
        const isAdmin = req.user.role === 'admin' || req.user.role === 'superadmin';

        if (!isOwner && !isAdmin) {
            return res.status(403).json({ message: 'Not authorized to delete this question' });
        }

        // Log before deleting
        await logQuestion(req.user, 'QUESTION_DELETE', question, req);

        await question.deleteOne();

        res.json({ message: 'Question deleted successfully' });
    } catch (error) {
        console.error('Delete question error:', error);
        res.status(500).json({ message: 'Server error' });
    }
};

// @desc    Mark question as visited
// @route   POST /api/questions/:id/visit
// @access  Private
const markVisited = async (req, res) => {
    try {
        const questionId = req.params.id;
        const userId = req.user._id;

        // Check question exists
        const questionExists = await Question.exists({ _id: questionId });
        if (!questionExists) {
            return res.status(404).json({ message: 'Question not found' });
        }

        // Add to visited list if not already there (using $addToSet for efficiency)
        await User.findByIdAndUpdate(
            userId,
            { $addToSet: { visitedQuestions: questionId } },
            { new: true }
        );

        res.json({ success: true });
    } catch (error) {
        console.error('Mark visited error:', error);
        res.status(500).json({ message: 'Server error' });
    }
};

// @desc    Get user's visited question IDs
// @route   GET /api/questions/visited
// @access  Private
const getVisitedQuestions = async (req, res) => {
    try {
        const user = await User.findById(req.user._id).select('visitedQuestions');
        res.json(user?.visitedQuestions || []);
    } catch (error) {
        console.error('Get visited questions error:', error);
        res.status(500).json({ message: 'Server error' });
    }
};

// @desc    Get user's own submissions (questions they own)
// @route   GET /api/questions/my-submissions
// @access  Private
const getMySubmissions = async (req, res) => {
    try {
        const questions = await Question.find(ownedFilter(req.user._id))
            .populate('submittedBy', 'fullName enrollmentNumber branch displayPicture')
            .populate('company', 'name logo')
            .sort({ createdAt: -1 }).lean();

        res.json(ownedSubmissions(questions, req.user._id));
    } catch (error) {
        console.error('Get my submissions error:', error);
        res.status(500).json({ message: 'Server error' });
    }
};

// @desc    Get count of questions owned by current user
// @route   GET /api/questions/user/my-submissions-count
// @access  Private
const getMySubmissionsCount = async (req, res) => {
    try {
        const { track } = req.query;
        const filter = ownedFilter(req.user._id);

        if (track !== undefined) {
            if (!isQuestionTrack(track)) return res.status(400).json({ message: TRACK_REQUIRED });
            filter.track = track;
        }

        const [row] = await Question.aggregate([
            { $match: filter },
            { $group: { _id: null, count: { $sum: { $cond: [
                '$assessment',
                { $size: { $filter: { input: '$assessment.items', as: 'item', cond: { $eq: ['$$item.author', req.user._id] } } } },
                1,
            ] } } } },
        ]);
        res.json({ count: row?.count || 0 });
    } catch (error) {
        console.error('Get my submissions count error:', error);
        res.status(500).json({ message: 'Server error' });
    }
};

// @desc    Admin: Transfer question ownership
// @route   PUT /api/questions/:id/transfer
// @access  Private (Admin only)
const transferOwnership = async (req, res) => {
    try {
        const { newOwnerEnrollment } = req.body;

        if (!newOwnerEnrollment) {
            return res.status(400).json({ message: 'New owner enrollment number is required' });
        }

        const question = await Question.findById(req.params.id);
        if (!question) {
            return res.status(404).json({ message: 'Question not found' });
        }

        if (question.assessment) return res.status(409).json({ message: 'Transfer individual questions on the shared OA page.' });

        // Find new owner by enrollment number or email (Google users have no enrollment number)
        const identifier = String(newOwnerEnrollment).trim();
        const newOwner = await User.findOne({
            $or: [{ enrollmentNumber: identifier }, { email: identifier.toLowerCase() }],
        });
        if (!newOwner) {
            return res.status(404).json({ message: 'User with this enrollment number or email not found' });
        }

        // Don't transfer if already owned by this user
        if (question.submittedBy && question.submittedBy.toString() === newOwner._id.toString()) {
            return res.status(400).json({ message: 'User already owns this question' });
        }

        // Add to ownership history
        question.ownershipHistory.push({
            previousOwner: question.submittedBy,
            transferredTo: newOwner._id,
            transferredBy: req.user._id,
            date: new Date(),
        });

        // Transfer ownership
        question.submittedBy = newOwner._id;
        await question.save();

        const updatedQuestion = await Question.findById(question._id)
            .populate('company', 'name logo')
            .populate('submittedBy', 'fullName enrollmentNumber branch displayPicture');

        // Log the transfer
        await logQuestion(req.user, 'QUESTION_TRANSFER', updatedQuestion, req, {
            previousOwner: question.ownershipHistory[question.ownershipHistory.length - 1]?.previousOwner,
            newOwner: newOwner._id,
            newOwnerEnrollment: newOwner.enrollmentNumber || newOwner.email,
        });

        res.json(updatedQuestion);
    } catch (error) {
        console.error('Transfer ownership error:', error);
        res.status(500).json({ message: 'Server error' });
    }
};

// @desc    Get rate limit status for current user
// @route   GET /api/questions/rate-limits
// @access  Private
const getRateLimitInfo = async (req, res) => {
    try {
        const { getRateLimitStatus, RATE_LIMITS } = require('../middleware/rateLimiter');
        const { isRedisConnected } = require('../config/redis');

        // If Redis is not connected, return null status
        if (!isRedisConnected()) {
            return res.json({
                enabled: false,
                message: 'Rate limiting is not active',
            });
        }

        const userId = req.user._id.toString();
        const isAdmin = req.user.role === 'admin' || req.user.role === 'superadmin';

        // Get status for all actions
        const statuses = {};
        for (const action of Object.keys(RATE_LIMITS)) {
            const status = await getRateLimitStatus(userId, action, req.user.role);
            if (status) statuses[action] = status;
        }

        res.json({
            enabled: true,
            isAdmin,
            limits: statuses,
        });
    } catch (error) {
        console.error('Get rate limit info error:', error);
        res.status(500).json({ message: 'Server error' });
    }
};

async function placementFilters(req, res) {
    const filter = { track: 'placement' };
    if ((req.query.company && !mongoose.isObjectIdOrHexString(req.query.company)) ||
        (req.query.season && !Number.isInteger(Number(req.query.season)))) {
        return res.status(400).json({ message: 'Invalid placement filters.' });
    }
    if (req.query.company) filter.company = req.query.company;
    const [seasons, roles] = await Promise.all([
        Question.distinct('placement.season', filter),
        Question.distinct('placement.roles.name', req.query.season
            ? { ...filter, 'placement.season': Number(req.query.season) } : filter),
    ]);
    res.json({ seasons: seasons.sort((a, b) => b - a), roles: roles.sort() });
}

module.exports = {
    placementFilters,
    getQuestions,
    getQuestion,
    createQuestion,
    updateQuestion,
    deleteQuestion,
    markVisited,
    getVisitedQuestions,
    getMySubmissions,
    getMySubmissionsCount,
    transferOwnership,
    getRateLimitInfo,
};

