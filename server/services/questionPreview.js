const { parseFragment } = require('parse5');

// Match the card renderer's block boundaries. The output is plain text only.
const boundaries = new Set('p br hr div h1 h2 h3 h4 h5 h6 ul ol li blockquote pre table thead tbody tfoot tr th td'.split(' '));
const discard = new Set('script style iframe noembed noscript noframes plaintext template svg math textarea title object head'.split(' '));

function previewText(html) {
    if (!html) return '';
    const parts = [];
    const stack = [parseFragment(html)];
    while (stack.length) {
        const node = stack.pop();
        if (node === ' ') {
            parts.push(' ');
        } else if (node.nodeName === '#text') {
            parts.push(node.value);
        } else if (!discard.has(node.tagName)) {
            if (boundaries.has(node.tagName)) {
                parts.push(' ');
                stack.push(' ');
            }
            for (let i = (node.childNodes?.length || 0) - 1; i >= 0; i--) stack.push(node.childNodes[i]);
        }
    }
    // The UI checks for a 25th word before adding an ellipsis.
    return parts.join('').replace(/\s+/g, ' ').trim().split(' ', 25).join(' ');
}

function questionPreview(doc) {
    return previewText(doc.question ?? doc.assessment?.items?.[0]?.body ??
        doc.placement?.rounds?.find(round => round.question != null)?.question);
}

module.exports = { previewText, questionPreview };
