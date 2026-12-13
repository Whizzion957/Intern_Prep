import { useLayoutEffect, useMemo, useRef } from 'react';
import { questionPreviewText } from '../utils/sanitize';
import './QuestionPreview.css';

export function QuestionLogo({ company }) {
    const initials = company?.name?.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
    return (
        <span className="question-logo" aria-hidden="true">
            {company?.logo ? (
                <img
                    className={company.name?.trim().toLowerCase() === 'microsoft' ? 'question-logo-microsoft' : undefined}
                    src={company.logo}
                    alt=""
                />
            ) : initials || '?'}
        </span>
    );
}

const MAX_WORDS = 24;

export function QuestionPreview({ html }) {
    const text = useMemo(() => questionPreviewText(html) || 'Open question', [html]);
    const ref = useRef(null);

    useLayoutEffect(() => {
        const el = ref.current;
        // Fit whole words to the actual font and available width, including the ellipsis.
        const words = text.split(' ', MAX_WORDS + 1);
        function fit() {
            const height = parseFloat(getComputedStyle(el).lineHeight) * 2 + 1;
            const excerpt = count => words.slice(0, count).join(' ') + '…';
            el.classList.remove('question-preview-long-token');
            el.textContent = words.length <= MAX_WORDS ? text : excerpt(MAX_WORDS);
            if (el.scrollHeight <= height) return;

            let low = 1;
            let high = Math.min(words.length, MAX_WORDS);
            while (low + 1 < high) {
                const mid = Math.floor((low + high) / 2);
                el.textContent = excerpt(mid);
                if (el.scrollHeight <= height) low = mid;
                else high = mid;
            }
            el.textContent = excerpt(low);
            if (low === 1) el.classList.add('question-preview-long-token');
        }

        let width;
        let frame;
        fit();
        const observer = new ResizeObserver(([entry]) => {
            if (width === entry.contentRect.width) return;
            width = entry.contentRect.width;
            // Changing the preview height inside the observer can trigger another resize.
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(fit);
        });
        observer.observe(el);
        document.fonts.addEventListener('loadingdone', fit);
        return () => {
            cancelAnimationFrame(frame);
            observer.disconnect();
            document.fonts.removeEventListener('loadingdone', fit);
        };
    }, [text]);

    return <span className="question-preview" ref={ref} />;
}
