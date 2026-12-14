const axios = require('axios');

const CHANNELI_ORIGIN = 'https://channeli.in';
const SCOPE = [
    'person.full_name',
    'person.display_picture',
    'student.enrolment_number',
    'student.branch.department.name',
    'contact_information.institute_webmail_address',
].join(' ');

function getConfig() {
    const { CHANNELI_CLIENT_ID: clientId, CHANNELI_CLIENT_SECRET: clientSecret, CHANNELI_REDIRECT_URI: redirectUri } = process.env;
    return clientId && clientSecret && redirectUri ? { clientId, clientSecret, redirectUri } : null;
}

function authorizationUrl(config, state) {
    const params = new URLSearchParams({
        client_id: config.clientId,
        redirect_uri: config.redirectUri,
        response_type: 'code',
        scope: SCOPE,
        state,
    });
    return `${CHANNELI_ORIGIN}/oauth/authorise/?${params}`;
}

function validPictureUrl(value) {
    if (typeof value !== 'string' || !value) return null;
    try {
        const url = new URL(value, CHANNELI_ORIGIN);
        return url.origin === CHANNELI_ORIGIN ? url.href : null;
    } catch {
        return null;
    }
}

function normalizeProfile(profile) {
    const { student, person } = profile;
    const contact = profile.contactInformation || profile.contact_information;
    const enrollment = student?.enrolmentNumber ?? student?.enrolment_number ?? profile.enrolmentNumber;
    const branch = student?.['branch department name'] || student?.branch?.department?.name || student?.branch?.name;

    return {
        enrollmentNumber: enrollment == null ? '' : String(enrollment).trim(),
        email: contact?.instituteWebmailAddress || contact?.institute_webmail_address || '',
        fullName: person?.fullName || person?.full_name || '',
        displayPicture: validPictureUrl(person?.displayPicture || person?.display_picture),
        branch: typeof branch === 'string' ? branch.trim() : '',
    };
}

async function fetchProfile(config, code, onStage = () => {}) {
    onStage('exchange');
    const { data: token } = await axios.post(`${CHANNELI_ORIGIN}/open_auth/token/`, new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        grant_type: 'authorization_code',
        redirect_uri: config.redirectUri,
        code,
    }), { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, timeout: 12000, maxRedirects: 0 });

    if (typeof token?.access_token !== 'string' || !token.access_token) {
        throw new Error('Missing Channel-i token');
    }

    onStage('profile');
    const { data } = await axios.get(`${CHANNELI_ORIGIN}/open_auth/get_user_data/`, {
        headers: { Authorization: `Bearer ${token.access_token}` },
        timeout: 12000,
        maxRedirects: 0,
    });
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid Channel-i profile');
    return normalizeProfile(data);
}

module.exports = { getConfig, authorizationUrl, fetchProfile };
