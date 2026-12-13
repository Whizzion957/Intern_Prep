export function getReturnPath(value) {
    if (typeof value !== 'string' || value.length > 2048 || !value.startsWith('/') ||
        value.startsWith('//') || value.includes('\\') || /[\r\n\t]/.test(value)) return '/';

    const url = new URL(value, window.location.origin);
    if (url.origin !== window.location.origin || url.pathname.startsWith('//') ||
        /^\/(?:api(?:\/|$)|login(?:\/|$)|beta-restricted(?:\/|$))/i.test(url.pathname)) return '/';
    return `${url.pathname}${url.search}${url.hash}`;
}

export function getLoginPath(path) {
    const next = getReturnPath(path);
    return next === '/' ? '/login' : `/login?${new URLSearchParams({ next })}`;
}
