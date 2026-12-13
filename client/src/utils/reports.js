import { seasonLabel } from './placements.js';
import { TRACKS, withTrack } from './tracks.js';

export const types = ['Website bug', 'Incorrect compensation', 'Incorrect eligibility',
    'Incorrect company information', 'Missing information', 'Incorrect question or resource', 'Other'];
export const statuses = ['Open', 'In progress', 'Resolved', 'Closed'];

export function contextLabel(report) {
    return [TRACKS[report.track]?.label, report.company, report.roleName,
        report.season && seasonLabel(report.season)].filter(Boolean).join(' · ');
}

export function affectedPage({ path, track, season, roleId }) {
    const url = new URL(withTrack(path, track), 'https://cp.iitr');
    if (season) url.searchParams.set('season', season);
    if (roleId) url.hash = 'role-' + roleId;
    return url.pathname + url.search + url.hash;
}
