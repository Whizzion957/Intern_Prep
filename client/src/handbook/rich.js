const palette = { keyword: '#803a97', string: '#04735f', number: '#9d441d', title: '#205396', comment: '#576d80' };
const blocks = ['p', 'div', 'blockquote', 'ul', 'ol', 'table', 'pre', 'img', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'];
const splitLong = text => text.replace(/\S{44}(?=\S)/gu, '$&\u200b');

function inline(nodes, style = {}) {
    return nodes.flatMap(node => {
        if (typeof node === 'string') return [{ ...style, text: splitLong(node) }];
        if (node.tag === 'br') return [{ text: '\n' }];
        const next = { ...style };
        if (['b','strong'].includes(node.tag)) next.bold = true;
        if (['i','em'].includes(node.tag)) next.italics = true;
        if (['s','strike'].includes(node.tag)) next.decoration = 'lineThrough';
        if (node.tag === 'u') next.decoration = 'underline';
        if (node.tag === 'code') next.font = 'Mono';
        if (node.link) Object.assign(next, { link: node.link, color: '#215995', decoration: 'underline' });
        const token = node.token?.match(/hljs-(\w+)/)?.[1];
        if (palette[token]) next.color = palette[token];
        return inline(node.children || [], next);
    });
}

function code(node) {
    const bar = { text: node.language, color: '#315377', bold: true, fontSize: 9, fillColor: '#e2ebf4' };
    const lines = [[]];
    for (const span of inline(node.children)) {
        span.text.split('\n').forEach((text, i) => {
            if (i) lines.push([]);
            if (text) lines.at(-1).push({ ...span, text, preserveLeadingSpaces: true, preserveTrailingSpaces: true });
        });
    }
    return { margin: [0, 6, 0, 10], table: { widths: ['*'], headerRows: 1, keepWithHeaderRows: Math.min(4, lines.length),
        body: [[bar], ...lines.map(line => [{ text: line.length ? line : ' ', font: 'Mono', fontSize: 9, fillColor: '#f3f6fa' }])] },
        layout: { hLineWidth: () => 0, vLineWidth: () => 0, paddingLeft: () => 10, paddingRight: () => 10,
            paddingTop: i => i ? 1 : 6, paddingBottom: i => i ? 1 : 6 } };
}

export function rich(nodes = []) {
    const result = [];
    let spans = [];
    function flush() {
        if (spans.length) result.push({ text: inline(spans), margin: [0, 0, 0, 6] });
        spans = [];
    }
    for (const node of nodes) {
        if (!blocks.includes(node.tag)) { spans.push(node); continue; }
        flush();
        const children = node.children || [];
        if (node.tag === 'img') {
            if (node.key) result.push({ image: node.key, fit: [452, 445], alignment: 'center', margin: [0, 6, 0, 10] });
        } else if (node.tag === 'pre') result.push(code(node));
        else if (node.tag === 'ul' || node.tag === 'ol') {
            const list = children.filter(n => n.tag === 'li').map(n => ({ stack: rich(n.children) }));
            if (list.length) result.push({ [node.tag]: list, margin: [10, 2, 0, 5] });
        } else if (node.tag === 'table') {
            const rows = children.flatMap(n => n.tag === 'tr' ? [n] : n.children || []).filter(n => n.tag === 'tr');
            const body = rows.map(row => row.children.filter(n => ['th','td'].includes(n.tag))
                .map(cell => ({ text: inline(cell.children), bold: cell.tag === 'th' })));
            const count = Math.max(...body.map(row => row.length));
            if (count > 0) {
                for (const row of body) while (row.length < count) row.push('');
                result.push({ table: { widths: Array(count).fill('*'), body }, layout: 'lightHorizontalLines', fontSize: 9 });
            }
        } else if (node.tag === 'blockquote') {
            result.push({ stack: rich(children), color: '#465e76', italics: true, margin: [15, 4, 12, 5] });
        } else if (/^h[1-6]$/.test(node.tag)) {
            result.push({ text: inline(children), style: 'heading', headlineLevel: 3 });
        } else if (node.tag === 'hr') {
            result.push({ canvas: [{ type: 'line', x1: 0, x2: 450, y1: 0, y2: 0, lineColor: '#ccd6df' }] });
        } else result.push(...rich(children));
    }
    flush();
    return result;
}
