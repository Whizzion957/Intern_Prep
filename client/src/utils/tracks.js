export const TRACKS = {
    internship: { label: 'Internships', home: '/internships' },
    placement: { label: 'Placements', home: '/placements' },
};

export const isTrack = (track) => Object.hasOwn(TRACKS, track);

export function getTrack(location) {
    const pathname = location.pathname.toLowerCase().replace(/\/$/, '');
    const homeTrack = Object.keys(TRACKS).find((track) => TRACKS[track].home === pathname);
    const requestedTrack = new URLSearchParams(location.search).get('track');
    return homeTrack || (isTrack(requestedTrack) ? requestedTrack : null);
}

export function withTrack(path, track) {
    const url = new URL(path, 'https://cp.iitr');
    if (isTrack(track)) url.searchParams.set('track', track);
    else url.searchParams.delete('track');
    return `${url.pathname}${url.search}${url.hash}`;
}

export function trackDestination(location, track) {
    const { pathname, search, hash } = location;
    const normalized = pathname.toLowerCase().replace(/\/$/, '');
    if (!normalized || Object.values(TRACKS).some(({ home }) => home === normalized)) {
        return TRACKS[track].home;
    }

    const params = new URLSearchParams(search);
    if (normalized === '/questions') params.delete('page');
    const query = params.toString();
    return withTrack(`${pathname}${query ? `?${query}` : ''}${hash}`, track);
}

export const TRACK_STORAGE_KEY = 'cp.iitr.track';

export function getRememberedTrack() {
    const saved = localStorage.getItem(TRACK_STORAGE_KEY);
    return isTrack(saved) ? saved : null;
}
