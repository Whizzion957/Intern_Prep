import { matchPath } from 'react-router-dom';

const pages = new Map();
export function registerPage(path, load) {
    pages.set(path, load);
}

function route(path) {
    if (['/internships', '/placements'].includes(path)) return '/';
    if (path === '/reports/inbox') return '/reports';
    return [...pages.keys()].find(pattern => matchPath(pattern, path));
}

// Only fetch modules. Private requests still start inside authenticated pages.
export function preload(path) {
    const name = route(path);
    if (name) pages.get(name)().catch(() => {});
}

export function installPreloading() {
    preload(location.pathname);
    const connection = navigator.connection;
    if (connection?.saveData || ['slow-2g', '2g', '3g'].includes(connection?.effectiveType)) return;
    function intent(event) {
        const link = event.target.closest?.('a[href]');
        if (link?.origin === location.origin) preload(link.pathname);
    }
    document.addEventListener('pointerover', intent);
    document.addEventListener('focusin', intent);
    return () => {
        document.removeEventListener('pointerover', intent);
        document.removeEventListener('focusin', intent);
    };
}

export function preloadNext(path) {
    const connection = navigator.connection;
    if (connection?.saveData || ['slow-2g', '2g', '3g'].includes(connection?.effectiveType)) return;
    const next = {
        '/': ['/questions', '/companies'],
        '/questions': ['/questions/:id'],
        '/companies': ['/companies/:id'],
    }[route(path)];
    if (!next) return;
    let idle;
    const timer = setTimeout(() => {
        if (window.requestIdleCallback) idle = window.requestIdleCallback(() => next.forEach(preload));
        else next.forEach(preload);
    }, 1200);
    return () => {
        clearTimeout(timer);
        if (idle !== undefined) window.cancelIdleCallback(idle);
    };
}
