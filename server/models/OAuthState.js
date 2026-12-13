const mongoose = require('mongoose');

const oauthStateSchema = new mongoose.Schema({
    _id: String,
    returnTo: { type: String, required: true },
    expiresAt: { type: Date, required: true, expires: 0 },
}, { versionKey: false });

module.exports = mongoose.model('OAuthState', oauthStateSchema);
