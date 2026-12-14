import { useLayoutEffect, useMemo, useRef } from 'react';
import { questionPreviewText } from '../utils/sanitize';
import './QuestionPreview.css';

export function QuestionLogo({ company }) {
    const initials = company?.name?.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
    return (
        <span className="question-logo" aria-hidden="true">
            {company?.logo ? <>
                <img className="question-logo-backdrop" src={company.logo} decoding="async" loading="lazy" alt="" />
                <img
                    className="question-logo-artwork"
                    src={company.logo}
                    decoding="async"
                    loading="lazy"
                    alt=""
                />
            </> : initials || '?'}
        </span>
    );
}

const MAX_WORDS = 24;

// Group layout reads across cards so each binary-search step needs one layout pass.
const pending = new Map();
function measure() {
    const cards = [...pending.values()];
    pending.clear();
    for (const card of cards) {
        const style = getComputedStyle(card.el);
        card.height = parseFloat(style.lineHeight) * 2 + 1;
        card.width = card.el.getBoundingClientRect().width;
        card.key = [card.width, style.font, style.lineHeight, style.letterSpacing].join('|');
    }
    let active = [];
    for (const card of cards) {
        const cached = card.sizes.get(card.key);
        card.el.classList.toggle('question-preview-long-token', cached?.long === true);
        card.el.textContent = cached?.text ?? card.initial;
        if (!cached) active.push(card);
    }
    while (active.length) {
        for (const card of active) card.fits = card.el.scrollHeight <= card.height;
        const next = [];
        for (const card of active) {
            if (card.fits) card.low = card.mid;
            else card.high = card.mid;
            if (card.high - card.low > 1) {
                card.mid = Math.floor((card.low + card.high) / 2);
                card.el.textContent = card.excerpt(card.mid);
                next.push(card);
            } else {
                const full = card.low === card.count && card.fits;
                const text = full ? card.initial : card.excerpt(card.low);
                const long = !full && card.low === 1;
                card.el.textContent = text;
                card.el.classList.toggle('question-preview-long-token', long);
                if (card.sizes.size >= 4) card.sizes.clear();
                card.sizes.set(card.key, { text, long });
            }
        }
        active = next;
    }
}

export function QuestionPreview({ html, preview }) {
    const text = useMemo(() => (preview ?? questionPreviewText(html)) || 'Open question', [html, preview]);
    const ref = useRef(null);

    useLayoutEffect(() => {
        const el = ref.current;
        const words = text.split(' ', MAX_WORDS + 1);
        const count = Math.min(words.length, MAX_WORDS);
        const excerpt = length => words.slice(0, length).join(' ') + '\u2026';
        const sizes = new Map();
        const card = { el, sizes, count, excerpt, initial: words.length > count ? excerpt(count) : text };
        function schedule() {
            if (!pending.size) queueMicrotask(measure);
            Object.assign(card, { low: 1, mid: count, high: count });
            pending.set(el, card);
        }
        function fontChanged() {
            sizes.clear();
            schedule();
        }
        schedule();
        let frame;
        const observer = new ResizeObserver(([entry]) => {
            if (card.width === entry.contentRect.width) return;
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(schedule);
        });
        observer.observe(el);
        document.fonts.addEventListener('loadingdone', fontChanged);
        return () => {
            pending.delete(el);
            cancelAnimationFrame(frame);
            observer.disconnect();
            document.fonts.removeEventListener('loadingdone', fontChanged);
        };
    }, [text]);

    return <span className="question-preview" ref={ref} />;
}
