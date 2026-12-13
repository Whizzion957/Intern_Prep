const { Schema, model } = require('mongoose');

const outcomes = ['Selected', 'Not selected'];
const participation = new Schema({
    assessment: { type: Schema.Types.ObjectId, ref: 'Question', required: true },
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    results: [new Schema({
        key: { type: String, required: true },
        outcome: { type: String, enum: outcomes, required: true },
    }, { _id: false })],
}, { timestamps: true });
participation.index({ assessment: 1, student: 1 }, { unique: true });

const solution = new Schema({
    assessment: { type: Schema.Types.ObjectId, ref: 'Question', required: true, index: true },
    item: { type: Schema.Types.ObjectId, required: true },
    author: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    body: { type: String, required: true },
    digest: { type: String, required: true },
}, { timestamps: true });
solution.index({ item: 1, author: 1, digest: 1 }, { unique: true });

module.exports = {
    Participation: model('AssessmentParticipation', participation),
    Solution: model('AssessmentSolution', solution),
    outcomes,
};
