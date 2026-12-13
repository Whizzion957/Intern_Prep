/**
 * HTML Sanitization Utility
 * 
 * Uses DOMPurify to prevent XSS attacks when rendering user-provided HTML.
 * Use this whenever rendering HTML with dangerouslySetInnerHTML.
 */

import DOMPurify from 'dompurify';

function sanitizeContent(html, returnDOM = false) {
    return DOMPurify.sanitize(html, {
        RETURN_DOM: returnDOM,
        // Allow common formatting tags
        ALLOWED_TAGS: [
            'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'strike',
            'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
            'ul', 'ol', 'li',
            'blockquote', 'pre', 'code',
            'a', 'span', 'div',
            'table', 'thead', 'tbody', 'tr', 'th', 'td',
            'img', 'hr',
        ],
        // Allow safe attributes
        ALLOWED_ATTR: [
            'href', 'target', 'rel', 'class', 'style',
            'src', 'alt', 'width', 'height',
        ],
        // Force links to open in new tab and be safe
        ADD_ATTR: ['target', 'rel'],
        FORCE_BODY: true,
    });
}

export const sanitizeHTML = (html) => html ? sanitizeContent(html) : '';

export function sanitizeQuestionBody(html) {

    // Older submissions use non-breaking spaces between every word.
    // Only change prose so code, links' attributes and saved HTML stay intact.
    const body = sanitizeContent(html || '', true);
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
        const text = walker.currentNode;
        if (text.data.includes('\u00a0') && !text.parentElement.closest('pre, code')) {
            text.data = text.data.replaceAll('\u00a0', ' ');
        }
    }
    return body;
}

/**
 * Create props for dangerouslySetInnerHTML with sanitization
 * @param {string} html - Raw HTML content
 * @returns {object} - Props object for dangerouslySetInnerHTML
 */
export const createSafeHTML = (html) => ({
    dangerouslySetInnerHTML: { __html: sanitizeHTML(html) },
});

const PREVIEW_BOUNDARIES = new Set([
    'p', 'br', 'hr', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'ul', 'ol', 'li', 'blockquote', 'pre', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
]);

function collectPreviewText(node, parts) {
    if (node.nodeType === Node.TEXT_NODE) {
        parts.push(node.nodeValue);
        return;
    }

    const separatesText = PREVIEW_BOUNDARIES.has(node.localName);
    if (separatesText) parts.push(' ');
    for (const child of node.childNodes) collectPreviewText(child, parts);
    if (separatesText) parts.push(' ');
}

export function questionPreviewText(html) {
    if (!html) return '';

    const fragment = DOMPurify.sanitize(html, {
        ALLOWED_TAGS: [...PREVIEW_BOUNDARIES],
        ALLOWED_ATTR: [],
        ALLOW_ARIA_ATTR: false,
        ALLOW_DATA_ATTR: false,
        RETURN_DOM_FRAGMENT: true,
    });
    const parts = [];
    collectPreviewText(fragment, parts);
    return parts.join('').replace(/\s+/g, ' ').trim();
}

export default sanitizeHTML;
