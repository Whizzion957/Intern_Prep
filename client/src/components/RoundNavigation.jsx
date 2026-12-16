import { useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { questionPreviewText } from '../utils/sanitize';
import './RoundNavigation.css';

const title = round => round.assessmentId ? 'Shared OA' : round.stage;
const numberLabel = n => String(n).padStart(2, '0');

export function RoundHeading({ round, number, published }) {
    const [copied, setCopied] = useState(false);
    return <div className="round-heading">
        <h2><span aria-label={'Round ' + number}>{numberLabel(number)}</span>{title(round)}</h2>
        {published && <button type="button" title="Copy round link" aria-label={'Copy link to round ' + number}
            onBlur={() => setCopied(false)} onClick={async () => {
                const url = new URL(window.location.href);
                url.hash = 'round-' + number;
                try {
                    await navigator.clipboard.writeText(url.href);
                    setCopied(true);
                } catch { window.prompt('Copy round link', url.href); }
            }}>
            {copied ? <span role="status">Copied</span> : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>
            </svg>}
        </button>}
    </div>;
}

export function RoundNavigation({ question }) {
    const rounds = question.placement.rounds;
    const { hash, pathname, search, key } = useLocation();
    const navigate = useNavigate();
    const navigationType = useNavigationType();
    const [active, setActive] = useState(0);
    const extras = [];
    if (questionPreviewText(question.suggestions) || /<img\b/i.test(question.suggestions)) extras.push('suggestions');
    if (question.submittedBy) extras.push('contributor');
    const bar = useRef(null);
    const sheet = useRef(null);
    const rail = useRef(null);

    useLayoutEffect(() => {
        const page = document.getElementById('experience-top');
        const navbar = document.querySelector('.navbar');
        const sections = [...page.querySelectorAll('.round-cards > .experience-section')];
        let offset, observer;
        function track() {
            const index = sections.findLastIndex(section => section.getBoundingClientRect().top <= offset + 32);
            const bottom = window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
            setActive(bottom ? sections.length - 1 : Math.max(0, index));
        }
        function measure() {
            const top = navbar?.offsetHeight || 0;
            offset = top + (bar.current?.offsetHeight || 0) + 12;
            page.style.setProperty('--round-nav-top', top + 'px');
            page.style.setProperty('--round-offset', offset + 'px');
            observer?.disconnect();
            observer = new IntersectionObserver(track, { rootMargin: '-' + offset + 'px 0px 0px' });
            sections.forEach(s => observer.observe(s));
            track();
        }
        const resize = new ResizeObserver(measure);
        if (navbar) resize.observe(navbar);
        if (bar.current) resize.observe(bar.current);
        measure();
        window.addEventListener('scroll', track, { passive: true });
        return () => {
            resize.disconnect();
            observer.disconnect();
            window.removeEventListener('scroll', track);
        };
    }, [question]);

    useLayoutEffect(() => {
        if (!/^#(round-\d+|suggestions|contributor|experience-top)$/.test(hash)) return;
        const target = document.getElementById(hash.slice(1));
        target?.focus({ preventScroll: true });
        const smooth = navigationType === 'PUSH' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
        target?.scrollIntoView({ behavior: smooth ? 'smooth' : 'instant' });
    }, [hash, key, navigationType]);

    useLayoutEffect(() => {
        const container = rail.current;
        const link = container?.querySelector('[aria-current]');
        if (!link) return;
        if (link.offsetTop < container.scrollTop || link.offsetTop + link.offsetHeight > container.scrollTop + container.clientHeight) {
            container.scrollTop = link.offsetTop - container.clientHeight / 2;
        }
    }, [active]);

    if (rounds.length < 2) return null;
    function jump(event) {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        sheet.current.close();
        const next = event.currentTarget.hash;
        navigate({ pathname, search, hash: next }, { replace: hash === next });
    }
    const links = <>
        {rounds.map((round, i) => <a key={i} href={'#round-' + (i + 1)} onClick={jump}
            aria-current={active === i ? 'location' : undefined} data-past={i < active}>
            <span>{numberLabel(i + 1)}</span>{title(round)}
        </a>)}
        <hr />
        {extras.map(id => <a key={id} href={'#' + id} onClick={jump}>{id === 'suggestions' ? 'Suggestions & tips' : 'Contributor'}</a>)}
        <a href="#experience-top" onClick={jump}>↑ Back to top</a>
    </>;
    return <nav className="round-nav" aria-label="Interview rounds">
        <div ref={rail} className="round-rail"><strong>In this experience</strong>{links}</div>
        <div ref={bar} className="round-bar">
            <a aria-label="Previous round" aria-disabled={!active} href={active ? '#round-' + active : undefined} onClick={active ? jump : undefined}>‹</a>
            <button type="button" aria-haspopup="dialog" onClick={() => sheet.current.showModal()}>
                <small>Round {active + 1} of {rounds.length} ⌄</small>
                <strong>{title(rounds[active])}</strong>
            </button>
            <a aria-label="Next round" aria-disabled={active === rounds.length - 1}
                href={active < rounds.length - 1 ? '#round-' + (active + 2) : undefined}
                onClick={active < rounds.length - 1 ? jump : undefined}>›</a>
            <progress value={active + 1} max={rounds.length} aria-label="Round progress" />
        </div>
        <dialog ref={sheet} className="round-sheet" aria-label="Interview rounds">
            <div>Interview rounds<button type="button" aria-label="Close" onClick={() => sheet.current.close()}>×</button></div>
            {links}
        </dialog>
    </nav>;
}
