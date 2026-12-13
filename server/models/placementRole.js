const { Schema } = require('mongoose');

const { roleCategories } = require('../services/catalogue');

const amount = { type: Number, min: 0, max: Number.MAX_SAFE_INTEGER };
const requiredAmount = { ...amount, required: true, min: 0.01 };
const note = { type: String, trim: true, maxlength: 2000 };
const title = { type: String, required: true, trim: true, maxlength: 160 };
const cutoff = {
    type: String,
    trim: true,
    validate: {
        validator: value => !value || value === 'none' || (/^\d+(\.\d+)?$/.test(value) && Number(value) <= 10),
        message: 'CGPA must be between 0 and 10.',
    },
};

const componentSchema = new Schema({
    label: title,
    kind: { type: String, enum: ['cash', 'benefit', 'stock', 'esop'], required: true },
    amount: { ...requiredAmount, required() { return this.kind !== 'esop' || !this.optionCount; } },
    optionCount: { ...amount, min: 1, validate: Number.isSafeInteger },
    exercisePrice: amount,
    sharePrice: amount,
    currency: { type: String, enum: ['INR', 'USD'], required: true },
    timing: { type: String, enum: ['annual', 'first', 'later', 'split', 'unknown', 'vesting'], required: true },
    firstYear: { ...amount, validate: {
        validator(value) { return value == null || value <= this.amount; },
        message: 'First-year amount cannot exceed the component amount.',
    } },
    vesting: [{ type: Number, min: 0, max: 100 }],
    conditional: Boolean,
    notes: note,
}, { _id: false });

componentSchema.pre('validate', function () {
    if (['stock', 'esop'].includes(this.kind) !== (this.timing === 'vesting')) {
        this.invalidate('timing', 'Stock and ESOP grants require vesting as their payout type.');
    }
    const schedule = this.vesting || [];
    const total = schedule.reduce((sum, percent) => sum + (percent ?? 0), 0);
    if (total > 100.000001 || (schedule.length && schedule.every(v => v != null) && total < 99.999999)) {
        this.invalidate('vesting', 'A complete vesting schedule must add up to 100%. Leave unknown years blank.');
    }
});

const stageSchema = new Schema({ name: title, description: note }, { _id: false });

const payFields = {
    totalCTC: requiredAmount,
    basePay: { ...amount, min: 0.01 },
    usdRate: { ...amount, min: 0.000001 },
    components: [componentSchema],
};

module.exports = function placementRoleSchema(branches) {
    const hiringFor = Object.fromEntries(Object.entries(branches).map(([group, choices]) =>
        [group, [{ type: String, enum: choices }]]));
    const schema = new Schema({
        season: { type: Number, required: true, min: 1900, max: 9998, validate: Number.isInteger },
        roleName: title,
        roleCategory: { type: String, enum: roleCategories },
        hiringFor,
        cgpa: { default: cutoff, ug: cutoff, pg: cutoff, phd: cutoff },
        eligibilityNotes: note,
        ...payFields,
        mtechPay: new Schema(payFields, { _id: false }),
        locations: [{ type: String, trim: true, maxlength: 160 }],
        stages: [stageSchema],
        hireCount: { type: Number, min: 0, validate: Number.isSafeInteger },
        hiresUrl: {
            type: String, trim: true,
            validate: {
                validator(value) {
                    if (!value) return true;
                    if (!URL.canParse(value)) return false;
                    const url = new URL(value);
                    return url.protocol === 'https:' && !url.username && !url.password;
                },
                message: 'Enter a valid HTTPS link to the selection list.',
            },
        },
        noticeUrl: {
            type: String, trim: true,
            match: [/^https:\/\/channeli\.in\/noticeboard\/notice\/[0-9]+\/?$/, 'Enter a valid Channel-i notice URL.'],
        },
        winterInternship: note,
        ppoTerms: note,
        bondTerms: note,
    });
    schema.pre('validate', function () {
        if (!Object.keys(branches).some(group => this.hiringFor[group]?.some(Boolean))) {
            this.invalidate('hiringFor', 'Select at least one eligible branch.');
        }
        if (!this.components || !this.stages || [...this.components, ...this.stages].some(item => !item)) {
            this.invalidate('components', 'Invalid compensation component or selection stage.');
        }
        if (this.mtechPay) {
            const hasBTech = this.hiringFor.ug?.some(name => /^(B\.Tech\.|Integrated M\.Tech\.)/.test(name));
            const hasMTech = this.hiringFor.pg?.some(name => /^M\.\s*Tech\b/.test(name));
            if (!hasBTech || !hasMTech) {
                this.invalidate('mtechPay', 'Separate compensation requires both BTech and MTech eligibility.');
            }
            if (!this.mtechPay.components || this.mtechPay.components.some(item => !item)) {
                this.invalidate('mtechPay.components', 'Invalid MTech compensation component.');
            }
        }
    });
    return schema;
};
