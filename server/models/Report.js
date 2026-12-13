const { Schema, model } = require('mongoose');
const { randomBytes } = require('node:crypto');

const types = ['Website bug', 'Incorrect compensation', 'Incorrect eligibility',
    'Incorrect company information', 'Missing information', 'Incorrect question or resource', 'Other'];
const statuses = ['Open', 'In progress', 'Resolved', 'Closed'];
const tracks = ['internship', 'placement'];
const reportSchema = new Schema({
    reference: { type: String, unique: true, default: () => 'CP-' + randomBytes(6).toString('hex').toUpperCase() },
    requestId: { type: String, required: true, select: false },
    reporter: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: types, required: true },
    title: { type: String, required: true, maxlength: 120 },
    description: { type: String, required: true, maxlength: 3000 },
    correction: { type: String, maxlength: 3000 },
    path: { type: String, required: true },
    track: { type: String, enum: tracks },
    company: String,
    roleId: Schema.Types.ObjectId,
    roleName: String,
    season: Number,
    status: { type: String, enum: statuses, default: 'Open' },
    response: { type: String, maxlength: 3000 },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

reportSchema.index({ reporter: 1, requestId: 1 }, { unique: true });
reportSchema.index({ reporter: 1, createdAt: -1 });
reportSchema.index({ status: 1, createdAt: -1 });

module.exports = { Report: model('Report', reportSchema), types, statuses, tracks };
