import api from '../services/api';
import { sanitizeQuestionBody } from '../utils/sanitize';
import { syntax } from '../utils/questionCode';

async function loadContent(records, docs, credits, signal) {
    try {
        const request = async (offset, digest) => (await api.post('/admin/exports/content',
            { records, credits, offset, digest }, { signal })).data;
        let data = await request();
        if (data.part) {
            const chunks = [];
            while (data.part) {
                chunks.push(Uint8Array.from(atob(data.part), char => char.charCodeAt(0)));
                if (!data.next) break;
                data = await request(data.next, data.digest);
            }
            data = JSON.parse(await new Blob(chunks).text());
        }
        for (const [kind, rows] of Object.entries(data)) {
            for (const row of rows) docs[kind + row._id] = row;
        }
    } catch (err) {
        if (err.response?.status !== 413) throw err;
        if (records.length === 1) throw new Error('A single record exceeds the export size limit. Exclude ' + records[0].id + ' and retry.');
        const half = Math.floor(records.length / 2);
        await loadContent(records.slice(0, half), docs, credits, signal);
        await loadContent(records.slice(half), docs, credits, signal);
    }
}

async function imageData(url, company, signal) {
    let blob;
    try {
        if (!/^(https:\/\/|data:image\/(?:png|gif|webp|jpe?g);base64,)/i.test(url)) throw new Error();
        const response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer',
            signal: AbortSignal.any([signal, AbortSignal.timeout(9000)]) });
        if (!response.ok) throw new Error();
        blob = await response.blob();
    } catch (error) {
        if (!company || signal.aborted) throw error;
        blob = (await api.get('/admin/exports/assets/' + company, { responseType: 'blob', signal })).data;
    }
    const bitmap = await createImageBitmap(blob);
    try {
        const scale = Math.min(1, (company ? 200 : 1500) / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(scale * bitmap.width));
        canvas.height = Math.max(1, Math.round(scale * bitmap.height));
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL(company ? 'image/png' : 'image/jpeg', .9);
    } finally {
        bitmap.close();
    }
}

function richText(html, image) {
    const root = sanitizeQuestionBody(html);
    function parse(node) {
        if (node.nodeType === 3) return node.data;
        const tag = node.localName;
        if (tag === 'img') return { tag, key: image(node.getAttribute('src')) };
        if (tag === 'pre') {
            const language = syntax.languages.find(l => l.key === node.dataset.language) || syntax.languages[0];
            const code = node.textContent.replace(/\n$/, '').replaceAll('\t', '    ');
            if (language.key !== 'plain') node.innerHTML = syntax.hljs.highlight(code, { language: language.key }).value;
            else node.textContent = code;
            return { tag, language: language.label, children: Array.from(node.childNodes, parse) };
        }
        const link = tag === 'a' && /^(https?:|mailto:)/i.test(node.getAttribute('href')) ? node.href : undefined;
        return { tag, link, token: node.className, children: Array.from(node.childNodes, parse) };
    }
    return Array.from(root.childNodes, parse);
}

export async function generate(data, selection, options, signal, progress) {
    const groups = structuredClone(selection);
    const records = new Map();
    const docs = {};
    for (const group of groups) {
        if (group.id && options.logos) {
            const company = data.company.find(c => c._id === group.id);
            records.set('company' + group.id, { kind: 'company', id: group.id, version: company.updatedAt });
        }
        for (const { kind, id, version } of group.rows) records.set(kind + id, { kind, id, version });
    }
    const requests = [...records.values()];
    for (let i = 0; i < requests.length; i += 20) {
        signal.throwIfAborted();
        progress('Loading records · ' + (i + 1) + ' of ' + requests.length);
        await loadContent(requests.slice(i, i + 20), docs, options.credits, signal);
    }
    const assets = new Map();
    const images = {};
    const warnings = [];
    const missing = new Set();
    for (const group of groups) {
        const company = docs['company' + group.id];
        function collect(url, logo = false) {
            if (!url || (!logo && !options.images)) return;
            if (!assets.has(url)) assets.set(url, { id: 'img' + assets.size, company: logo ? group.id : null, name: group.name });
            return assets.get(url).id;
        }
        if (company?.logo && options.logos) group.logo = collect(company.logo, true);
        for (const row of group.rows) {
            const doc = docs[row.kind + row.id];
            const item = row.item ? doc.assessment.items.find(entry => entry._id === row.item) : doc;
            const convert = html => richText(html || '', collect);
            row.author = options.credits && (item.author || doc.submittedBy);
            if (row.type === 'role') {
                row.details = (row.track === 'placement' ? doc.placementRoles : doc.roles).find(role => role._id === row.role);
                if (row.details.criteria) row.details.criteria = convert(row.details.criteria);
                if (row.details.perks && options.pay) row.details.perks = convert(row.details.perks);
            } else if (row.type === 'company') {
                row.body = convert(doc.description);
                if (options.placement) row.notes = doc.placementNotes;
            } else if (row.item) {
                row.body = convert(item.body);
                const legacy = !item.roleKeys;
                row.month = legacy ? doc.placement.rounds[0].month : item.month;
                row.duration = legacy ? doc.assessment.duration : item.duration;
            } else if (row.kind === 'question') {
                row.month = doc.month;
                row.body = convert(doc.question);
                row.suggestions = options.solution ? convert(doc.suggestions) : [];
                row.rounds = doc.placement?.rounds.map(round => ({
                    stage: round.stage, oa: round.assessmentId, body: convert(round.question),
                    roles: doc.placement.roles.filter(role => round.roleKeys.includes(role.key)).map(role => role.name),
                    year: round.year, month: round.month,
                }));
                row.title = doc.otherType || (doc.placement ? 'Placement experience' : doc.type === 'oa' ? 'Online assessment' : 'Interview');
            } else row.body = convert(doc.content || doc.body);
            // Drop selection labels containing contributor names before passing data to the worker.
            if (row.kind !== 'resource' && !row.role) delete row.label;
        }
    }
    const queue = [...assets];
    let count = 0;
    async function loadImages() {
        while (queue.length) {
            const [url, asset] = queue.shift();
            signal.throwIfAborted();
            progress('Embedding images · ' + (++count) + ' of ' + assets.size);
            try {
                images[asset.id] = await imageData(url, asset.company, signal);
            } catch {
                signal.throwIfAborted();
                missing.add(asset.id);
                warnings.push(asset.name + (asset.company ? ' logo' : ' image'));
            }
        }
    }
    await Promise.all(Array.from({ length: 4 }, loadImages));
    signal.throwIfAborted();
    if (missing.size) {
        const discard = value => {
            if (!value || typeof value !== 'object') return;
            if (value.tag === 'img' && missing.has(value.key)) delete value.key;
            for (const item of Object.values(value)) discard(item);
        };
        discard(groups);
    }
    progress('Typesetting pages…');
    const worker = new Worker(new URL('./pdf.worker.js', import.meta.url), { type: 'module' });
    try {
        const bytes = await new Promise((resolve, reject) => {
            signal.addEventListener('abort', () => reject(signal.reason), { once: true });
            worker.onerror = event => reject(new Error(event.message || 'PDF generation failed.'));
            worker.onmessage = ({ data }) => data.error ? reject(new Error(data.error)) : resolve(data.bytes);
            worker.postMessage({ options, groups, images, branches: data.branches });
        });
        return { blob: new Blob([bytes], { type: 'application/pdf' }), warnings,
            filename: 'cp-iitr-' + options.title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.pdf' };
    } finally {
        worker.terminate();
    }
}
