import { useLayoutEffect, useRef } from 'react';
import { sanitizeQuestionBody } from '../utils/sanitize';
import { languages } from '../utils/codeLanguages';
import './RichTextEditor.css';
import '../pages/QuestionDetail.css';
import './QuestionCode.css';

export default function QuestionText({ html, className }) {
    const ref = useRef(null);
    useLayoutEffect(() => {
        const body = sanitizeQuestionBody(html);
        for (const image of body.querySelectorAll('img')) {
            image.decoding = 'async';
            image.loading = 'lazy';
        }
        for (const pre of body.querySelectorAll('pre')) {
            const language = languages.find(item => item.key === pre.dataset.language) || languages[0];
            // Quill wraps the source in newlines. HTML parsing consumes the opening one.
            const source = pre.hasAttribute('data-language') ? pre.textContent.replace(/\n$/, '') : pre.textContent;
            const block = document.createElement('div');
            block.className = 'question-snippet';
            const bar = document.createElement('div');
            bar.className = 'snippet-bar';
            bar.textContent = language.label;
            const copy = document.createElement('button');
            copy.type = 'button';
            copy.textContent = 'Copy';
            copy.setAttribute('aria-live', 'polite');
            copy.onclick = async () => {
                try {
                    await navigator.clipboard.writeText(source);
                    copy.textContent = 'Copied!';
                } catch {
                    copy.textContent = 'Copy failed';
                }
                setTimeout(() => { copy.textContent = 'Copy'; }, 1600);
            };
            bar.append(copy);
            pre.replaceWith(block);
            block.append(bar, pre);
            pre.textContent = source;
            if (language.key !== 'plain') {
                import('../utils/questionCode').then(({ syntax }) => {
                    if (pre.isConnected) pre.innerHTML = syntax.hljs.highlight(source, { language: language.key }).value;
                }).catch(() => { /* Keep readable plain code while offline. */ });
            }
        }
        ref.current.replaceChildren(...body.childNodes);
    }, [html]);
    return <div className={className + ' rendered-content'} ref={ref} />;
}

